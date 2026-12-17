// Query an event's transitive dependencies and reverse callers without running event scripts.
import {check} from './project.mjs'
const kinds=['map','event','common','switch','variable','actor','class','character','picture','item','troop','enemy','skill','state']
const id={type:'integer',minimum:1}
export const impactTool={
 name:'impact',description:'工程影响分析。查看地图、事件、公共事件、开关变量、人物职业、敌群、敌人、技能、状态、图片或行走图的上下游，含触发页和指令行。event 传 mapId 和 id，character/picture 传不含扩展名的 name。动态代码仅报告位置。',
 parameters:{type:'object',properties:{kind:{type:'string',enum:kinds},id,mapId:id,name:{type:'string',minLength:1,maxLength:92},
  direction:{type:'string',enum:['in','out','both']},depth:{type:'integer',minimum:1,maximum:5},offset:{type:'integer',minimum:0}},required:['kind'],additionalProperties:false}
}
const graphs=new WeakMap()
const make=(k,v)=>k+':'+v
function build(p){
 const incoming=new Map(),outgoing=new Map(),titles=new Map(),uncertain=[],ranges=[],known=new Set()
 let count=0,unknown=0
 function connect(from,to,relation,site){
  if(!to)return
  const edge={from,to,relation,...site}
  if(!incoming.has(to))incoming.set(to,[])
  if(!outgoing.has(from))outgoing.set(from,[])
  incoming.get(to).push(edge);outgoing.get(from).push(edge);count++
 }
 const dynamic=(from,site)=>{if(unknown++<80)uncertain.push({from,...site})}
 const bind=(from,site)=>(k,v,rel='read')=>{
  if(k==='variable'&&Number.isInteger(v))known.add(v)
  if(v)connect(from,make(k,v),rel,site)
 }
 function inspect(from,list,page=0){
  for(const [i,c] of (list||[]).entries()){
   if(!c)continue
   const site={page,line:i+1,code:c.code},add=bind(from,site),x=c.parameters||[]
   const operand=(type,v)=>type===1&&add('variable',v)
   switch(c.code){
    case 101:add('face',x[0]);break
    case 103:case 104:add('variable',x[0],'write');break
    case 111:
     if(x[0]===0)add('switch',x[1])
     if(x[0]===1){add('variable',x[1]);operand(x[2],x[3])}
     if(x[0]===4)add('actor',x[1])
     if(x[0]===8)add('item',x[1])
     if(x[0]===12)dynamic(from,site)
     break
    case 117:add('common',x[0],'call');break
    case 121:case 122:{
     const kind=c.code===121?'switch':'variable'
     if(Number.isSafeInteger(x[0])&&Number.isSafeInteger(x[1])&&x[1]>=x[0]){
      if(x[1]-x[0]<48)for(let n=x[0];n<=x[1];n++)add(kind,n,'write')
      else ranges.push({from,kind,lo:x[0],hi:x[1],relation:'write',...site})
     }
     if(c.code===122){operand(x[3],x[4]);if(x[3]===4)dynamic(from,site)}
     break
    }
    case 125:operand(x[1],x[2]);break
    case 126:add('item',x[0],'change');operand(x[2],x[3]);break
    case 127:case 128:operand(x[2],x[3]);break
    case 311:case 312:case 315:case 316:case 326:
     if(x[0]===1)add('variable',x[1]);else add('actor',x[1])
     operand(x[3],x[4]);break
    case 317:
     if(x[0]===1)add('variable',x[1]);else add('actor',x[1])
     operand(x[4],x[5]);break
    case 129:add('actor',x[0],'party');break
    case 201:case 202:{
     const j=c.code===201?0:1
     if(!x[j])add('map',x[j+1],'transfer')
     else{for(const v of x.slice(j+1,j+4))add('variable',v);dynamic(from,site)}
     break
    }
    case 203:if(x[1]===1){add('variable',x[2]);add('variable',x[3])}break
    case 231:add('picture',x[1]);operand(x[3],x[4]);operand(x[3],x[5]);break
    case 232:operand(x[3],x[4]);operand(x[3],x[5]);break
    case 241:case 245:case 249:case 250:add('audio',x[0]?.name);break
    case 285:add('variable',x[0],'write');operand(x[2],x[3]);operand(x[2],x[4]);break
    case 301:
     if(x[0]===0)add('troop',x[1],'battle')
     else {if(x[0]===1)add('variable',x[1]);dynamic(from,site)}
     break
    case 318:add('skill',x[3]);break
    case 321:add('actor',x[0],'change');add('class',x[1]);break
    case 322:add('actor',x[0],'change');add('character',x[1]);add('face',x[3]);break
    case 355:case 356:case 357:case 655:dynamic(from,site);break
    case 401:for(const m of String(x[0]).matchAll(/\\([vnp])\[(\d+)\]/gi)){
     if(m[1].toLowerCase()!=='p')add(m[1].toLowerCase()==='v'?'variable':'actor',+m[2])
    }break
   }
  }
 }
 for(const [mapId,m] of p.maps){
  const root=make('map',mapId)
  titles.set(root,p.label(mapId))
  for(const row of m.encounterList||[])bind(root,{})('troop',row.troopId,'encounter')
  for(const e of m.events){
   if(!e)continue
   const key=make('event',mapId+'/'+e.id)
   titles.set(key,e.name);connect(root,key,'contains',{})
   for(const [i,page] of e.pages.entries()){
    const add=bind(key,{page:i+1}),a=page.conditions||{}
    for(const k of ['variable','actor','switch1','switch2','item'])if(a[k+'Valid'])add(k.replace(/[12]$/,''),a[k+'Id'],'condition')
    add('character',page.image?.characterName,'sprite')
    inspect(key,page.list,i+1)
   }
  }
 }
 for(const e of p.common||[])if(e){
  const key=make('common',e.id)
  titles.set(key,e.name)
  if(e.trigger>0)bind(key,{})('switch',e.switchId,'trigger')
  inspect(key,e.list)
 }
 for(const a of p.db.Actors||[])if(a){
  const key=make('actor',a.id),add=bind(key,{})
  titles.set(key,a.name);add('class',a.classId);add('character',a.characterName);add('face',a.faceName)
 }
 for(const c of p.db.Classes||[])if(c){
  const key=make('class',c.id)
  titles.set(key,c.name)
  for(const r of c.learnings||[])bind(key,{level:r.level})('skill',r.skillId,'learn')
 }
 for(const t of p.db.Troops||[])if(t){
  const key=make('troop',t.id)
  titles.set(key,t.name)
  for(const m of t.members||[])bind(key,{})('enemy',m.enemyId,'member')
  for(const [i,page] of (t.pages||[]).entries()){
   if(page.conditions?.switchValid)bind(key,{page:i+1})('switch',page.conditions.switchId,'condition')
   inspect(key,page.list,i+1)
  }
 }
 for(const e of p.db.Enemies||[])if(e){
  const key=make('enemy',e.id)
  titles.set(key,e.name)
  for(const r of e.actions||[])bind(key,{})('skill',r.skillId,'action')
 }
 for(const [table,kind] of [['Skills','skill'],['Items','item'],['States','state']]){
  for(const row of p.db[table]||[])if(row){
   const key=make(kind,row.id)
   titles.set(key,row.name)
   for(const eff of row.effects||[]){
    const target=({21:'state',22:'state',43:'skill',44:'common'})[eff.code]
    if(target)bind(key,{}) (target,eff.dataId,'effect')
   }
  }
 }
 for(const k of ['switch','variable'])for(const [i,t] of (p.system[k==='switch'?'switches':'variables']||[]).entries())if(t)titles.set(make(k,i),t)
 for(const n of p.system.partyMembers||[])bind('system',{})('actor',n,'party')
 bind('system',{})('map',p.system.startMapId,'start')
 return {revision:p.rev,incoming,outgoing,titles,count,uncertain,ranges,unknown,known}
}
function graph(p){
 const prior=graphs.get(p)
 if(prior?.revision===p.rev)return prior
 const fresh=build(p)
 graphs.set(p,fresh)
 return fresh
}
export function impact(p,{kind,id,mapId,name,direction='both',depth=2,offset=0}){
 const asset=kind==='character'||kind==='picture'
 check(kinds.includes(kind)&&(asset?name:id)&&(kind!=='event'||mapId),'请指定编号，事件还需地图编号，素材需名称。')
 const root=make(kind,asset?name:kind==='event'?mapId+'/'+id:id)
 const g=graph(p),seen=new Set(),rows=[],reached=new Set([root])
 let total=0,truncated=false
 // Keep reverse callers and forward dependencies distinct. Avoid jumping between sibling events.
 for(const dir of direction==='both'?['in','out']:[direction]){
  const queue=[[root,0]],visited=new Set([root]),index=dir==='in'?g.incoming:g.outgoing
  for(let qi=0;qi<queue.length;qi++){
   const [node,d]=queue[qi]
   if(d>=depth)continue
   const [type,v]=node.split(':')
   const ranges=g.ranges.filter(r=>dir==='in'?r.kind===type&&+v>=r.lo&&+v<=r.hi:r.from===node)
    .map(r=>({...r,to:dir==='in'?node:r.kind+':'+r.lo+'..'+r.hi}))
   for(const edge of [...index.get(node)||[],...ranges]){
    const key=JSON.stringify(edge),other=dir==='in'?edge.from:edge.to
    if(!visited.has(other)){queue.push([other,d+1]);visited.add(other);reached.add(other)}
    if(seen.has(key))continue
    seen.add(key)
    if(total++>=offset&&rows.length<45)rows.push({...edge,depth:d+1,direction:dir,source:g.titles.get(edge.from),target:g.titles.get(edge.to)})
    if(total>=12000){truncated=true;break}
   }
   if(truncated)break
  }
  if(truncated)break
 }
 return {root,title:g.titles.get(root),count:total,rows,next:offset+rows.length<total?offset+rows.length:null,truncated,
  dynamic:g.unknown,dynamicSites:g.uncertain.filter(x=>reached.has(x.from)).slice(0,8),
  scope:'仅静态引用，脚本、插件、动态编号及未识别指令需另外验证。'}
}
export function projectSignals(p){
 const g=graph(p),free=[]
 for(const [i,name] of (p.system.variables||[]).entries()){
  if(i&&!name&&!g.known.has(i)&&!g.ranges.some(r=>r.kind==='variable'&&i>=r.lo&&i<=r.hi))free.push(i)
  if(free.length===6)break
 }
 const map=make('map',p.focus)
 return {edges:g.count,unknown:g.unknown,variableCandidates:free,focus:p.focus,
  entrances:(g.incoming.get(map)||[]).slice(0,8).map(e=>[e.from,e.page,e.line]),
  note:'空变量仅为候选，使用前核实脚本和项目约定。'}
}
