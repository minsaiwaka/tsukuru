import {draftRoom,roomTool} from './room.mjs'
import {worldTools,worldAction} from './world.mjs'
import {sceneTool,reviewScene,stageTool,stagePortrait} from './presentation.mjs'
import {mapTools,mapAction} from './map-tools.mjs'
import {reviewStory,reviseDialogue} from './dialogue.mjs'
import {reviewGame,regions,odds} from './systems.mjs'
import {characterSheet,characterTool} from './characters.mjs'
import {gameplayTools,composite} from './gameplay.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {Script} from 'node:vm'
import {check} from './project.mjs'
import {encodePixels} from './pixels.mjs'
import {cmd,messageCommands,branchEnd} from '../vendor/reuse.mjs'

const str={type:'string'},pos={type:'integer',minimum:1},num={type:'integer'}
const idx={type:'integer',minimum:0,maximum:7}
const object=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false})
const choose=(...values)=>({type:'string',enum:values})
const list=(items,maxItems=60)=>({type:'array',items,minItems:1,maxItems})
const tool=(name,description,properties,required=[])=>({name,description,parameters:object(properties,required)})
export const attributes=['mhp','mmp','atk','def','mat','mdf','agi','luk']
const imageDirs=['characters','faces','pictures','parallaxes','titles1','titles2','system','tilesets','sv_actors','enemies','sv_enemies','battlebacks1','battlebacks2']
const audioDirs=['bgm','bgs','me','se']
const beats=object({
 type:choose('say','choice','switch','variable','wait','picture','erase','common','voice'),actorId:pos,speaker:str,text:str,frames:pos,id:pos,
 value:num,name:str,x:num,y:num,options:list(object({label:str,reply:str},['label','reply']),6)
},['type'])
export const studioTools=[roomTool,...worldTools,stageTool,sceneTool,...mapTools,characterTool,...gameplayTools,
 tool('review_story','查地图事件对话框的行号、换行、超宽及剧情约定。checks 指定某事件页必须出现或不出现的字词。仅检查文字，不推断语义。',{mapId:pos,eventId:pos,page:pos,columns:{type:'integer',minimum:8,maximum:80},checks:list(object({mapId:pos,eventId:pos,page:pos,phrase:{...str,minLength:1,maxLength:100},present:{type:'boolean'}},['mapId','eventId','page','phrase','present']),30)}),
 tool('revise_dialogue','按 review_story 给出的 101 起始行修改完整对话框。oldText 必须与原文完全相同，保留控制符、脸图、姓名及分支。多个框从末尾开始改。',{mapId:pos,eventId:pos,page:pos,line:pos,oldText:str,text:{...str,minLength:1,maxLength:2000}},['mapId','eventId','page','line','oldText','text']),
 tool('review_game','分项检查开场、自动执行、事件页、职业习得、遇敌概率、敌群行动、发布依赖。可限定地图、人物和等级。静态检查。',{scope:choose('release','opening','events','party','battle'),mapId:pos,actorId:pos,level:{...pos,maximum:99}},['scope']),
 tool('draft_learning','为职业新增一项现有技能的习得等级。影响共享该职业的角色。不改旧存档或类型许可。',{classId:pos,skillId:pos,level:{...pos,maximum:99}},['classId','skillId','level']),
 tool('draft_encounter','增加随机遇敌。region 为 0 时全图，其他编号须有对应区域。按现有敌群和权重计算。',{mapId:pos,troopId:pos,region:{type:'integer',minimum:0,maximum:255},weight:{...pos,maximum:100}},['mapId','troopId','region','weight']),
 tool('asset_catalog','按类型和名称查工程现有图像或音频文件，仅列文件元数据。图像附 PNG 尺寸。',{kind:choose(...imageDirs,...audioDirs),query:str,offset:{type:'integer',minimum:0}}),
 tool('music_audit','只读扫描地图、公共事件、系统和事件页的音频引用及缺失文件，按地图或文件名筛选。',{mapId:pos,query:str}),
 tool('balance_report','按指定等级比较不同职业在同一参数上的分布，标记与均值偏差超过两倍标准差的职业。',{level:pos,param:choose(...attributes)},['level','param']),
 tool('actor_stats','查看当前人物、职业、初始等级和指定等级的八项基础参数，不计装备和特性。',{actorId:pos,levels:list(pos,20)},['actorId']),
 tool('draft_actor','修改指定人物资料。新增时 actorId 填下一个编号并提供 cloneFrom 模板。不替换原人物的其他字段。',{actorId:pos,cloneFrom:pos,name:str,nickname:str,profile:str,classId:pos,initialLevel:pos,maxLevel:pos,characterName:str,characterIndex:idx,faceName:str,faceIndex:idx},['actorId']),
 tool('draft_curve','调整职业一项参数的等级曲线。在两端等级之间线性插值。影响共用该职业的角色。',{classId:pos,param:choose(...attributes),levelFrom:pos,levelTo:pos,from:num,to:num},['classId','param','levelFrom','levelTo','from','to']),
 tool('draft_scene','在空格创建确认键触发的剧情。say 用 text，可带 actorId 或 speaker。choice 用 options。switch 用 id 和 0 关 1 开。variable 用 id 和常量 value。wait 用 frames。picture 用 id,name,x,y。erase、common 用 id。voice 用 name 播放 SE 中的已有对白或新生成的配音。',{mapId:pos,name:str,x:num,y:num,actorId:pos,character:str,characterIndex:idx,beats:list(beats,100),repeatText:str},['mapId','name','x','y','beats']),
 tool('draft_pixel','把显式像素矩阵做成透明 PNG 草稿。palette 为 #RRGGBB 数组，rows 等宽，. 或 0 透明，1–F 表示色板索引。character 须完整 3×4 帧表，名字自动加 $。',{name:str,kind:choose('picture','character'),palette:list(str,15),rows:list(str,192),scale:{type:'integer',minimum:1,maximum:8}},['name','kind','palette','rows']),
 tool('draft_ui','生成对话框样式插件 TsukuruMessage，仅影响消息窗口。支持字号、底色透明度和内容边距。',{fontSize:num,opacity:num,padding:num}),
 tool('draft_plugin','创建独立的游戏 JS 插件，传不带后缀的英文文件名和完整源码。只编译查语法，不执行，不自动启用。',{name:str,source:str},['name','source']),
 tool('draft_document','创建随工程交付的 Markdown 设计稿。适合剧本、人物小传、UI 规格、美术需求、已有音乐引用表和测试清单。',{title:str,content:str},['title','content'])
]
export const editNames=new Set(['rgss_floor','revise_costume','revise_picture','stage_portrait','revise_page','revise_tile','revise_dialogue','draft_event','draft_hud','revise_event',...studioTools.filter(t=>t.name.startsWith('draft_')).map(t=>t.name)])
export const studioNames=new Set(studioTools.map(s=>s.name))
const param=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b
const clean=(s,len=64)=>typeof s==='string'&&s.trim()&&s.length<=len&&!/[\r\n\0]/.test(s)
function filenames(p,dir){
 const files=new Set()
 const full=p.root&&path.join(p.root,dir)
 if(full&&fs.existsSync(full)&&fs.realpathSync(full)===full){
  for(const e of fs.readdirSync(full,{withFileTypes:true}))if(e.isFile())files.add(e.name)
 }
 for(const f of p.extra.keys())if(f.startsWith(dir+'/'))files.add(f.slice(dir.length+1))
 return [...files]
}
function validGraphic(p,dir,name,index){
 if(!name)return
 check(filenames(p,'img/'+dir).includes(name+'.png'),'图像不存在 '+dir+'/'+name+'.png')
 check(param(index,0,dir==='characters'&&/^[!$]*\$/.test(name)?0:7),'图像索引错误。')
}
function catalog(p,a){
 const rows=[]
 for(const kind of a.kind?[a.kind]:imageDirs.concat(audioDirs)){
  const png=imageDirs.includes(kind)
  const dir=(png?'img/':'audio/')+kind
  for(const f of filenames(p,dir)){
   if(!(png?/\.png$/i:/\.(ogg|m4a|wav|mp3)$/i).test(f)||!(a.query||'').toLowerCase().split('|').some(v=>f.toLowerCase().includes(v.trim())))continue
   const file=dir+'/'+f
   const row={kind,file,staged:p.extra.has(file)}
   if(png){
    let bytes=p.extra.get(file)
    if(!bytes){
     bytes=Buffer.alloc(24)
     const h=fs.openSync(path.join(p.root,file),'r')
     try{fs.readSync(h,bytes,0,24,0)}finally{fs.closeSync(h)}
    }
    if(bytes.toString('hex',0,8)==='89504e470d0a1a0a')row.size=[bytes.readUInt32BE(16),bytes.readUInt32BE(20)]
    else row.error='PNG 文件头异常'
   }
   rows.push(row)
  }
 }
 const offset=a.offset||0
 return {count:rows.length,items:rows.slice(offset,offset+80),next:rows.length>offset+80?offset+80:null}
}
function musicAudit(p,a){
 const formats=new Map()
 for(const kind of audioDirs)for(const f of filenames(p,'audio/'+kind)){
  if(!/\.(ogg|m4a)$/i.test(f))continue
  const key=kind+'/'+f.slice(0,-4)
  if(!formats.has(key))formats.set(key,[])
  formats.get(key).push(f.slice(-3))
 }
 const refs=[]
 function add(kind,obj,where){
  const name=obj?.name
  if(!name||!name.toLowerCase().includes((a.query||'').toLowerCase()))return
  const files=formats.get(kind+'/'+name)||[]
  refs.push({where,kind,name,formats:files,missing:!files.length})
 }
 function scan(list,where){
  list.forEach((c,i)=>{
   const kind=({241:'bgm',245:'bgs',249:'me',250:'se',132:'bgm',133:'me',139:'me',140:'bgm'})[c.code]
   if(kind)add(kind,c.parameters[c.code===140?1:0],where+' L'+(i+1))
  })
 }
 if(a.mapId)p.get(a.mapId)
 for(const [id,m] of p.maps){
  if(a.mapId&&id!==a.mapId)continue
  if(m.autoplayBgm)add('bgm',m.bgm,'地图 '+id)
  if(m.autoplayBgs)add('bgs',m.bgs,'地图 '+id)
  for(const e of m.events)if(e)e.pages.forEach((page,i)=>scan(page.list,'地图 '+id+' 事件 '+e.id+' P'+(i+1)))
 }
 if(!a.mapId){
  for(const e of p.common)if(e)scan(e.list,'公共事件 '+e.id)
  for(const k of ['titleBgm','battleBgm','victoryMe','defeatMe','gameoverMe'])add(k.endsWith('Bgm')?'bgm':'me',p.system[k],k)
  p.system.sounds?.forEach((o,i)=>add('se',o,'系统音效 '+i))
 }
 return {count:refs.length,missing:refs.filter(r=>r.missing).length,refs,scope:'按原名检查项目内 OGG 和 M4A 引用，未解码或播放。'}
}
function assertDb(p,table,id){
 const row=p.db[table]?.[id]
 check(row&&row.id===id,table+' 不存在编号 '+id)
 return row
}
function stage(p,row){
 p.edits.push(row);p.rev=randomUUID()
 return row
}
function draftDb(p,table,id,next,summary){
 const data=p.db[table].slice()
 data[id]=next
 p.db={...p.db,[table]:data}
 return stage(p,{name:next.name,file:'data/'+table+'.json',recordId:id,table,modified:!!p.originalDb[table][id],summary})
}
function learn(p,{classId,skillId,level}){
 const c=assertDb(p,'Classes',classId),skill=assertDb(p,'Skills',skillId)
 check(skill.name&&param(level,1,99),'技能或等级无效。')
 check(!c.learnings?.some(r=>r.skillId===skillId),'该职业已配置这项技能。')
 const learnings=[...(c.learnings||[]),{level,note:'',skillId}].sort((a,b)=>a.level-b.level||a.skillId-b.skillId)
 const actors=p.db.Actors?.filter(a=>a?.classId===classId).map(a=>a.id)||[]
 const row=draftDb(p,'Classes',classId,{...c,learnings},'Lv.'+level+' 习得 '+skill.name+' · '+actors.length+' 名角色共用')
 return {...row,actors,skillId,level}
}
function encounter(p,{mapId,troopId,region,weight}){
 const m=p.get(mapId),troop=assertDb(p,'Troops',troopId)
 check(troop.members?.length&&troop.members.every(e=>p.db.Enemies?.[e.enemyId]),'敌群为空或敌人缺失。')
 check(param(region,0,255)&&param(weight,1,100)&&param(m.encounterStep,1,999),'区域、权重或地图遇敌步数无效。')
 const all=regions(m)
 check(!region||all.has(region),'地图上未标记这个区域。')
 const old=m.encounterList||[]
 check(!old.some(x=>x.troopId===troopId&&(!region||!x.regionSet.length||x.regionSet.includes(region))),'该敌群已有重叠的出现场所。')
 const entry={troopId,regionSet:region?[region]:[],weight}
 const next={...m,encounterList:[...old,entry]}
 const chances=[...all.keys()].filter(r=>!region||r===region).map(r=>({region:r,before:odds(m,r),after:odds(next,r)}))
 p.maps.set(mapId,next)
 const slot=old.length,file='data/Map'+String(mapId).padStart(3,'0')+'.json'
 const row=stage(p,{name:troop.name,file,mapId,encounter:slot,modified:true,summary:'敌群 #'+troopId+' · '+(region?'区域 #'+region:'全域')+' · 权重 '+weight})
 return {...row,chances:chances.slice(0,32),total:chances.length}
}
function actor(p,a){
 const {actorId:id,cloneFrom,...changes}=a
 check(!cloneFrom||(id===p.db.Actors?.length&&id<=999),'新增人物请指定 Actors 的下一个空编号。')
 const old=assertDb(p,'Actors',cloneFrom||id)
 const n={...old,...changes,id}
 check(clean(n.name)&&param(n.initialLevel,1,n.maxLevel)&&param(n.maxLevel,1,99),'人物名或等级范围无效。')
 check(typeof n.profile==='string'&&n.profile.length<=2000,'人物小传最多 2000 字。')
 assertDb(p,'Classes',n.classId)
 if('faceName' in changes||'faceIndex' in changes)validGraphic(p,'faces',n.faceName,n.faceIndex)
 if('characterName' in changes||'characterIndex' in changes)validGraphic(p,'characters',n.characterName,n.characterIndex)
 const keys=Object.keys(changes).filter(k=>n[k]!==old[k])
 check(cloneFrom||keys.length,'没有改动。')
 return draftDb(p,'Actors',id,n,(cloneFrom?'新建':'修改')+'角色 #'+id+' · '+keys.join(' / '))
}
function curve(p,a){
 const klass=assertDb(p,'Classes',a.classId),index=attributes.indexOf(a.param)
 const values=klass.params?.[index]
 check(Array.isArray(values)&&param(a.levelFrom,1,a.levelTo)&&param(a.levelTo,1,Math.min(99,values.length-1)),'曲线或等级范围无效。')
 const ok=n=>param(n,index===1?0:1,index<2?9999:999)
 check(ok(a.from)&&ok(a.to)&&(a.levelFrom!==a.levelTo||a.from===a.to),'属性值越界或同一等级有不同值。')
 const params=klass.params.slice(),copy=values.slice()
 for(let i=a.levelFrom;i<=a.levelTo;i++)copy[i]=Math.round(a.from+(a.to-a.from)*(i-a.levelFrom)/Math.max(1,a.levelTo-a.levelFrom))
 params[index]=copy
 const ids=p.db.Actors?.filter(a=>a?.classId===klass.id).map(a=>a.id)||[]
 return draftDb(p,'Classes',klass.id,{...klass,params},a.param+' Lv.'+a.levelFrom+'–'+a.levelTo+' · '+a.from+' → '+a.to+' · 影响角色 '+ids.join(','))
}
function stats(p,a){
 const person=assertDb(p,'Actors',a.actorId),klass=assertDb(p,'Classes',person.classId)
 const levels=a.levels||[...new Set([person.initialLevel,person.maxLevel])]
 return {person,className:klass.name,nextActorId:p.db.Actors.length,base:levels.map(level=>{
  check(param(level,1,person.maxLevel),'等级越界。')
  return {level,...Object.fromEntries(attributes.map((name,i)=>[name,klass.params[i][level]]))}
 })}
}
export function sceneCommands(p,a){
 const out=[]
 const say=(text,speaker,person,depth=0)=>{
  check(typeof text==='string'&&text.trim()&&text.length<=3000,'需要非空台词。')
  const lines=text.trim().split(/\r?\n/)
  const name=speaker||person?.name
  if(name&&p.version==='MV')lines[0]=name+'：'+lines[0]
  if(person?.faceName)validGraphic(p,'faces',person.faceName,person.faceIndex)
  const cmds=messageCommands(lines,person?.faceName||'',person?.faceIndex||0,0,2,depth)
  if(p.version==='MZ')for(const c of cmds)if(c.code===101)c.parameters.push(name||'')
  out.push(...cmds)
 }
 check(a.beats?.length,'需要剧情步骤。')
 for(const beat of a.beats){
  const {type,id,value}=beat
  switch(type){
   case 'say':say(beat.text,beat.speaker,beat.actorId?assertDb(p,'Actors',beat.actorId):null);break
   case 'choice':{
    const options=beat.options
    check(options?.length>=2&&options.length<=6&&options.every(o=>clean(o.label,90)),'需要 2–6 个选项。')
    out.push(cmd(102,0,options.map(o=>o.label),-1,0,2,0))
    options.forEach((o,i)=>{out.push(cmd(402,0,i,o.label));say(o.reply,null,null,1);out.push(branchEnd(1))})
    out.push(cmd(404,0));break
   }
   case 'switch':check(param(id,1,(p.system.switches?.length||0)-1)&&[0,1].includes(value),'开关编号或值无效。');out.push(cmd(121,0,id,id,1-value));break
   case 'variable':check(param(id,1,(p.system.variables?.length||0)-1)&&param(value,-99999999,99999999),'变量编号或值无效。');out.push(cmd(122,0,id,id,0,0,value));break
   case 'common':check(p.common?.[id],'公共事件不存在。');out.push(cmd(117,0,id));break
   case 'wait':check(param(beat.frames,1,999),'等待需为 1–999 帧。');out.push(cmd(230,0,beat.frames));break
   case 'picture':check(param(id,1,100)&&filenames(p,'img/pictures').includes(beat.name+'.png'),'图片或图片槽无效。');out.push(cmd(231,0,id,beat.name,0,0,beat.x??0,beat.y??0,100,100,255,0));break
   case 'voice':{
    check(clean(beat.name)&&filenames(p,'audio/se').includes(beat.name+'.ogg'),'没有找到配音 OGG。')
    out.push(cmd(250,0,{name:beat.name,volume:90,pitch:100,pan:0}));break
   }
   case 'erase':check(param(id,1,100),'图片槽无效。');out.push(cmd(235,0,id));break
   default:throw Error('未知剧情步骤。')
  }
 }
 return out
}
function fresh(p,file,body,name,summary){
 check(![...p.extra.keys()].some(k=>k.toLowerCase()===file.toLowerCase())&&(!p.root||!fs.existsSync(path.join(p.root,file))),'文件已存在，请另选名称。')
 p.extra.set(file,body)
 return stage(p,{name,file,summary})
}
function plugin(p,name,source,style=false){
 check(/^[A-Za-z][A-Za-z0-9_]{0,55}$/.test(name)&&!/^Tsukuru(HUD|Link)$/i.test(name),'插件名不合法或已保留。')
 check(source.trim()&&source.length<=16000,'请提供完整 JS。')
 new Script(source,{filename:name+'.js'})
 if(!style)check(!p.pluginList.toLowerCase().includes('"'+name.toLowerCase()+'"'),'配置中已有这个插件名。')
 return fresh(p,'js/plugins/'+name+'.js',source,name,'已通过 JS 语法检查 · 需手动启用')
}
function messageUI(p,{fontSize=24,opacity=200,padding=14}){
 check(param(fontSize,12,56)&&param(opacity,0,255)&&param(padding,4,36),'字号 12–56，透明度 0–255，边距 4–36。')
 const code='/*:\n * @target MV MZ\n * @plugindesc Tsukuru message style\n */\n'+
 "(function(){\n'use strict';\nvar p=Window_Message.prototype, reset=p.resetFontSettings;\n"+
 'p.resetFontSettings=function(){reset.apply(this,arguments);this.contents.fontSize='+fontSize+';};\n'+
 'p.standardFontSize=function(){return '+fontSize+';};\n'+
 'p.standardPadding=function(){return '+padding+';};\n'+
 'p.updatePadding=function(){this.padding='+padding+';};\n'+
 'p.standardBackOpacity=function(){return '+opacity+';};\n'+
 'p.updateBackOpacity=function(){this.backOpacity='+opacity+';};\n})();\n'
 return plugin(p,'TsukuruMessage',code)
}
export function studio(p,name,a){
 if(name==='draft_room')return draftRoom(p,a,p.layoutProof)
 if(worldTools.some(t=>t.name===name))return worldAction(p,name,a)
 if(mapTools.some(t=>t.name===name))return mapAction(p,name,a)
 if(gameplayTools.some(t=>t.name===name))return composite(p,name,a)
 switch(name){
  case 'stage_portrait':return stagePortrait(p,a)
  case 'review_scene':return reviewScene(p,a)
  case 'review_story':return reviewStory(p,a)
  case 'revise_dialogue':return reviseDialogue(p,a)
  case 'review_game':return reviewGame(p,a)
  case 'draft_learning':return learn(p,a)
  case 'draft_encounter':return encounter(p,a)
  case 'asset_catalog':return catalog(p,a)
  case 'music_audit':return musicAudit(p,a)
  case 'balance_report':{
   const idx=attributes.indexOf(a.param)
   check(param(a.level,1,99)&&idx>=0,'无效的等级或属性。')
   const values=(p.db.Classes||[]).filter(c=>c?.name&&Number.isFinite(c.params?.[idx]?.[a.level])).map(c=>({id:c.id,name:c.name,value:c.params[idx][a.level]})).sort((x,y)=>x.value-y.value)
   const n=values.length
   check(n,'找不到可比较的职业。')
   const mean=values.reduce((s,r)=>s+r.value,0)/n
   const sd=Math.sqrt(values.reduce((s,r)=>s+(r.value-mean)**2,0)/n)
   const median=(values[Math.floor(n/2)].value+values[Math.floor((n-1)/2)].value)/2
   return {level:a.level,param:a.param,n,mean,median,sd,values,outliers:values.filter(r=>Math.abs(r.value-mean)>2*sd),scope:'按有名称的职业统计基础值，偏离仅供参考。'}
  }
  case 'actor_stats':return stats(p,a)
  case 'draft_actor':return actor(p,a)
  case 'draft_curve':return curve(p,a)
  case 'draft_scene':{
   const who=a.actorId?assertDb(p,'Actors',a.actorId):null
   return p.add({...a,type:'scene',character:a.character??who?.characterName,characterIndex:a.characterIndex??who?.characterIndex})
  }
  case 'draft_character':{
   const {image,character,frame,size,source,frames,sha256}=characterSheet(p,a)
   const item=fresh(p,'img/characters/'+character+'.png',image,character,frame.join(' × ')+' · 3 × 4 · '+size.join(' × ')+' PNG')
   p.sheets=p.sheets.concat(character+'.png')
   return {...item,character,characterIndex:0,frame,size,source,frames,sha256}
  }
  case 'draft_pixel':{
   check(/^[\p{L}\p{M}\p{N}_-]{1,52}$/u.test(a.name),'像素素材名仅支持文字、数字、横线或下划线。')
   const {width,height,image}=encodePixels(a)
   const char=a.kind==='character',stem=(char?'$':'')+a.name
   const item=fresh(p,'img/'+(char?'characters/':'pictures/')+stem+'.png',image,stem,width+' × '+height+' PNG')
   if(char)p.sheets=p.sheets.concat(stem+'.png')
   return item
  }
  case 'draft_plugin':return plugin(p,a.name,a.source)
  case 'draft_ui':return messageUI(p,a)
  case 'draft_document':{
   check(clean(a.title)&&!/[<>:"/\\|?*]/.test(a.title)&&a.content.trim(),'文档标题或内容无效。')
   return fresh(p,'Tsukuru_'+a.title+'.md','# '+a.title+'\n\n'+a.content+'\n',a.title,'制作文档 · '+a.content.length+' 字')
  }
  default:throw Error('未知制作工具。')
 }
}
