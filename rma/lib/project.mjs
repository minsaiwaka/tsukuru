import {proveQuest} from './quest-run.mjs'
import {route} from './journey.mjs'
import {passage,inside,snapshot,buildMap,inspectCell,selectPage} from './spatial.mjs'
import {readPlugins} from './plugin-file.mjs'
import {splitLines} from './dialogue.mjs'
import {owner,accountBase} from './accounts.mjs'
import {restoreAsset} from './media-files.mjs'
import {studio,studioNames,sceneCommands} from './studio.mjs'
import {loadLegacy,legacyMap,legacyOutputs,floor} from './rgss-data.mjs'
import {identify} from './engines.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {cmd,branchEnd,terminated,validateCommandList,DEFAULT_EVENT_PAGE,messageCommands,diffMaps} from '../vendor/reuse.mjs'

export const hash=x=>createHash('sha256').update(x).digest('hex')
export function check(test,message){if(!test) throw new Error(message)}
const copy=structuredClone
const name=id=>'data/Map'+String(id).padStart(3,'0')+'.json'
const rows=m=>m.events.filter(Boolean)
const parse=text=>JSON.parse(text.replace(/^\uFEFF/,''))
function read(file,max=48000000){
  const st=fs.lstatSync(file)
  check(st.isFile()&&st.size<=max,'文件过大或不是普通文件。')
  return fs.readFileSync(file)
}
function dirs(root,folder){
 const base=path.join(root,folder)
 if(!fs.existsSync(base))return []
 check(fs.realpathSync(base)===base,'请用真实目录，不支持链接目录。')
 return fs.readdirSync(base,{withFileTypes:true}).filter(x=>x.isFile()).map(x=>x.name)
}
function talk(text,mz,speaker,indent=0){
 check(typeof text==='string'&&text.trim()&&text.length<=4000,'请提供 1–4000 字对话。')
 const list=messageCommands(splitLines(text.trim()),'',0,0,2,indent)
 if(mz) for(const c of list)if(c.code===101)c.parameters.push(speaker||'')
 return list
}
const page=(list,props={})=>({...copy(DEFAULT_EVENT_PAGE),list:terminated(list),...props})
function sample(){
 const maps=new Map()
 for(const [id,title,w,h] of [[1,'钟楼街',22,16],[2,'诊所大厅',16,12]]){
  const data=Array(w*h*6).fill(0)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const wall=x===0||y===0||y===h-1||x===w-1||(id===1&&((x>=2&&x<=6&&y>=2&&y<=6)||(x>=13&&x<=19&&y>=2&&y<=6)||(x>=3&&x<=7&&y>=11&&y<=14)))||(id===2&&y===4&&x>=4&&x<=11&&x!==8)
   data[y*w+x]=wall?2:1
  }
  maps.set(id,{width:w,height:h,tilesetId:1,displayName:title,scrollType:0,data,events:[null]})
 }
 const m=maps.get(1)
 m.events.push({id:1,name:'报刊亭',x:7,y:7,note:'',pages:[page(talk('晚报已经卖完了。',false))]})
 m.events.push({id:2,name:'旧路标',x:18,y:12,note:'',pages:[page([cmd(201,0,0,9,1,1,2,0)],{priorityType:0,trigger:1})]})
 return maps
}
const moves=[[0,1,2],[0,-1,8],[-1,0,4],[1,0,6]]
const active=p=>Object.entries(p.conditions||{}).some(([k,v])=>k.endsWith('Valid')&&v)
export const testPlugin=String.raw`/*:
 * @target MV MZ
 * @plugindesc [Tsukuru] F7 toggles tile coordinates during playtest.
 * @help Enable in Plugin Manager. In playtest press F7 on the map.
 */
(function(){
  'use strict';
  if (!Utils.isOptionValid('test')) return;
  var enabled = false, prior = Scene_Map.prototype.update;
  window.addEventListener('keydown', function(e){
    if(e.keyCode===118 && !e.repeat){ enabled=!enabled; e.preventDefault(); }
  });
  Scene_Map.prototype.update=function(){
    prior.apply(this, arguments);
    if (!this._tsukuruHUD && enabled){
      this._tsukuruHUD=new Sprite(new Bitmap(332,38));
      this._tsukuruHUD.x=12;this._tsukuruHUD.y=12;
      this.addChild(this._tsukuruHUD);
    }
    var s=this._tsukuruHUD;
    if(!s)return;
    s.visible=enabled;
    if(!enabled)return;
    var label='Map '+$gameMap.mapId()+'   X '+$gamePlayer.x+'   Y '+$gamePlayer.y+'   R '+$gameMap.regionId($gamePlayer.x,$gamePlayer.y);
    if(label===s._last)return;
    s._last=label;
    s.bitmap.clear(); s.bitmap.fillRect(0,0,332,38,'rgba(20,30,32,0.88)');
    s.bitmap.fontSize=18;s.bitmap.drawText(label,10,0,312,38,'left');
  };
})();`
export class Project{
 constructor(root){
  this.demo=!root
  this.maps=new Map();this.base=new Map();this.files=new Map()
  this.system={gameTitle:'雾镇手记',startMapId:1,startX:9,startY:12,switches:['','钟楼开门']}
  this.tiles=[null,{flags:[16,0,15]}];this.infos=[];this.common=[]
  this.version='MV';this.sheets=[];this.plugins=[];this.pluginList='';this.hud=false
  this.title='雾镇手记';this.route=null
  this.db={};this.extra=new Map()
  if(!root){
   this.maps=sample()
   this.system.variables=['','小时']
   this.db.Actors=[null,{id:1,name:'阿澄',profile:'',classId:1,initialLevel:1,maxLevel:99,characterName:'',characterIndex:0,faceName:'',faceIndex:0}]
   this.db.Classes=[null,{id:1,name:'学徒',params:Array.from({length:8},(_,k)=>Array.from({length:100},(_,i)=>i*(k?1:10)+10))}]
  }
  else{
   this.root=fs.realpathSync(path.resolve(root))
   const privateBase=path.resolve(accountBase,'accounts').toLowerCase()
   check(!this.root.toLowerCase().startsWith(privateBase+path.sep)&&this.root.toLowerCase()!==privateBase,'请选择独立的游戏工程。')
   const markers=dirs(this.root,'')
   this.version=identify(markers)
   if(['XP','VXAce'].includes(this.version))loadLegacy(this)
   else{
   const inputs=dirs(this.root,'data')
   check(inputs.includes('System.json')&&inputs.includes('MapInfos.json'),'缺少 data/System.json 或 MapInfos.json。')
   const json=rel=>{
    const bytes=read(path.join(this.root,rel))
    this.files.set(rel,hash(bytes))
    try{return parse(bytes.toString())}catch{throw Error(rel+' 不是有效的 JSON。')}
   }
   this.system=json('data/System.json');this.infos=json('data/MapInfos.json')
   for(const t of ['Actors','Classes','Skills','Items','Weapons','Armors','States','Enemies','Troops','Animations'])if(inputs.includes(t+'.json'))this.db[t]=json('data/'+t+'.json')
   this.title=this.system.gameTitle||path.basename(this.root)
   this.tiles=inputs.includes('Tilesets.json')?json('data/Tilesets.json'):[]
   if(inputs.includes('CommonEvents.json'))this.common=json('data/CommonEvents.json')
   this.sheets=dirs(this.root,'img/characters').filter(x=>/\.png$/i.test(x))
   this.plugins=dirs(this.root,'js/plugins').filter(x=>/\.js$/i.test(x))
   if(dirs(this.root,'js').includes('plugins.js'))this.pluginList=read(path.join(this.root,'js/plugins.js'),5000000).toString()
   for(const f of inputs.filter(x=>/^Map\d{3}\.json$/.test(x)).sort()){
    const id=Number(f.slice(3,6)),m=json('data/'+f)
    check(Array.isArray(m.events)&&Array.isArray(m.data)&&m.width>0&&m.height>0&&m.width*m.height<=1000000&&m.data.length===m.width*m.height*6,'地图结构异常 '+f)
    this.maps.set(id,m)
   }
   check(this.maps.size,'未找到 MapXXX.json。')
   }
  }
  this.originalDb={...this.db}
  this.base=new Map(this.maps)
  this.focus=this.maps.has(this.system.startMapId)?this.system.startMapId:this.maps.keys().next().value
  this.edits=[];this.rev=randomUUID()
 }
 mapFile(id){return this.legacy?legacyMap(this,id):name(id)}
 get(id){const m=this.maps.get(id);check(m,'没有地图 #'+id);return m}
 label(id){return this.infos[id]?.name||this.maps.get(id)?.displayName||name(id).slice(5,-5)}
 flags(m){return this.tiles[m.tilesetId]?.flags}
 overview(){return {...(this.legacy?{spawn:{mapId:this.system.startMapId,x:this.system.startX,y:this.system.startY}}:{}),title:this.title,version:this.version,demo:this.demo,blank:this.get(this.focus).note==='<TsukuruBlank>',start:[this.system.startMapId,this.system.startX,this.system.startY],
  maps:[...this.maps].map(([id,m])=>({id,name:this.label(id),width:m.width,height:m.height,events:rows(m).length})),pending:this.edits}}
 view(id){
  const m=this.get(id),grid=[],g=buildMap(this,id,snapshot(this))
  for(let y=0;y<m.height;y++){
   let line=''
   for(let x=0;x<m.width;x++){
    const mask=g.mask(x,y),obstacle=g.events(x,y).some(q=>q.priority===1&&!q.through)
    line+=obstacle?'X':mask===null?'?':mask===15?'#':mask?'+':'.'
   }
   grid.push(line)
  }
  return {id,grid,events:rows(m).map(e=>({id:e.id,name:e.name,x:e.x,y:e.y,page:g.all.get(e.id).index,added:!this.base.get(id).events[e.id]})),route:this.route?.id===id?this.route.points:[]}
 }
 detail(id,eventId,offset=0,line=1){
  const m=this.get(id),s=snapshot(this);this.focus=id
  const events=rows(m).filter(e=>!eventId||e.id===eventId)
  if(eventId)check(events.length,'未找到事件。')
  return {map:this.label(id),size:[m.width,m.height],offset,nextOffset:events.length>offset+120?offset+120:null,events:events.slice(offset,offset+120).map(e=>({id:e.id,name:e.name,x:e.x,y:e.y,initialPage:selectPage(e,s,id),pages:e.pages.map(p=>({trigger:p.trigger,priority:p.priorityType,through:p.through,moveType:p.moveType,tileId:p.image?.tileId,character:p.image?.characterName,conditions:active(p)?p.conditions:undefined,line:eventId?line:undefined,totalLines:p.list.length,commands:eventId?p.list.slice(line-1,line+119):p.list.slice(0,7).map(c=>c.code)}))})),count:events.length}
 }
 scan(limit=50){
  const issues=[],notes=[];let pages=0,transfers=0
  const inspect=(list,loc)=>{
   for(const err of validateCommandList(list))issues.push(loc+' 指令结构 '+err)
   for(const c of list){
    const p=c.parameters||[]
    if(c.code===201){
     transfers++
     if(p[0]!==0){notes.push(loc+' 使用变量传送，需运行时确认。');continue}
     const target=this.maps.get(p[1])
     if(!target)issues.push(loc+' 传送目标地图 #'+p[1]+' 不存在。')
     else if(!inside(target,p[2],p[3]))issues.push(loc+' 传送落点越界。')
     else if(moves.every(d=>passage(target,this.flags(target),p[2],p[3],d[2])===false))notes.push(loc+' 落点四向图块均阻挡。')
    }
    if(c.code===117&&!this.common[p[0]])issues.push(loc+' 引用的公共事件 #'+p[0]+' 未找到。')
   }
  }
  for(const [id,m] of this.maps){
   const ids=new Set()
   m.events.forEach((e,i)=>{
    if(!e)return
    const loc='#'+id+'「'+this.label(id)+'」事件 '+e.id+'「'+e.name+'」'
    if(ids.has(e.id)||e.id!==i)issues.push(loc+' 编号重复或与数组索引不符。')
    ids.add(e.id)
    if(!inside(m,e.x,e.y))issues.push(loc+' 坐标越界。')
    if(!e.pages.length)issues.push(loc+' 缺少事件页。')
    e.pages.forEach((p,j)=>{
     pages++
     const key=loc+' P'+(j+1)
     if(j&&!active(p))notes.push(key+' 无条件高优先级页可能遮盖前页。')
     if(p.trigger===3&&!active(p)&&!p.list.some(c=>c.code===123&&c.parameters[1]===0&&e.pages.slice(j+1).some(a=>a.conditions.selfSwitchValid&&a.conditions.selfSwitchCh===c.parameters[0])))notes.push(key+' 无条件自动执行，请确认有结束或切页条件。')
     if(p.image?.characterName&&!this.sheets.includes(p.image.characterName+'.png'))issues.push(key+' 缺少行走图 '+p.image.characterName+'.png')
     inspect(p.list,key)
    })
   })
  }
  for(const e of this.common)if(e)inspect(e.list,'公共事件 #'+e.id)
  for(const item of this.infos)if(item&&!this.maps.has(item.id))issues.push('目录中缺少地图文件 #'+item.id)
  return {maps:this.maps.size,pages,transfers,errors:issues.length,issues:issues.slice(0,limit),warnings:notes.length,notes:notes.slice(0,30)}
 }
 characters(){
  const sheets=this.sheets.map(file=>{
   const buf=this.extra.get('img/characters/'+file)||Buffer.alloc(24)
   if(!this.extra.has('img/characters/'+file)){
    const fd=fs.openSync(this.legacy?this.sheetPaths.get(file):path.join(this.root,'img/characters',file),'r')
    try{fs.readSync(fd,buf,0,24,0)}finally{fs.closeSync(fd)}
   }
   if(buf.toString('hex',0,8)!=='89504e470d0a1a0a'||buf.toString('ascii',12,16)!=='IHDR')return {file,error:'PNG 头异常'}
   const xp=this.version==='XP',single=xp||/^[!$]*\$/.test(file),w=buf.readUInt32BE(16),h=buf.readUInt32BE(20),x=w/(xp?4:single?3:12),y=h/(single?4:8)
   return {file,single,size:[w,h],frame:[x,y],error:!x||!y||!Number.isInteger(x)||!Number.isInteger(y)?'无法整除，请核对 $ 前缀及帧尺寸':null}
  })
  const issues=sheets.filter(s=>s.error)
  return {count:sheets.length,issueCount:issues.length,issues:issues.slice(0,40),sheets:sheets.slice(0,90)}
 }
 pluginsReport(){
  let cfg,standard
  try{const result=readPlugins(this.pluginList);cfg=result.list;standard=result.standard}catch{return {note:'未找到可静态解析的 plugins.js。',files:this.plugins.slice(0,80)}}
  const enabled=cfg.filter(o=>o.status).map(o=>o.name),issues=[]
  enabled.forEach((n,i)=>{
   if(!this.plugins.includes(n+'.js'))issues.push('缺少或大小写不符 '+n+'.js')
   if(enabled.indexOf(n)!==i)issues.push('重复启用 '+n)
  })
  return {enabled,issues,standard,note:this.version==='MV'&&!standard?'plugins.js 缺少标准头或独立声明行，MV 编辑器可能无法读入。':undefined,limit:'只读配置检查，不执行工程脚本。'}
 }
 dialogue(text,name){return talk(text,this.version==='MZ',name)}
 add(a){
  const id=a.mapId,m=this.get(id)
  check(inside(m,a.x,a.y),'新事件坐标越界。')
  check(!rows(m).some(e=>e.x===a.x&&e.y===a.y),'此格已有事件，请换空位。')
  const pages=[],scene=a.type==='scene',npc=scene||a.type==='npc'
  check(npc||a.type==='transfer','只支持 npc 或 transfer。')
  check(typeof a.name==='string'&&a.name.trim().length>0&&a.name.length<=80,'请指定简短事件名。')
  let summary
  if(npc){
   if(this.legacy){
    check(!scene&&(!a.choices||a.choices.length<=4),'RGSS supports up to four choices.')
    if(this.version==='XP')check(!a.characterIndex,'XP uses one character per sheet.')
   }
   const list=scene?sceneCommands(this,a):talk(a.text,this.version==='MZ',a.name)
   if(a.choices?.length){
    check(Array.isArray(a.choices)&&a.choices.length>=2&&a.choices.length<=6,'需要 2–6 个选项。')
    const labels=a.choices.map(c=>c.label)
    check(labels.every(l=>typeof l==='string'&&l.trim()&&l.length<=100),'选项名称异常。')
    list.push(cmd(102,0,labels,-1,0,2,0))
    a.choices.forEach((c,i)=>list.push(cmd(402,0,i,c.label),...talk(c.reply,this.version==='MZ',a.name,1),branchEnd(1)))
    list.push(cmd(404,0))
   }
   if(a.repeatText)list.push(cmd(123,0,'A',0))
   const first=page(list)
   if(a.character){
    check(this.sheets.includes(a.character+'.png'),'工程中没有这张行走图。请先查素材。')
    const index=a.characterIndex??0
    check(Number.isInteger(index)&&index>=0&&index<=(/^[!$]*\$/.test(a.character)?0:7),'行走图序号无效。')
    Object.assign(first.image,{characterName:a.character,characterIndex:index})
   }
   pages.push(first)
   if(a.repeatText){
    const next=page(talk(a.repeatText,this.version==='MZ',a.name),{image:copy(first.image)})
    next.conditions.selfSwitchValid=true;pages.push(next)
   }
   summary=scene?'剧情 · '+a.beats.length+' 段':'对话「'+a.text+'」'+(a.character?' · '+a.character:' · 无图像，确认键触发')+(a.choices?.length?' · '+a.choices.map(x=>x.label+'→'+x.reply).join(' / '):'')+(a.repeatText?' · 再次「'+a.repeatText+'」':'')
  }else{
   const dest=this.get(a.toMap)
   check(inside(dest,a.toX,a.toY),'传送落点越界。')
   check(!moves.every(d=>passage(dest,this.flags(dest),a.toX,a.toY,d[2])===false),'目标图块四面阻挡。')
   check(!rows(dest).some(e=>e.x===a.toX&&e.y===a.toY),'目标格也有事件，可能立即弹回。请选旁边空格。')
   check(!(id===a.toMap&&a.x===a.toX&&a.y===a.toY),'起点与终点相同。')
   check(!moves.every(d=>passage(m,this.flags(m),a.x,a.y,d[2])===false),'入口四面阻挡，无法踩上。')
   pages.push(page([cmd(201,0,0,a.toMap,a.toX,a.toY,0,0)],{priorityType:0,trigger:1}))
   summary='玩家接触 → #'+a.toMap+' ('+a.toX+', '+a.toY+')'
  }
  if(this.version==='XP'&&!a.character)for(const pg of pages)pg.priorityType=0
  for(const p of pages)check(validateCommandList(p.list).length===0,'指令未闭合。')
  const eventId=Math.max(1,m.events.length)
  check(eventId<=999&&m.events.every((e,i)=>!e||e.id===i),'事件 ID 不符合安全追加条件。')
  const next={...m,events:m.events.slice()}
  next.events[eventId]={id:eventId,x:a.x,y:a.y,name:a.name.trim(),note:'',pages}
  this.maps.set(id,next);this.focus=id;this.rev=randomUUID();this.route=null
  const item={file:this.mapFile(id),eventId,x:a.x,y:a.y,name:a.name,summary}
  this.edits.push(item);return item
 }
 revise(a){
  const m=this.get(a.mapId),e=copy(m.events[a.eventId]),pageNo=a.page||1
  check(e&&e.id===a.eventId&&Number.isInteger(pageNo)&&e.pages[pageNo-1],'事件或页码无效，均从 1 开始。')
  const list=e.pages[pageNo-1].list
  const matches=list.map((c,i)=>({c,i})).filter(({c,i})=>(a.line==null||a.line===i+1)&&(a.type==='text'?c.code===401&&c.parameters[0]===a.oldText:c.code===201&&c.parameters[0]===0))
  check(matches.length===1,'未找到唯一匹配，请核对原句、页码或指定指令行号。')
  const {c,i}=matches[0]
  let summary
  if(a.type==='text'){
   check(typeof a.text==='string'&&a.text.trim()&&!/[\r\n]/.test(a.text)&&a.text.length<=1000,'请提供单行新台词。')
   const vars=s=>s.match(/\\(?:[VNPIC]\[\d+\]|G|[.!|^><{}$])/gi)?.sort().join()||''
   check(vars(a.oldText)===vars(a.text),'请保留原句的变量和控制符。')
   summary='「'+a.oldText+'」→「'+a.text+'」';c.parameters[0]=a.text
  }else{
   check(a.type==='transfer','仅修改台词或直接指定的传送。')
   const d=this.get(a.toMap)
   check(inside(d,a.toX,a.toY),'落点越界。')
   check(!rows(d).some(r=>r.x===a.toX&&r.y===a.toY),'落点有事件，可能循环触发。')
   check(!moves.every(dir=>passage(d,this.flags(d),a.toX,a.toY,dir[2])===false),'目标四面阻挡。')
   summary='传送 '+c.parameters.slice(1,4).join(',')+' → '+[a.toMap,a.toX,a.toY].join(',')
   c.parameters.splice(1,3,a.toMap,a.toX,a.toY)
  }
  check(!validateCommandList(list).length,'原页有结构错误，需先修复。')
  const next={...m,events:m.events.slice()};next.events[e.id]=e
  this.maps.set(a.mapId,next);this.focus=a.mapId;this.rev=randomUUID()
  const edit={file:this.mapFile(a.mapId),eventId:e.id,name:e.name,x:e.x,y:e.y,modified:true,summary:'P'+pageNo+' L'+(i+1)+' · '+summary}
  this.edits.push(edit);return edit
 }
 changed(){return [...this.maps].filter(([id,m])=>m!==this.base.get(id))}
 verify(){
  const maps=this.changed().map(([id,m])=>{
   const diff=diffMaps(this.base.get(id),m)
   const ok=diff.events.edited.every(e=>this.edits.some(r=>r.modified&&r.eventId===e&&r.file===this.mapFile(id)))
   const expected=new Map(this.painted?.get(id))
   for(const r of this.edits)if(r.file===this.mapFile(id)&&Number.isInteger(r.cell)&&!this.painted?.has(id))expected.set(r.cell,r.after)
   const original=this.base.get(id).data
   check(m.data.length===original.length&&m.data.every((v,i)=>v===(expected.has(i)?expected.get(i):original[i])),'存在未声明的地图图层修改。')
   check(!diff.sizeChanged&&!diff.events.removed.length&&!diff.events.moved.length&&ok,'存在预期以外的变化。')
   return {file:this.mapFile(id),added:diff.events.added,edited:diff.events.edited,cells:diff.changedCells.length}
  })
  const playability=this.edits.filter(r=>r.quest).map(r=>proveQuest(this,r.quest))
  return {maps,playability,tables:this.changedTables(),extra:[...this.extra.keys()],plugin:this.hud,scan:this.scan(),status:'静态检查，未运行游戏。'}
 }
 changedTables(){return Object.keys(this.db).filter(t=>this.db[t]!==this.originalDb[t])}
 outputs(){
  if(this.legacy)return legacyOutputs(this)
  const files=new Map(this.extra)
  for(const [id,m] of this.changed())files.set(name(id),JSON.stringify(m))
  for(const table of this.changedTables())files.set('data/'+table+'.json',JSON.stringify(this.db[table]))
  if(this.hud)files.set('js/plugins/TsukuruHUD.js',testPlugin)
  return files
 }
 run(tool,a={}){
  if(this.legacy){
   if(tool==='rgss_floor')return floor(this,a)
   check(['project','inspect_cell','inspect_map','audit','sprites','pathfind','draft_event','revise_event','verify','trace_quest','event_contact','revise_page','revise_tile','map_grid','review_story'].includes(tool),'This tool does not support RGSS projects.')
  }
  if(tool==='_materialize')return restoreAsset(this,a)
  if(studioNames.has(tool))return studio(this,tool,a)
  switch(tool){
   case 'project':return this.overview()
   case 'inspect_cell':return inspectCell(this,a)
   case 'inspect_map':return this.detail(a.mapId,a.eventId,a.offset,a.line)
   case 'audit':return this.scan()
   case 'sprites':return this.characters()
   case 'plugins':return this.pluginsReport()
   case 'pathfind':{
    const r=route(this,a)
    this.focus=a.mapId;this.route={id:a.mapId,points:r.points}
    return {...r,points:r.points.slice(0,100)}
   }
   case 'draft_event':return this.add(a)
   case 'revise_event':return this.revise(a)
   case 'draft_hud':
    check(!this.hud&&!this.plugins.some(p=>p.toLowerCase()==='tsukuruhud.js'),'插件已存在。')
    this.hud=true;this.rev=randomUUID()
    this.edits.push({file:'js/plugins/TsukuruHUD.js',name:'坐标 HUD',summary:'测试模式按 F7 查看地图、坐标和区域。需手动启用。'})
    return this.edits.at(-1)
   case 'verify':return this.verify()
   default:throw Error('不支持此工具。')
  }
 }
 exportFiles(out,revision){
  check(this.rev===revision&&this.edits.length,'草稿已更新或已失效。')
  const results=this.verify()
  if(!this.demo)for(const [rel,digest] of this.files)check(hash(read(path.join(this.root,rel)))===digest,'源工程已变化，请重载并重新生成。')
  const folder=path.join(out,(this.demo?'DEMO-':'Patch-')+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,6))
  fs.mkdirSync(folder,{recursive:true})
  const store=owner(),manifest=[]
  const write=(rel,b)=>{
   if(store){store.write(path.join(folder,hash(rel)),b,true);manifest.push(rel);return}
   const file=path.join(folder,rel);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,b,{flag:'wx'})}
  for(const [rel,data] of this.outputs()){
   if(this.files.has(rel)){
    const old=read(path.join(this.root,rel))
    check(hash(old)===this.files.get(rel),'源文件已更新。')
    write('before/'+rel,old)
   }
   write('after/'+rel,data)
   check(hash(outputRead(folder,'after/'+rel))===hash(data),'交付文件复核失败。')
  }
  write('review.json',JSON.stringify({title:this.title,demo:this.demo,version:this.version,edits:this.edits,results,original:Object.fromEntries(this.files)},null,2))
  write('说明.txt',this.demo?'仅为模拟工程的工具输出，不能覆盖真实地图。':'before 保存原文件，after 保存修改版。未写入时可把 after 按目录合并至副本。重开编辑器试玩，新增插件需手动启用。回退时还原 before，并移除本次新增的文件。')
  if(store)store.write(path.join(folder,'index.tsk'),JSON.stringify(manifest),true)
  return folder
 }
 apply(out,revision){
  check(!this.demo,'演示不能写回。')
  const folder=this.exportFiles(out,revision),written=[]
  const parts=[...this.outputs().keys()]
  const write=(dest,buf)=>{
   const tmp=dest+'.tsukuru-'+randomUUID()+'.tmp'
   fs.writeFileSync(tmp,buf,{flag:'wx'})
   try{fs.renameSync(tmp,dest)}catch(e){fs.unlinkSync(tmp);throw e}
  }
  try{
   for(const rel of parts){
    const dest=path.join(this.root,rel),after=outputRead(folder,'after/'+rel)
    if(!fs.existsSync(path.dirname(dest))){
     let parent=this.root
     for(const key of rel.split('/').slice(0,-1)){
      parent=path.join(parent,key)
      if(!fs.existsSync(parent))fs.mkdirSync(parent)
      check(fs.realpathSync(parent)===parent,'目录发生了变化。')
     }
    }
    check(fs.realpathSync(path.dirname(dest))===path.dirname(dest),'目录发生了变化。')
    if(this.files.has(rel)){
     const old=read(dest)
     check(hash(old)===this.files.get(rel),'工程文件已更新。')
     write(dest,after);written.push({dest,old,after})
    }else{fs.writeFileSync(dest,after,{flag:'wx'});written.push({dest,after})}
    check(hash(read(dest))===hash(after),'写入后校验失败。')
   }
  }catch(e){
   for(const {dest,old,after} of written.reverse()){
    try{if(hash(read(dest))===hash(after)){if(old)write(dest,old);else fs.unlinkSync(dest)}}catch{}
   }
   throw Error('写入未完成，已尝试回退。请核对备份 '+folder+' '+e.message)
  }
  return folder
 }
}

function outputRead(folder,rel){
 const store=owner()
 return store?store.read(path.join(folder,hash(rel))):read(path.join(folder,rel))
}
export function releaseOutput(folder,external){
 const store=owner()
 check(store&&path.dirname(folder)===store.output&&/^(?:DEMO|Patch)-[a-z0-9.-]+$/i.test(path.basename(folder)),'没有此交付记录。')
 const names=JSON.parse(store.read(path.join(folder,'index.tsk')).toString())
 const copy=path.join(external,path.basename(folder)+'-'+randomUUID().slice(0,8))
 fs.mkdirSync(copy,{recursive:true})
 for(const name of names){
  check(!/[\\:]/.test(name)&&!name.split('/').some(p=>!p||p==='.'||p==='..'),'无效的文件名。')
  const dest=path.join(copy,name)
  fs.mkdirSync(path.dirname(dest),{recursive:true})
  fs.writeFileSync(dest,outputRead(folder,name),{flag:'wx'})
 }
 return copy
}

export {passage,inside,moves}
