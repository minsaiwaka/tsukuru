import fs from 'node:fs'
import path from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {unpack,pack,table,value,object,string} from './marshal.mjs'
import {installation,profiles} from './rgss-native.mjs'

const test=(ok,msg)=>{if(!ok)throw Error(msg)}
const digest=b=>createHash('sha256').update(b).digest('hex')
const camel=s=>s.slice(1).replace(/_([a-z0-9])/g,(_,ch)=>ch.toUpperCase())
const ruby=s=>'@'+s.replace(/[A-Z]/g,ch=>'_'+ch.toLowerCase())
const names=['Actors','Classes','Skills','Items','Weapons','Armors','Enemies','Troops','States','Animations']
const extract=(x,depth=0)=>{
 if(depth>12)return null
 if(Array.isArray(x))return x.map(t=>extract(t,depth+1))
 if(x?.fields)return Object.fromEntries(Object.entries(x.fields).map(([k,v])=>[camel(k),extract(v,depth+1)]))
 return x?.tag==='"'?value(x):x?.tag?null:x
}
export const legacyMap=(p,id)=>'Data/Map'+String(id).padStart(3,'0')+profiles[p.version].ext
const suffix=p=>profiles[p.version].ext
function read(p,rel){
 const f=path.join(p.root,rel)
 const stat=fs.lstatSync(f)
 test(stat.isFile()&&stat.size<=48000000&&!stat.isSymbolicLink(),'Invalid '+rel)
 const b=fs.readFileSync(f)
 if(p.files.has(rel))test(p.files.get(rel)===digest(b),'Source changed: '+rel)
 else p.files.set(rel,digest(b))
 return b
}
function readEvent(raw,xp){
 const e=extract(raw)
 for(const page of e.pages){
  page.conditions=page.condition
  page.image=page.graphic
  if(xp){
   page.priorityType=page.alwaysOnTop?2:page.image?.characterName?1:0
   page.list=page.list.flatMap(c=>c.code===101?[{code:101,indent:c.indent,parameters:['',0,0,2]},{...c,code:401}]:[c])
  }
 }
 return e
}
export function loadLegacy(p){
 const xp=p.version==='XP'
 p.legacy=true
 const base=path.join(p.root,'Data')
 test(fs.realpathSync(base)===base,'Invalid Data folder')
 const data=n=>unpack(read(p,'Data/'+n+suffix(p)))
 const ini=read(p,'Game.ini').toString('utf8')
 const native=data('System')
 p.system=extract(native)
 p.title=p.system.gameTitle||ini.match(/^Title=(.*)/im)?.[1]?.trim()||path.basename(p.root)
 p.system.gameTitle=p.title
 p.infos=[]
 for(const [id,row] of data('MapInfos').pairs){
  test(Number.isInteger(id)&&id>=1&&id<=999,'Invalid map index')
  p.infos[id]={id,...extract(row)}
 }
 p.tiles=data('Tilesets').map(t=>{
  if(!t)return null
  const flags=table(t.fields[xp?'@passages':'@flags']).cells
  if(xp){
   const priorities=table(t.fields['@priorities']).cells
   for(let i=0;i<flags.length;i++)flags[i]=(flags[i]&207)|(priorities[i]?16:0)
  }
  return {...extract(t),flags}
 })
 p.common=extract(data('CommonEvents'))
 Object.assign(p.db,{MapInfos:p.infos,CommonEvents:p.common,Tilesets:p.tiles})
 for(const name of names){
  if(!fs.existsSync(path.join(base,name+suffix(p))))continue
  p.db[name]=data(name).map(t=>t?Object.fromEntries(Object.entries(t.fields).filter(([,v])=>typeof v!=='object'||v?.tag==='"').map(([k,v])=>[camel(k),value(v)])):null)
 }
 const cfg=installation(p.version)
 p.sheetPaths=new Map()
 for(const root of [cfg?.rtp,p.root]){
  if(!root)continue
  const dir=path.join(root,'Graphics','Characters')
  if(!fs.existsSync(dir)||fs.realpathSync(dir)!==dir)continue
  for(const f of fs.readdirSync(dir,{withFileTypes:true}))if(f.isFile()&&/\.png$/i.test(f.name))p.sheetPaths.set(f.name,path.join(dir,f.name))
 }
 p.sheets=[...p.sheetPaths.keys()]
 for(const f of fs.readdirSync(base).sort()){
  if(!/^Map\d{3}\.(rxdata|rvdata2)$/i.test(f)||!f.endsWith(suffix(p)))continue
  const id=+f.slice(3,6),r=data(f.slice(0,6)).fields
  const {dims:[width,height,z],cells}=table(r['@data']),n=width*height
  test(n>0&&width===r['@width']&&height===r['@height']&&n<=1000000&&z===(xp?3:4),'Invalid native map '+id)
  const layers=Array(n*6).fill(0)
  for(let i=0;i<n*3;i++)layers[i]=cells[i]
  if(!xp)for(let i=0;i<n;i++){const v=cells[3*n+i];layers[4*n+i]=v&15;layers[5*n+i]=v>>8}
  const events=[null]
  for(const [key,row] of r['@events'].pairs){
   test(Number.isInteger(key)&&key>0&&key<=999&&row.fields['@id']===key,'Invalid event ID')
   events[key]=readEvent(row,xp)
  }
  p.maps.set(id,{width,height,tilesetId:r['@tileset_id'],scrollType:r['@scroll_type']||0,
   displayName:value(r['@display_name'])||p.infos[id]?.name,note:value(r['@note'])||'',rgss:p.version,data:layers,events})
 }
 test(p.maps.size>0,'No RGSS maps')
}
function encodeEvent(e,xp){
 const str=s=>string(s,!xp)
 const obj=(name,fields)=>object('RPG::'+name,Object.fromEntries(Object.entries(fields).map(([k,v])=>[ruby(k),v])))
 const parameter=v=>typeof v==='string'?str(v):Array.isArray(v)?v.map(parameter):v
 const page=pg=>{
  const cond=pg.conditions
  const conditions={switch1Valid:false,switch2Valid:false,variableValid:false,selfSwitchValid:false,switch1Id:1,switch2Id:1,variableId:1,variableValue:0,selfSwitchCh:'A'}
  if(!xp)Object.assign(conditions,{actorValid:false,itemValid:false,actorId:1,itemId:1})
  for(const k of Object.keys(conditions))conditions[k]=parameter(cond[k]??conditions[k])
  const image=pg.image||{}
  const graphic={tileId:image.tileId||0,characterName:str(image.characterName||''),direction:image.direction||2,pattern:xp?0:1}
  if(xp)Object.assign(graphic,{characterHue:0,opacity:255,blendType:0})
  else graphic.characterIndex=image.characterIndex||0
  const commands=[]
  for(let i=0;i<pg.list.length;i++){
   const c=pg.list[i]
   let params=c.parameters
   if(xp&&c.code===101){test(pg.list[i+1]?.code===401,'XP expects a first line');params=pg.list[++i].parameters}
   if(c.code===102){test(params[0].length<=4,'RGSS supports at most four choices');params=[params[0],0]}
   if(xp&&c.code===201)params=[...params.slice(0,5),params[5]===0?0:1]
   commands.push(obj('EventCommand',{code:c.code,indent:c.indent,parameters:params.map(parameter)}))
  }
  const route=obj('MoveRoute',{repeat:true,skippable:false,...(xp?{}:{wait:false}),list:[obj('MoveCommand',{code:0,parameters:[]})]})
  return obj('Event::Page',{condition:obj('Event::Page::Condition',conditions),graphic:obj('Event::Page::Graphic',graphic),
   moveType:0,moveSpeed:3,moveFrequency:3,moveRoute:route,walkAnime:true,stepAnime:false,directionFix:false,
   through:!!pg.through,...(xp?{alwaysOnTop:pg.priorityType===2}:{priorityType:pg.priorityType}),trigger:pg.trigger,list:commands})
 }
 return obj('Event',{id:e.id,name:str(e.name),x:e.x,y:e.y,pages:e.pages.map(page)})
}
function revise(row,old,e,xp){
 for(let i=0;i<e.pages.length;i++){
  const a=old.pages[i],b=e.pages[i],raw=row.fields['@pages'][i].fields
  for(const k of ['through','trigger','priorityType'])if(a[k]!==b[k]){
   if(xp&&k==='priorityType')raw['@always_on_top']=b[k]===2
   else raw[ruby(k)]=b[k]
  }
  let j=0
  for(const c of raw['@list']){
   if(xp&&c.fields['@code']===101)j++
   const prev=a.list[j],next=b.list[j++]
   test(prev&&next&&prev.code===next.code,'Command order changed')
   if(JSON.stringify(prev.parameters)===JSON.stringify(next.parameters))continue
   if(next.code===401)c.fields['@parameters'][0]=string(next.parameters[0],!xp)
   else if(next.code===201)c.fields['@parameters'].splice(1,3,...next.parameters.slice(1,4))
   else throw Error('Unsupported command change')
  }
 }
}
export function legacyOutputs(p){
 const result=new Map(),xp=p.version==='XP'
 test(!p.extra.size&&!p.hud&&!p.changedTables().length,'Unsupported RGSS change')
 for(const [id,m] of p.changed()){
  const rel=legacyMap(p,id),raw=unpack(read(p,rel)),events=raw.fields['@events'].pairs
  const base=p.base.get(id),n=m.width*m.height,t=raw.fields['@data'].raw
  for(let i=0;i<n*3;i++)if(m.data[i]!==base.data[i])t.writeUInt16LE(m.data[i],20+2*i)
  if(!xp)for(let i=0;i<n;i++){
   const k=20+2*(3*n+i)
   t.writeUInt16LE((t.readUInt16LE(k)&240)|m.data[4*n+i]|m.data[5*n+i]<<8,k)
  }
  for(const e of m.events){
   if(!e||e===base.events[e.id])continue
   if(!events.has(e.id))events.set(e.id,encodeEvent(e,xp))
   else revise(events.get(e.id),base.events[e.id],e,xp)
  }
  const bytes=pack(raw),after=unpack(bytes)
  test(after.fields['@events'].pairs.size===m.events.filter(Boolean).length,'Event roundtrip failed')
  result.set(rel,bytes)
 }
 return result
}
export function floor(p,{mapId,before,after}){
 const m=p.get(mapId),n=m.width*m.height,flags=p.flags(m)
 test(p.legacy&&Number.isInteger(flags?.[after])&&!(flags[after]&31)&&before!==after&&after>0,'Choose a walkable tile from the current tileset.')
 const data=m.data.slice(),painted=new Map(p.painted?.get(mapId))
 let count=0
 for(let i=0;i<n;i++)if(data[i]===before){data[i]=after;painted.set(i,after);count++}
 test(count,'No matching ground tiles')
 p.painted=new Map(p.painted).set(mapId,painted)
 p.maps.set(mapId,{...m,data});p.rev=randomUUID();p.route=null
 const edit={file:legacyMap(p,mapId),name:'Ground',world:true,summary:before+' → '+after+' × '+count}
 p.edits.push(edit);return edit
}
