import {proveQuest} from './quest-run.mjs'
import {impact} from './impact.mjs'
// Composite editing operations use a private map overlay. Publish the overlay
// only after both ends of a link or both participating NPCs have succeeded.
import {check} from './project.mjs'
import {references} from './references.mjs'
import {cmd,branchEnd,validateCommandList} from '../vendor/reuse.mjs'
const n={type:'integer',minimum:0},pos={type:'integer',minimum:1}
const text={type:'string',minLength:1,maxLength:800},name={...text,maxLength:64}
const object=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false})
const point={mapId:pos,x:n,y:n}
const endpoint=object({...point,landX:n,landY:n,name})
const person=object({...point,name,character:name,characterIndex:{...n,maximum:7}},['mapId','x','y','name'])
export const gameplayTools=[
 {name:'draft_battle_quest',description:'创建一条战斗委托。intro 为自动执行的一次性开场（放在空格）。giver 为接任务和回报的 NPC，target 为按确定键触发的敌人，已有敌群 troopId。未接时显示 before。胜利后敌人消失，回 NPC 结算一次金币。允许逃跑和战败恢复后重试。所有对白按换行分行。三个事件须在空格，variableId 用未引用的专用变量。',parameters:object({
  variableId:pos,troopId:pos,intro:object({...point,text}),giver:person,target:person,
  offer:text,reminder:text,before:text,challenge:text,win:text,escape:text,lose:text,complete:text,after:text,gold:{...n,maximum:999999}})},
 {name:'draft_link',description:'同时创建两端踩踏传送。a 和 b 各自有本地图触发坐标 x/y、从对面返回本地图时的相邻安全落点 landX/landY。核验双向通行，不覆盖事件。',parameters:object({a:endpoint,b:endpoint})},
 {name:'draft_quest',description:'两个 NPC 的支线。委托人 giver 接取，目标 target 互动，返回 giver 领取一次金币。variableId 为专用且未被引用的现有变量。offer 提示，reminder 催办，contact 接触目标，complete 交付，after 完成后。',parameters:object({variableId:pos,giver:person,target:person,offer:text,reminder:text,contact:text,complete:text,after:text,gold:{...n,maximum:999999}})},
 {name:'simulate_events',description:'仅按事件编号测试指令逻辑，忽略空间和触发，不可作为通关证据。请用 trace_quest 验证玩家互动。按顺序测试条件页、台词、变量、开关、金币和直接传送。战斗步骤可显式指定 outcome 为 win/escape/lose，仅推演分支，不计算战利品。选择最高有效页，遇到未支持的指令即停止。静态推演，不修改工程，不替代试玩。',parameters:object({steps:{type:'array',items:object({mapId:pos,eventId:pos,outcome:{type:'string',enum:['win','escape','lose']}},['mapId','eventId']),minItems:1,maxItems:30},
  variables:{type:'array',maxItems:50,items:object({id:pos,value:{type:'integer'}})},switches:{type:'array',maxItems:50,items:pos}},['steps'])}
]

export function composite(p,name,args){
 if(name==='simulate_events')return simulate(p,args)
 const overlay=Object.assign(Object.create(Object.getPrototypeOf(p)),p,{maps:new Map(p.maps),edits:[...p.edits]})
 delete overlay.run
 const details=name==='draft_link'?link(overlay,args):name==='draft_battle_quest'?battleQuest(overlay,args):quest(overlay,args)
 const edits=overlay.edits.slice(p.edits.length)
 if(details.giver){
  const spec={giver:details.giver,target:details.target,gold:args.gold,variableId:args.variableId,battle:name==='draft_battle_quest'}
  edits.find(row=>row.eventId===details.giver.eventId&&row.file.endsWith('Map'+String(details.giver.mapId).padStart(3,'0')+'.json')).quest=spec
  details.playability=proveQuest(overlay,spec)
  details.summary+=' · '+details.playability.summary
 }
 Object.assign(p,{maps:overlay.maps,edits:overlay.edits,focus:overlay.focus,rev:overlay.rev,route:null})
 return {...details,edits}
}
function link(p,{a,b}){
 for(const end of [a,b]){
  check(Math.abs(end.x-end.landX)+Math.abs(end.y-end.landY)===1,'返回落点须与本端入口相邻。')
  const result=p.run('pathfind',{mapId:end.mapId,x:end.landX,y:end.landY,toX:end.x,toY:end.y})
  check(result.points.length===2,'入口和落点之间不能直接通行。')
 }
 for(const [src,dst] of [[a,b],[b,a]])p.add({...src,type:'transfer',toMap:dst.mapId,toX:dst.landX,toY:dst.landY})
 return {summary:'双向传送 #'+a.mapId+' ↔ #'+b.mapId+' · 两端静态通行通过'}
}
function freeVariable(p,a){
 const v=a.variableId
 check(v>0&&v<p.system.variables?.length,'需使用数据库内现有的专用变量。')
 const refs=references(p,{kind:'variable',id:v})
 const hits=impact(p,{kind:'variable',id:v,direction:'in',depth:1})
 const count=Math.max(refs.count,hits.count)
 check(count===0,'变量 #'+v+' 已有 '+count+' 处引用。')
 return refs
}
function battleQuest(p,a){
 const refs=freeVariable(p,a),v=a.variableId,t=p.db.Troops?.[a.troopId]
 check(t?.members?.some(m=>!m.hidden)&&t.members.every(m=>p.db.Enemies?.[m.enemyId]),'请指定至少有一名可见成员的有效敌群。')
 const write=(value,indent=0)=>cmd(122,indent,v,v,0,0,value)
 const lines=(text,speaker,indent=0)=>p.dialogue(text,speaker).map(c=>({...c,indent}))
 function place(where,title){
  const entry=p.add({...where,name:title,type:'npc',text:'…'})
  const event=p.get(where.mapId).events[entry.eventId]
  const seed=event.pages[0]
  event.pages=[]
  function push(commands,minimum,props={}){
   const page=structuredClone(seed)
   if(minimum)Object.assign(page.conditions,{variableValid:true,variableId:v,variableValue:minimum})
   Object.assign(page,props)
   page.list=[...commands,branchEnd(0)]
   check(validateCommandList(page.list).length===0,'事件块未闭合。')
   event.pages.push(page)
   return page
  }
  entry.summary='战斗任务 · V['+v+'] · '+title
  return {ref:{mapId:where.mapId,eventId:entry.eventId},push}
 }
 const intro=place(a.intro,'序幕'),giver=place(a.giver,a.giver.name),target=place(a.target,a.target.name)
 const floor={priorityType:0,through:true}
 intro.push([...lines(a.intro.text,''),cmd(123,0,'A',0)],0,{...floor,trigger:3})
 const closed=intro.push([],0,floor)
 Object.assign(closed.conditions,{selfSwitchValid:true,selfSwitchCh:'A'})
 const speech=text=>lines(text,a.giver.name)
 giver.push([...speech(a.offer),write(1)])
 giver.push(speech(a.reminder),1)
 giver.push([write(3),...(a.gold?[cmd(125,0,0,0,a.gold)]:[]),...speech(a.complete)],2)
 giver.push(speech(a.after),3)
 target.push(lines(a.before,a.target.name))
 target.push([...lines(a.challenge,a.target.name),cmd(301,0,0,a.troopId,true,true),
  cmd(601,0),write(2,1),...lines(a.win,'',1),branchEnd(1),
  cmd(602,0),...lines(a.escape,'',1),branchEnd(1),
  cmd(603,0),cmd(314,1,0,0),...lines(a.lose,'',1),branchEnd(1),cmd(604,0)],1)
 target.push([],2,{...floor,image:{...closed.image,characterName:'',characterIndex:0}})
 const g=giver.ref,e=target.ref
 const proof=simulate(p,{steps:[e,g,{...e,outcome:'lose'},g,{...e,outcome:'escape'},g,{...e,outcome:'win'},e,g,g]})
 const pages=proof.steps.map(s=>s.page)
 check(proof.complete&&proof.goldDelta===a.gold&&proof.variables[v]===3&&pages.join(',')==='1,1,2,2,2,2,2,3,3,4','战斗分支推演未通过。')
 return {summary:'战斗任务 · 敌群 #'+a.troopId+' · 战败与撤退可重试 · 一次结算 '+a.gold,
  intro:intro.ref,giver:g,target:e,simulation:{pages,goldDelta:proof.goldDelta,scope:'指定战斗结果的分支推演，不计敌群自身战利品'},dynamic:refs.dynamic}
}
function quest(p,a){
 const v=a.variableId,refs=freeVariable(p,a)
 const assign=value=>cmd(122,0,v,v,0,0,value)
 function create(actor,stages){
  const edit=p.add({...actor,type:'npc',text:stages[0][1]})
  const event=p.get(actor.mapId).events[edit.eventId]
  const base=event.pages[0]
  event.pages=stages.map(([minimum,speech,changes])=>{
   const page=structuredClone(base)
   if(minimum)Object.assign(page.conditions,{variableValid:true,variableId:v,variableValue:minimum})
   const list=p.dialogue(speech,actor.name)
   page.list=[...list,...(changes||[]),branchEnd(0)]
   check(!validateCommandList(page.list).length,'任务事件指令结构异常。')
   return page
  })
  edit.summary='支线 · V['+v+'] · '+event.pages.length+' 页 · '+actor.name
  return {mapId:actor.mapId,eventId:event.id}
 }
 const giver=create(a.giver,[[0,a.offer,[assign(1)]],[1,a.reminder],[2,a.complete,[assign(3),...(a.gold?[cmd(125,0,0,0,a.gold)]:[])]],[3,a.after]])
 const target=create(a.target,[[1,a.contact,[assign(2)]],[2,a.after]])
 const run=simulate(p,{steps:[target,giver,giver,target,target,giver,giver]})
 const progress=run.steps.map(step=>step.page)
 check(run.complete&&progress.join(',')==='0,1,2,1,2,3,4'&&run.variables[v]===3&&run.goldDelta===a.gold,'支线测试未通过。')
 return {summary:'支线 · V['+v+'] 0 → 1 → 2 → 3 · '+a.gold+' 金币一次',giver,target,
  simulation:{pages:progress,goldDelta:run.goldDelta},dynamic:refs.dynamic}
}
function simulate(p,{steps,variables=[],switches=[]}){
 const vars=Object.fromEntries(variables.map(({id,value})=>[id,value]))
 const flags=new Set(switches),locals=new Set(),trace=[]
 let gold=0
 const state=(stop='')=>({steps:trace,variables:vars,switches:[...flags],goldDelta:gold,complete:!stop,stop,
  scope:'commands-only',summary:'仅指令，未验证触发 '+trace.length+'/'+steps.length+(stop?' · '+stop:' · 金币变化 '+gold)})
 for(const {mapId,eventId,outcome} of steps){
  const e=p.get(mapId).events[eventId]
  check(e&&e.id===eventId,'不存在目标事件。')
  const key=k=>mapId+'/'+eventId+'/'+k
  const row={mapId,eventId,page:0,lines:[]}
  trace.push(row)
  for(let i=e.pages.length-1;i>=0;i--){
   const c=e.pages[i].conditions||{}
   if(c.switch1Valid&&!flags.has(c.switch1Id)||c.switch2Valid&&!flags.has(c.switch2Id))continue
   if(c.variableValid&&(vars[c.variableId]??0)<c.variableValue)continue
   if(c.selfSwitchValid&&!locals.has(key(c.selfSwitchCh)))continue
   if(c.actorValid||c.itemValid)return state('需队伍或持有物状态')
   row.page=i+1
   break
  }
  if(!row.page)continue
  const page=e.pages[row.page-1]
  if(page.trigger>=3)return state('自动或并行页需实测')
  let branch=0,chosen=0
  for(const [line,c] of page.list.entries()){
   const x=c.parameters
   if(c.code===301){
    if(!outcome||row.battle||c.indent||x[0]!==0||outcome==='escape'&&!x[2]||outcome==='lose'&&!x[3])return state('需要显式战斗结果与可用分支')
    chosen={win:601,escape:602,lose:603}[outcome]
    row.battle={troopId:x[1],outcome,assumed:true}
    continue
   }
   if(chosen&&[601,602,603].includes(c.code)&&c.indent===0){branch=c.code;continue}
   if(chosen&&c.code===604&&c.indent===0){chosen=branch=0;continue}
   if(chosen&&(branch!==chosen||c.code===0&&c.indent===1))continue
   if(c.code===314&&branch===603){row.recover=true;continue}
   if(c.code===0)break
   if([101,108,408,212,213,221,222,223,224,225,230,231,232,235,245,246,250].includes(c.code))continue
   if(c.code===401)row.lines.push(x[0])
   else if(c.code===121||c.code===122){
    if(!Number.isSafeInteger(x[0])||!Number.isSafeInteger(x[1])||x[0]<1||x[1]<x[0]||x[1]-x[0]>500)return state('编号范围异常')
    if(c.code===122&&(x[2]!==0||x[3]!==0))return state('仅支持变量常量赋值')
    for(let i=x[0];i<=x[1];i++)if(c.code===121)x[2]===0?flags.add(i):flags.delete(i)
    else vars[i]=x[4]
   }else if(c.code===123)x[1]===0?locals.add(key(x[0])):locals.delete(key(x[0]))
   else if(c.code===125&&x[1]===0)gold+=(x[0]===0?1:-1)*x[2]
   else if(c.code===201&&x[0]===0)row.transfer=x.slice(1,4)
   else return state('P'+row.page+' L'+(line+1)+' · 指令 '+c.code+' 需实测')
  }
  if(chosen)return state('战斗分支没有结束')
 }
 return state()
}
