import {reviewScene} from './presentation.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {reviewStory} from './dialogue.mjs'
import {check,inside,passage,moves} from './project.mjs'

function flags(obj){return Object.entries(obj||{}).filter(([k,v])=>k.endsWith('Valid')&&v).map(([k])=>k.slice(0,-5))}
function autoExit(page,higher){
 const enabled=flags(page.conditions)
 if(higher.some(a=>!flags(a.conditions).length))return 'shadowed'
 const possible=new Set()
 for(const h of higher)for(const key of flags(h.conditions)){
  const id=h.conditions[key+'Id']
  possible.add(key==='selfSwitch'?'selfSwitch:'+h.conditions.selfSwitchCh:key.replace(/[12]$/,'')+':'+id)
 }
 for(const key of enabled){
  possible.add(key==='selfSwitch'?'selfSwitch:'+page.conditions.selfSwitchCh:key.replace(/[12]$/,'')+':'+page.conditions[key+'Id'])
 }
 const canChange=(kind,x)=>[...possible].some(k=>k.startsWith(kind+':')&&+k.split(':')[1]>=x[0]&&+k.split(':')[1]<=x[1])
 for(const c of page.list||[]){
  const x=c.parameters||[]
  if(c.code===121&&canChange('switch',x)||c.code===122&&canChange('variable',x)||c.code===123&&possible.has('selfSwitch:'+x[0]))return 'state'
  if([201,214,353,354].includes(c.code))return 'scene'
  if([117,129,126,355,356,357].includes(c.code))return 'dynamic'
 }
 return 'repeat'
}
export function regions(m){
 const n=m.width*m.height,out=new Map()
 for(let i=5*n;i<6*n;i++)out.set(m.data[i],(out.get(m.data[i])||0)+1)
 return out
}
export function odds(m,region){
 const weights=new Map()
 let sum=0
 for(const r of m.encounterList||[]){
  if(r.regionSet?.length&&!r.regionSet.includes(region)||!Number.isInteger(r.weight)||r.weight<=0)continue
  weights.set(r.troopId,(weights.get(r.troopId)||0)+r.weight)
  sum+=r.weight
 }
 return [...weights].map(([troopId,weight])=>({troopId,weight,total:sum,percent:Math.round(10000*weight/sum)/100}))
}
export function ratedActions(enemy){
 const options=(enemy.actions||[]).filter(a=>a.conditionType===0)
 const zero=Math.max(...options.map(a=>a.rating))-3
 const pool=options.filter(a=>a.rating>zero)
 const sum=pool.reduce((n,a)=>n+a.rating-zero,0)
 return pool.map(a=>({skillId:a.skillId,weight:a.rating-zero,total:sum}))
}
function partyReview(p,actorId,level,report){
 const actors=p.db.Actors||[],ids=actorId?[actorId]:p.system.partyMembers?.length?p.system.partyMembers:actors.filter(a=>a?.name).map(a=>a.id)
 const summary=[]
 for(const id of ids){
  const actor=actors[id],key='Actors #'+id,cls=p.db.Classes?.[actor?.classId]
  if(!actor||!cls){report('error',key,'人物或职业不存在');continue}
  const at=level??actor.initialLevel
  if(at>actor.maxLevel)report('warn',key,'查询等级超过角色上限')
  const traits=[...(actor.traits||[]),...(cls.traits||[])]
  const has=(code,id)=>traits.some(t=>t.code===code&&t.dataId===id)
  const skills=[]
  for(const {level:lv,skillId} of cls.learnings||[]){
   const skill=p.db.Skills?.[skillId],loc='Classes #'+cls.id+' → Skills #'+skillId
   if(!skill){report('error',loc,'技能不存在');continue}
   if(lv>actor.maxLevel)report('warn',loc,key+' 无法自然升到习得等级')
   if(skill.stypeId&&!has(41,skill.stypeId))report('warn',loc,key+' 缺少基础技能类型许可，核对装备或其他来源')
   if(has(42,skill.stypeId)||has(44,skillId))report('warn',loc,'技能或技能类型被基础特性封印')
   const mp=cls.params?.[1]?.[at]
   if(lv<=at&&skill.mpCost>mp)report('warn',loc,'MP 消耗超过当前等级的基础上限')
   skills.push({skillId,name:skill.name,learnAt:lv,byLevel:lv<=at,mp:skill.mpCost,tp:skill.tpCost,occasion:skill.occasion,
    weapon:[skill.requiredWtypeId1,skill.requiredWtypeId2].filter(Boolean)})
  }
  if(summary.length<12)summary.push({actorId:id,classId:cls.id,at,skills:skills.slice(0,32),count:skills.length})
 }
 return summary
}
function battleReview(p,maps,report){
 const groups=new Set(),areas=[],troops=[]
 for(const [mapId,m] of maps){
  const set=regions(m),loc='Map #'+mapId
  if(m.encounterList?.length&&!(m.encounterStep>=1&&m.encounterStep<=999))report('error',loc,'遇敌步数应为 1–999')
  for(const row of m.encounterList||[]){
   groups.add(row.troopId)
   if(!Number.isInteger(row.weight)||row.weight<0||row.weight>100)report('error',loc,'无效遭遇权重')
   for(const id of row.regionSet||[])if(!set.has(id))report('warn',loc,'没有标记区域 #'+id)
  }
  for(const e of m.events)for(const page of e?.pages||[])for(const cmd of page.list){
   if(cmd.code===301&&cmd.parameters[0]===0)groups.add(cmd.parameters[1])
  }
  if(m.encounterList?.length)for(const [region,cells] of set){
   if(areas.length<64)areas.push({mapId,region,cells,steps:m.encounterStep,chances:odds(m,region)})
  }
 }
 for(const id of groups){
  const troop=p.db.Troops?.[id],key='Troops #'+id
  if(!troop){report('error',key,'敌群不存在');continue}
  if(!troop.members?.some(e=>!e.hidden))report('warn',key,'没有初始可见敌人，核对战斗事件')
  for(const [i,page] of (troop.pages||[]).entries()){
   if(page.span===2&&flags(page.conditions).length&&page.list.every(c=>![121,122,117,355,356,357,340].includes(c.code)))report('warn',key+' P'+(i+1),'瞬间执行可能在条件保持时循环')
  }
  const members=[]
  for(const member of troop.members||[]){
   const enemy=p.db.Enemies?.[member.enemyId],spot=key+' → Enemies #'+member.enemyId
   if(!enemy){report('error',spot,'敌人不存在');continue}
   if(!enemy.actions?.length)report('warn',spot,'没有配置行动')
   for(const a of enemy.actions||[]){
    const skill=p.db.Skills?.[a.skillId]
    if(!skill)report('error',spot,'缺少技能 #'+a.skillId)
    else if(skill.mpCost>enemy.params?.[1])report('warn',spot,'基础 MP 不足以使用技能 #'+a.skillId)
   }
   for(const row of enemy.dropItems||[])if(row.kind&&!p.db[['','Items','Weapons','Armors'][row.kind]]?.[row.dataId])report('error',spot,'掉落物缺失 #'+row.dataId)
   members.push({id:enemy.id,hidden:!!member.hidden,hp:enemy.params?.[0],exp:enemy.exp,gold:enemy.gold,unconditional: ratedActions(enemy)})
  }
  if(troops.length<32)troops.push({id,members})
 }
 return {areas,troops,total:groups.size}
}
function eventReview(p,maps,report){
 let pages=0,auto=0,parallel=0
 for(const [id,m] of maps)for(const event of m.events)if(event){
  for(const [i,page] of event.pages.entries()){
   pages++
   const site='Map #'+id+' E'+event.id+' P'+(i+1)
   const kind=autoExit(page,event.pages.slice(i+1))
   if(kind==='shadowed'){report('warn',site,'被更高编号的无条件页覆盖');continue}
   if(page.trigger===3){
    auto++
    if(kind==='repeat')report('warn',site,'自动执行没有可见的关闭条件或场景出口')
    if(kind==='dynamic')report('info',site,'自动执行的退出路径需检查脚本或调用目标')
   }
   if(page.trigger===4){
    parallel++
    if(!page.list.some(c=>[101,102,117,201,205,230,301,355,356,357].includes(c.code)))report('info',site,'检查并行事件的每帧处理成本')
   }
  }
 }
 for(const e of p.common||[])if(e?.trigger){
  const off=e.list.some(c=>c.code===121&&c.parameters[2]===1&&c.parameters[0]<=e.switchId&&c.parameters[1]>=e.switchId)
  if(!off)report(e.trigger===1?'warn':'info','CommonEvents #'+e.id,'未直接关闭触发开关 #'+e.switchId+'，检查是否由外部终止')
 }
 return {pages,auto,parallel}
}
function assetReview(p,report){
 if(!p.root)return {available:false}
 const folders=new Map(),verified=new Set()
 function checkImage(kind,name,site,level='error'){
  if(!name||typeof name!=='string')return
  const rel='img/'+kind+'/'+name+'.png'
  if(verified.has(rel))return
  verified.add(rel)
  if(p.extra.has(rel))return
  if(!folders.has(kind)){
   const dir=path.join(p.root,'img',kind)
   let files=[]
   try{
    if(fs.realpathSync(dir)===dir)files=fs.readdirSync(dir,{withFileTypes:true}).filter(e=>e.isFile()).map(e=>e.name)
   }catch{}
   folders.set(kind,new Set(files))
  }
  if(!folders.get(kind).has(name+'.png'))report(level,site,'未找到同名 PNG 或大小写不一致 '+rel)
 }
 if(p.version==='MV'&&fs.existsSync(path.join(p.root,'js/rpg_sprites.js'))){
  for(const file of ['Loading','Window','IconSet','Shadow1','Damage','ButtonSet'])checkImage('system',file,'MV 启动和场景')
 }
 for(const i of [1,2])checkImage('titles'+i,p.system['title'+i+'Name'],'System')
 for(const a of p.db.Actors||[])if(a?.name){
  checkImage('characters',a.characterName,'Actors #'+a.id)
  checkImage('faces',a.faceName,'Actors #'+a.id)
  if(p.system.optSideView)checkImage('sv_actors',a.battlerName,'Actors #'+a.id)
 }
 for(const [id,m] of p.maps){
  const site='Map #'+id
  checkImage('parallaxes',m.parallaxName,site)
  for(const f of p.tiles?.[m.tilesetId]?.tilesetNames||[])checkImage('tilesets',f,site)
  if(m.specifyBattleback)for(const i of [1,2])checkImage('battlebacks'+i,m['battleback'+i+'Name'],site)
  for(const e of m.events)for(const page of e?.pages||[])for(const c of page.list){
   if(c.code===231)checkImage('pictures',c.parameters[1],site+' E'+e.id)
   if(c.code===101)checkImage('faces',c.parameters[0],site+' E'+e.id)
  }
 }
 for(const e of p.db.Enemies||[])if(e?.name)checkImage(p.system.optSideView?'sv_enemies':'enemies',e.battlerName,'Enemies #'+e.id)
 return {available:true,files:verified.size,scope:'未加密工程的静态图片依赖。自定义加载器需运行验证。'}
}
export function reviewGame(p,{scope='release',mapId,actorId,level}={}){
 const maps=mapId?[[mapId,p.get(mapId)]]:[...p.maps]
 const counts={error:0,warn:0,info:0},lists={error:[],warn:[],info:[]}
 const report=(severity,site,issue)=>{
  counts[severity]++
  if(lists[severity].length<60)lists[severity].push({severity,site,issue})
 }
 const result={version:p.version,scope,maps:maps.length}
 const want=name=>scope==='release'||scope===name
 if(want('opening')){
  const {startMapId:id,startX:x,startY:y}=p.system,m=p.maps.get(id)
  result.spawn={mapId:id,x,y}
  if(!m||!inside(m,x,y))report('error','System','起始地图或位置无效')
  else{
   if(!moves.some(([, ,d])=>passage(m,p.flags(m),x,y,d)))report('warn','System','检查起点图块通行及开场传送')
   for(const e of m.events)if(e?.x===x&&e.y===y)report('info','System','起点与事件 #'+e.id+' 重合')
  }
 }
 if(want('events')||scope==='opening')result.events=eventReview(p,maps,report)
 if(want('party'))result.party=partyReview(p,actorId,level,report)
 if(want('battle'))result.battle=battleReview(p,maps,report)
 if(scope==='release'){
  result.images=assetReview(p,report)
  result.presentation={errors:0,pagesChecked:0}
  for(const [id,m] of maps)if(m.events.some(e=>e?.pages?.length)){
   const r=reviewScene(p,{mapId:id})
   result.presentation.errors+=r.errors
   result.presentation.pagesChecked+=m.events.reduce((n,e)=>n+(e?.pages?.length||0),0)
   for(const i of r.issues)report(i.level==='manual'?'info':i.level,'#'+id+' '+i.site,i.problem)
   counts.error+=Math.max(0,r.errors-r.issues.filter(i=>i.level==='error').length)
  }
  const story=reviewStory(p,{mapId})
  result.dialogue={boxes:story.boxes,errors:story.errors}
  for(const row of story.issues)report('error','Map #'+row.mapId+' E'+row.eventId+' P'+row.page+' L'+row.line,row.reason)
  counts.error+=Math.max(0,story.errors-story.issues.length)
  for(const row of story.warnings)report('warn','Map #'+row.mapId+' E'+row.eventId+' P'+row.page+' L'+row.line,row.reason)
  const plugins=p.pluginsReport()
  for(const s of plugins.issues||[])report('error','plugins.js',s)
  if(plugins.note)report(plugins.standard===false||p.pluginList?'warn':'info','plugins.js',plugins.note)
  if(p.version==='MV')for(const [i,n] of (plugins.enabled||[]).entries()){
   if(/^YEP_X_ActSeqPack[123]$/.test(n)&&!plugins.enabled.slice(0,i).includes('YEP_BattleEngineCore'))report('warn',n,'核对 YEP_BattleEngineCore 是否已在前面启用')
  }
  const audit=p.scan(20)
  for(const s of audit.issues)report('error','audit',s)
  counts.error+=Math.max(0,audit.errors-audit.issues.length)
  result.audit={errors:audit.errors,warnings:audit.warnings}
 }
 const issues=[...lists.error,...lists.warn,...lists.info].slice(0,60)
 return {...result,summary:counts.error+' 个错误 · '+counts.warn+' 个提醒 · '+counts.info+' 项待核',counts,issues,
  omitted:counts.error+counts.warn+counts.info-issues.length,
  limit:'静态检查。技能按职业和人物基础特性估算，敌人行动权重只比较无条件候选。插件、装备、存档与实战另测。'}
}
