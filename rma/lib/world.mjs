import fs from 'node:fs'
import path from 'node:path'
import {randomUUID,createHash} from 'node:crypto'
import {obj,uint,pos,point} from './journey.mjs'
import {cmd,validateCommandList} from '../vendor/reuse.mjs'
const str={type:'string',minLength:1,maxLength:80}
const arr=(items,maxItems=60)=>({type:'array',minItems:1,maxItems,items})
const area=obj({name:str,width:{...pos,maximum:100},height:{...pos,maximum:100},tilesetId:pos,floor:pos,battleback1:str,battleback2:str},['name','width','height','tilesetId','floor'])
const rect=obj({x:uint,y:uint,w:pos,h:pos,layer:{...uint,maximum:5},tile:uint},['x','y','layer','tile'])
const fx=obj({type:{type:'string',enum:['black','lit','wait','bgs','stop_bgs','shake','flash','se','balloon','animation']},name:str,volume:{...pos,maximum:100},frames:{...pos,maximum:600},id:pos,target:{type:'integer',minimum:-1}},['type'])
const tool=(name,description,parameters)=>({name,description,parameters})
export const worldTools=[
 tool('tileset_catalog','列出图块组，或查指定 tilesetId 的图块 ID、英文用途、通行位。query 为英文关键词（竖线分隔），sheet 为 A2 A4 A5 B C D E。多格物件下半通常是上半 ID 加 8，需分别绘制。',obj({tilesetId:pos,query:{type:'string',maxLength:500},sheet:str,offset:uint},[])),
 tool('draft_world','仅可对新建的空白 MV 工程调用一次。由你决定标题、出生、队伍角色 ID、地图数量、名称、尺寸、图块组和底层可走地板 ID。maps 按 1 起编号。之后调用 draft_tiles 自行布置边界墙、可交互物和装饰。titleImage 是 titles1 的文件名，不含扩展名。',obj({title:str,currency:str,titleImage:str,start:point,party:arr(pos,4),maps:arr(area,8)},['title','start','party','maps'])),
 tool('draft_tiles','在地图按顺序绘制若干矩形，返回通行图。起点 x、y 从 0 开始，宽 w 高 h 默认 1。地面、墙用 layer 0，物件用 2 或 3，阴影 4，区域 5。tile 为图块 ID，0 擦除。允许后画覆盖前画。对已有图需先查 map_grid 并传入其 revision。',obj({mapId:pos,rectangles:arr(rect,180),revision:str},['mapId','rectangles'])),
 tool('draft_foe','新增正面战斗敌人及对应单敌敌群。battler 为 enemies 图片名，params 八项为 HP MP 攻 防 魔攻 魔防 敏捷 幸运。动作填已有技能 ID，默认普通攻击。可用返回的 troopId 设计战斗，或传 enemyId 调整本轮新增敌人。',obj({name:str,battler:str,hue:{...uint,maximum:360},params:{...arr(uint,8),minItems:8},skills:arr(pos,8),exp:uint,gold:uint,enemyId:pos},['name','battler','params'])),
 tool('draft_effects','在指定事件页的原行 line（从 1 开始）之前按序插入演出。black 淡出、lit 淡入、bgs 环境声、se 音效，资源名无后缀。wait、shake、flash 用 frames。animation 和 balloon 用 id 以及 target（-1 主角，0 本事件）。',obj({mapId:pos,eventId:pos,page:pos,line:pos,effects:arr(fx,30)})),
 tool('revise_costume','指定事件所有使用同一行走图的页，替换角色图，保留无图的消失页。old 是原行走图名。character 是现有含 $ 前缀的新图，无后缀。',obj({mapId:pos,eventId:pos,old:str,character:str,index:{...uint,maximum:7}})),
 tool('revise_picture','按 mapId、eventId、page、line 指定 231 图片指令，复核 name 后更新绝对坐标与显示百分比。伴随的 232 移动需单独核对。',obj({mapId:pos,eventId:pos,page:pos,line:pos,name:str,x:uint,y:uint,scale:{...pos,maximum:1200}})),
 tool('map_grid','返回当前地图的脚下通行图（# 墙，X 同层阻挡，+ 部分方向阻挡，. 可行），起点及事件坐标。',obj({mapId:pos}))
]
const guard=(ok,msg)=>{if(!ok)throw Error(msg)}
const file=id=>'data/Map'+String(id).padStart(3,'0')+'.json'
const safe=n=>!!n&&!/[\\/:*?"<>|\u0000-\u001f]/.test(n)&&!n.includes('..')
function asset(p,folder,n,ext='.png'){
 guard(safe(n),'请指定不带路径的文件名。')
 const rel=folder+'/'+n+ext
 guard(p.extra.has(rel)||(p.root&&fs.existsSync(path.join(p.root,rel))),'缺少 '+rel)
}
const sheets={A2:[1,2816,48,32],A4:[3,5888,48,48],A5:[4,1536,1,128],B:[5,0,1,256],C:[6,256,1,256],D:[7,512,1,256],E:[8,768,1,256]}
function catalog(p,a){
 if(!a.tilesetId)return {sets:p.tiles.filter(Boolean).map(t=>[t.id,t.name]),summary:'图块组 '+(p.tiles.length-1)}
 const t=p.tiles[a.tilesetId]
 guard(t,'没有这个图块组')
 const q=(a.query||'').toLowerCase().split('|').map(t=>t.trim()).filter(Boolean)
 const rows=[]
 for(const [label,[i,base,stride,count]] of Object.entries(sheets)){
  const stem=t.tilesetNames?.[i]
  if(!p.root||!safe(stem)||a.sheet&&a.sheet!==label)continue
  const full=path.join(p.root,'img','tilesets',stem+'.txt')
  const list=fs.existsSync(full)&&fs.realpathSync(full)===full&&fs.statSync(full).size<1000000?fs.readFileSync(full,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/):[]
  for(let j=0;j<count;j++){
   const name=list[j]?.split('|')[0]
   if(!name||q.length&&!q.some(v=>name.toLowerCase().includes(v)))continue
   const id=base+stride*j,f=t.flags[id]
   rows.push([id,label,name,f&16?'star':f&15,f&128?'counter':''])
  }
 }
 const n=a.offset||0
 return {summary:t.name+' · '+rows.length+' 项',legend:'ID/层集/名称/通行位(0可走 15阻挡 star向下找)/柜台',rows:rows.slice(n,n+80),next:n+80<rows.length?n+80:null}
}
function valid(p,id,tile){
 const t=p.tiles[id]
 return !!t&&Number.isInteger(t.flags[tile])&&Object.values(sheets).some(([i,base,stride,n])=>t.tilesetNames?.[i]&&tile>=base&&tile<base+n*stride)||tile===0
}
function world(p,a){
 guard(p.version==='MV'&&!p.demo&&p.maps.size===1&&p.get(1).note==='<TsukuruBlank>'&&!p.get(1).events.some(Boolean)&&p.get(1).data.every(v=>v===0),'仅允许在 Tsukuru 新建的空白 MV 工程初始化一次。')
 guard(!/[\n\r]/.test(a.title)&&a.title.trim().length&&a.party.every(id=>p.db.Actors?.[id])&&new Set(a.party).size===a.party.length,'标题或初始队伍无效。')
 const maps=new Map(),infos=[null],base=new Map(),edits=[]
 const {mapId,x,y}=a.start
 if(a.titleImage)asset(p,'img/titles1',a.titleImage)
 for(const [i,r] of a.maps.entries()){
  const id=i+1,{width,height,tilesetId,floor}=r
  guard(width>=5&&height>=5&&valid(p,tilesetId,floor)&&!(p.tiles[tilesetId].flags[floor]&31),'地图 #'+id+' 需要至少 5×5 和可走的地板 ID。')
  if(r.battleback1||r.battleback2){asset(p,'img/battlebacks1',r.battleback1);asset(p,'img/battlebacks2',r.battleback2)}
  const data=Array(width*height*6).fill(0).fill(floor,0,width*height)
  const m={...p.get(1),width,height,data,tilesetId,displayName:r.name,note:'',events:[null],encounterList:[],specifyBattleback:!!r.battleback1,battleback1Name:r.battleback1||'',battleback2Name:r.battleback2||''}
  maps.set(id,m)
  base.set(id,structuredClone(m))
  infos.push({id,order:id,name:r.name,expanded:true,parentId:0,scrollX:0,scrollY:0})
  edits.push({file:file(id),mapId:id,name:r.name,world:true,summary:width+' × '+height+' · '+p.tiles[tilesetId].name+' · '+floor})
 }
 guard(maps.has(mapId)&&x<maps.get(mapId).width&&y<maps.get(mapId).height,'出生点越界。')
 const system={...p.system,gameTitle:a.title,title1Name:a.titleImage||'',currencyUnit:a.currency||p.system.currencyUnit,partyMembers:a.party.slice(),startMapId:mapId,startX:x,startY:y}
 Object.assign(p,{base,maps,system,infos,focus:mapId,title:a.title,newWorld:true,painted:new Map(),route:null,rev:randomUUID()})
 for(const [file,body] of [['data/System.json',system],['data/MapInfos.json',infos]]){
  p.extra.set(file,JSON.stringify(body))
  p.edits.push({file,world:true,name:a.title,summary:file+' · '+a.title})
 }
 p.edits.push(...edits)
 return {summary:a.title+' · '+maps.size+' 张新地图',maps:edits,start:a.start,party:a.party}
}
const stamp=m=>createHash('sha256').update(JSON.stringify([m.tilesetId,m.width,m.height,m.data])).digest('hex')
function paint(p,a){
 const id=a.mapId,m=p.get(id)
 guard(p.newWorld||a.revision===stamp(m),'需先调用 map_grid，用本版 revision 明确要修改的地图版本。')
 const data=m.data.slice(),indices=new Map(p.painted?.get(id))
 if(!p.painted?.has(id))for(const r of p.edits)if(Number.isInteger(r.cell)&&r.file===file(id))indices.set(r.cell,r.after)
 let cells=0
 for(const [k,r] of a.rectangles.entries()){
  const {x,y,w=1,h=1,tile,layer}=r
  guard(x+w<=m.width&&y+h<=m.height,'第 '+(k+1)+' 个矩形越界。')
  guard(layer===5?tile<=255:layer===4?tile<=15:valid(p,m.tilesetId,tile),'第 '+(k+1)+' 个矩形无效图块 '+tile)
  for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){
   const idx=(layer*m.height+j)*m.width+i
   if(data[idx]!==tile){indices.set(idx,tile);data[idx]=tile;cells++}
  }
 }
 p.maps.set(id,{...m,data})
 p.painted=new Map(p.painted).set(id,indices)
 p.edits.push({file:file(id),mapId:id,name:p.label(id),world:true,summary:a.rectangles.length+' 个绘制区域 · '+cells+' 次图块变化'})
 p.focus=id;p.route=null;p.rev=randomUUID()
 return {revision:stamp(p.get(id)),...p.view(id),summary:p.edits.at(-1).summary}
}
function foe(p,a){
 const {Enemies,Troops,Skills}=p.db
 const id=a.enemyId||Enemies.length,prior=p.edits.find(e=>e.table==='Enemies'&&e.recordId===id&&e.troopId)
 guard(p.version==='MV'&&!p.system.optSideView&&Enemies[1]&&Troops[1]&&(!a.enemyId||prior),'需要已有 MV 正面战斗模板，修订仅限本轮新增敌人。')
 asset(p,'img/enemies',a.battler)
 const troopId=prior?.troopId||Troops.length
 guard(a.params[0]>0&&a.params.every(n=>n<1000000)&&id<=9999&&troopId<=9999,'参数或数据库编号越界。')
 const actions=(a.skills||[1]).map(skillId=>{
  guard(Skills[skillId],'技能不存在 #'+skillId)
  return {skillId,rating:5,conditionType:0,conditionParam1:0,conditionParam2:0}
 })
 const enemy={...structuredClone(Enemies[1]),id,name:a.name,params:a.params.slice(),battlerName:a.battler,battlerHue:a.hue||0,exp:a.exp||0,gold:a.gold||0,note:'',dropItems:[],actions}
 const troop={id:troopId,name:a.name,members:[{enemyId:id,x:408,y:436,hidden:false}],pages:[]}
 const db={...p.db,Enemies:Enemies.slice(),Troops:Troops.slice()}
 db.Enemies[id]=enemy;db.Troops[troopId]=troop
 p.db=db;p.rev=randomUUID()
 for(const [table,recordId] of [['Enemies',id],['Troops',troopId]])p.edits.push({file:'data/'+table+'.json',table,recordId,troopId,name:a.name,summary:a.name+' · '+table+' #'+recordId})
 return {summary:a.name+' · 敌群 #'+troopId,troopId,enemyId:id,params:enemy.params}
}
function effects(p,a){
 const m=p.get(a.mapId),e=structuredClone(m.events[a.eventId]),page=e?.pages[a.page-1],c=page?.list[a.line-1]
 guard(c&&![401,405,408,655].includes(c.code),'请指定新指令之前的完整指令行。')
 const list=a.effects.map(t=>{
  const op=(code,...v)=>cmd(code,c.indent,...v)
  switch(t.type){
   case 'black':return op(221)
   case 'lit':return op(222)
   case 'wait':return op(230,t.frames||30)
   case 'shake':return op(225,4,5,t.frames||24,true)
   case 'flash':return op(224,[245,245,255,140],t.frames||20,true)
   case 'stop_bgs':return op(246,1)
   case 'bgs':case 'se':asset(p,'audio/'+t.type,t.name,'.ogg');return op(t.type==='bgs'?245:250,{name:t.name,volume:t.volume||65,pitch:100,pan:0})
   case 'balloon':case 'animation':
    guard(t.id&&(t.type==='animation'?p.db.Animations[t.id]:t.id<=15)&&(!t.target||t.target===-1||m.events[t.target]),'动画或目标缺失。')
    return op(t.type==='animation'?212:213,t.target??-1,t.id,true)
  }
 })
 page.list.splice(a.line-1,0,...list)
 guard(!validateCommandList(page.list).length,'指令未闭合。')
 const events=m.events.slice();events[e.id]=e;p.maps.set(a.mapId,{...m,events});p.rev=randomUUID()
 const edit={file:file(a.mapId),eventId:e.id,name:e.name,modified:true,x:e.x,y:e.y,summary:'P'+a.page+' L'+a.line+' · '+a.effects.map(t=>t.type).join(' → ')}
 p.edits.push(edit);return edit
}
export function worldAction(p,name,a){
 switch(name){
  case 'revise_costume':{
   const m=p.get(a.mapId),e=structuredClone(m.events[a.eventId])
   guard(e&&p.sheets.includes(a.character+'.png'),'事件或角色图不存在。')
   guard(!/^[!$]*\$/.test(a.character)||a.index===0,'单角色图索引为 0。')
   const pages=e.pages.filter(t=>t.image?.characterName===a.old&&!t.image.tileId)
   guard(pages.length,'没有匹配原行走图的页。')
   for(const t of pages)Object.assign(t.image,{characterName:a.character,characterIndex:a.index})
   const events=m.events.slice();events[e.id]=e
   p.maps.set(a.mapId,{...m,events});p.rev=randomUUID()
   const row={file:file(a.mapId),eventId:e.id,name:e.name,modified:true,x:e.x,y:e.y,summary:a.old+' → '+a.character+' · '+pages.length+' 页'}
   p.edits.push(row);return row
  }
  case 'revise_picture':{
   const m=p.get(a.mapId),e=structuredClone(m.events[a.eventId]),c=e?.pages[a.page-1]?.list[a.line-1]
   guard(c?.code===231&&c.parameters[1]===a.name&&c.parameters[3]===0,'请指定原 231 行的图名与固定位置图片。')
   c.parameters.splice(4,4,a.x,a.y,a.scale,a.scale)
   const events=m.events.slice();events[e.id]=e
   p.maps.set(a.mapId,{...m,events});p.rev=randomUUID()
   const row={file:file(a.mapId),eventId:e.id,name:e.name,modified:true,x:e.x,y:e.y,summary:a.name+' · ('+a.x+','+a.y+') '+a.scale+'%'}
   p.edits.push(row);return row
  }
  case 'draft_world':return world(p,a)
  case 'draft_tiles':return paint(p,a)
  case 'tileset_catalog':return catalog(p,a)
  case 'draft_foe':return foe(p,a)
  case 'draft_effects':return effects(p,a)
  case 'map_grid':return {revision:stamp(p.get(a.mapId)),...p.view(a.mapId),start:p.overview().start}
 }
}
