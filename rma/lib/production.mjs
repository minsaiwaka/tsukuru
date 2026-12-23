import {randomUUID} from 'node:crypto'
import {foldGoal} from '../vendor/dsh-goal.mjs'
import {normalizeCheckpoints,withLinesAddedSince} from '../vendor/cow-continuity.mjs'
import {check,hash} from './project.mjs'
import {refreshProof,drift,memoryView,toEntries} from './ledger.mjs'
import {projectSignals} from './impact.mjs'
import {editNames} from './studio.mjs'
import {clip} from './context.mjs'

const measurable=new Set(['review_layers','review_events','growth_scenario','search_project','rgss_playtest',...editNames,'review_scene','live_cues','inspect_cell','trace_quest','event_contact','live_input','live_quest','live_start','review_story','review_game','inspect_map','audit','impact','references','simulate_events','balance_report','journey','pathfind','actor_stats','engine_compare','live_walk','sprites','plugins','music_audit','verify'])
const modes={pause:'paused',resume:'active',block:'blocked',complete:'complete',create:'active'}
const continuation=/^(?:请|帮我|接着)?(?:继续(?:$|[。！ ，,]|下一|制作|上次|这个|工程|项目|开发|推进|计划|进度|第)|接着做|下一阶段|continue\b|resume\b|next milestone|続き|再開|계속|이어서)/iu
export const proposalTool={name:'plan_production',description:'用户要求制定长期制作计划时，提议跨会话里程碑。只提议，不写入工程。每步命名具体成果，requires 指明验收该步必须成功的制作或核查工具。之后由用户在制作计划中启用。',
 parameters:{type:'object',properties:{objective:{type:'string',minLength:1,maxLength:240},
 stages:{type:'array',minItems:1,maxItems:32,items:{type:'object',properties:{title:{type:'string',minLength:1,maxLength:200},requires:{type:'array',minItems:1,maxItems:6,items:{type:'string',enum:[...measurable]}}},required:['title','requires'],additionalProperties:false}}},
 required:['objective','stages'],additionalProperties:false}}
export function normalizePlan({objective,stages}){
 check(typeof objective==='string'&&objective.trim()&&objective.length<=240,'请填写制作目标。')
 check(Array.isArray(stages)&&stages.length&&stages.length<=32,'需要 1–32 个阶段。')
 const raw=stages.map(e=>e?.title)
 check(raw.every(t=>typeof t==='string'&&t.length<=200),'单个里程碑不能超过 200 字。')
 const titles=normalizeCheckpoints(raw,32)
 check(titles.length===stages.length,'请移除空行或同名阶段。')
 return {objective:objective.trim(),stages:titles.map((title,i)=>{
  const requires=stages[i].requires??[]
  check(Array.isArray(requires)&&requires.length<=6&&requires.every(t=>measurable.has(t)),'验收工具不在当前制作工具目录。')
  return {title,requires:[...new Set(requires)]}
 })}
}
function mutate(doc,operation,params={}){
 const state=foldGoal(doc.events),prior=state.goal
 const at=Math.max(Date.now(),state.updatedAt||0)
 const base={kind:'goal/change',version:1,operation}
 let data
 if(operation==='clear'){
  check(prior,'没有当前目标。')
  data={...base,cleared:{id:prior.id,revision:prior.revision+1},clearedAt:at}
 }else{
  const fresh=operation==='create'
  const goal=fresh?{id:randomUUID(),revision:1,objective:params.objective,maxGoalRounds:1024,phase:'active'}:
   {...prior,revision:prior.revision+1,phase:modes[operation]||prior.phase}
  if(operation==='edit')goal.objective=params.objective
  if(operation==='block')goal.blockedReason={code:'manual',message:params.reason}
  if(goal.phase!=='blocked')delete goal.blockedReason
  data={...base,goal,roundsStarted:fresh?0:state.roundsStarted,createdAt:fresh?at:state.createdAt,updatedAt:at}
 }
 doc.events.push({type:'goal/change',seq:doc.events.length+1,data})
 return foldGoal(doc.events)
}
function statusFor(p,sid,rows,stage,i,prior,review){
 const hit=rows.find(r=>r.stage?.index===i&&r.stage?.key===stage.key&&r.stage?.passed)
 if(!hit)return {state:prior?'waiting':'next'}
 const source={task:hit.id,sid:hit.sid,at:hit.at,tools:hit.stage.tools}
 if(hit.changes&&hit.delivery!=='已写入'&&hit.sid!==sid)return {...source,state:'other'}
 const changed=drift(p,review?.task===hit.id?review.proof:hit.proof)
 if(changed.length)return {...source,state:'changed',changed}
 if(prior)return {...source,state:'waiting'}
 return {...source,state:hit.changes&&hit.delivery!=='已写入'?'draft':'done'}
}
function stageSpecs(stages){
 return stages.map(s=>({...s,key:hash(JSON.stringify(s)).slice(0,20)}))
}
export function production(get,save){
 const sessions=new Map()
 const index=(sid,row)=>sessions.set(sid,toEntries(sid,row))
 const key=p=>'production-'+hash(p.root||'demo')
 const read=p=>get(key(p),{version:1,revision:'',events:[],stages:[],pins:'',past:[]})
 const entries=p=>[...sessions.values()].flat().filter(r=>r.root===(p.root||'')).sort((a,b)=>b.at-a.at)
 function commit(p,doc){
  doc.revision=randomUUID()
  save(key(p),doc)
 }
 function view(p,sid,doc=read(p)){
  const state=foldGoal(doc.events),goal=state.goal
  const rows=entries(p),own=goal?rows.filter(r=>r.stage?.goal===goal.id):[]
  const stages=[]
  let next=-1
  for(const [i,step] of doc.stages.entries()){
   const result=statusFor(p,sid,own,step,i,next>=0,doc.reviews?.[i])
   if(!['done','draft'].includes(result.state)&&next<0)next=i
   stages.push({...step,...result})
  }
  const done=stages.filter(x=>x.state==='done').length
  const proposal=rows.find(r=>r.stage?.proposal&&!doc.past.some(t=>t.proposal===r.id)) 
  return {revision:doc.revision,limit:doc.limit??36,goal,stages,next,done,rounds:state.roundsStarted,pins:doc.pins,
   past:doc.past.slice(-12).reverse(),proposal:!goal&&proposal?{...proposal.stage.proposal,task:proposal.id}:null,
   recent:rows.slice(0,8).map(r=>({task:r.id,title:r.title,sid:r.sid,delivery:r.delivery,at:r.at,summary:clip(r.artifacts,160)}))}
 }
 function change(p,sid,b){
  const doc=read(p),operation=b.operation
  if(operation==='pins'){
   check(typeof b.pins==='string'&&b.pins.length<=4000,'长期设定最多 4000 字。')
   let value=b.pins.trim()
   if(doc.revision!==b.revision){
    check(typeof b.original==='string'&&doc.pins.startsWith(b.original+'\n'),'设定已修改，请重新打开。')
    value=withLinesAddedSince(b.original,doc.pins,value)
    check(value.length<=4000,'合并后超过 4000 字。')
   }
   doc.pins=value;commit(p,doc);return
  }
  check(doc.revision===b.revision,'制作计划已变化，请刷新。')
  const v=view(p,sid,doc)
  if(operation==='review'){
   const row=v.stages[v.next]
   check(row?.state==='changed'&&row.task===b.task&&!p.edits.length,'请先检查最新改动，并处理当前草稿。')
   const hit=entries(p).find(t=>t.id===row.task&&t.delivery==='已写入')
   check(hit?.proof?.length,'找不到原交付记录。')
   const proof=refreshProof(p,hit.proof)
   check(proof.every(r=>r.digest),'目标已缺失，无法接受为当前版本。')
   doc.reviews??={}
   doc.reviews[v.next]={task:hit.id,at:Date.now(),proof}
  }else if(operation==='create'||operation==='edit'){
   check(operation==='create'?!v.goal:!!v.goal&&v.goal.phase!=='complete','当前目标状态已变化。')
   const limit=b.limit??(operation==='create'?36:v.limit)
   check(Number.isInteger(limit)&&limit>0&&limit<=36,'对话请求上限为 1–36。')
   doc.limit=limit
   const plan=normalizePlan(b)
   const stages=stageSpecs(plan.stages)
   if(operation==='edit'){
    v.stages.forEach((row,i)=>{
     if(row.task)check(row.key===stages[i]?.key,'保留已有制作记录的阶段，可修改后续计划。')
    })
   }else doc.proposal=b.proposal||v.proposal?.task||''
   doc.stages=stages
   mutate(doc,operation,plan)
  }else{
   check(v.goal&&['clear','pause','resume','block','complete'].includes(operation),'无效的计划操作。')
   if(operation==='clear'){
    doc.past.push({objective:v.goal.objective,at:Date.now(),done:v.done,total:v.stages.length,proposal:doc.proposal})
    doc.stages=[];doc.reviews={}
   }else if(operation==='complete')check(v.done===v.stages.length,'还有未写入或待复核的阶段。')
   else if(operation==='block')check(typeof b.reason==='string'&&b.reason.trim()&&b.reason.length<=400,'请填写等待原因。')
   mutate(doc,operation,{reason:b.reason?.trim()})
  }
  commit(p,doc)
 }
 function prepare(p,sid,text,body={}){
  const v=view(p,sid)
  const active=!!v.goal&&(body.continueStage===true||continuation.test(text.trim()))
  if(body.continueStage)check(v.goal&&body.planRevision===v.revision,'制作计划已变化，请刷新。')
  const index=v.next,step=v.stages[index]
  if(active){
   check(!body.plain&&!body.kind,'继续制作需要支持工具的对话模型。')
   check(v.goal.phase==='active','请在制作计划中恢复当前目标。')
   check(step,'阶段已全部处理，请检查草稿并结项。')
   check(step.state!=='changed','先核对并确认变更后的文件。')
   check(step.state!=='other','请先打开上次会话，处理未写入的草稿。')
  }
  const assignment=active?{limit:v.limit,goal:v.goal.id,key:step.key,index,objective:v.goal.objective,step:step.title,requires:step.requires,revision:v.revision,changed:step.changed}:undefined
  const query=active?v.goal.objective+' '+step.title:text
  const relevant=memoryView(entries(p),p,sid,query,active||continuation.test(text.trim()))
  const brief={...(v.pins?{pinned:v.pins}:{}),...(relevant.length?{priorWork:relevant}:{}),
   ...(v.goal?{objective:v.goal.objective,phase:v.goal.phase,completed:v.done,total:v.stages.length,
    last:v.stages.filter(s=>s.task).slice(-4).map(s=>[s.title,s.state]),next:step?.title,changed:step?.changed,
    assignment:assignment?{stage:index+1,requires:step.requires,task:step.title}:null}:{}),
   ...(active?{signals:projectSignals(p)}:{})}
  return {brief,assignment}
 }
 // This is committed only after the owning task has been recorded. Reconciliation
 // backfills a missed bookkeeping write without ever replaying a tool.
 function reconcile(p,sid){
  const doc=read(p),state=foldGoal(doc.events)
  if(!state.goal||state.goal.phase!=='active')return
  const ids=new Set(doc.events.map(e=>e.task))
  let n=state.roundsStarted
  for(const task of entries(p).reverse()){
   if(task.stage?.goal!==state.goal.id||ids.has(task.id)||n>=state.goal.maxGoalRounds)continue
   doc.events.push({type:'user/message',seq:doc.events.length+1,task:task.id,data:{source:{kind:'goal',goalId:state.goal.id,revision:state.goal.revision,round:++n}}})
  }
  if(n!==state.roundsStarted){foldGoal(doc.events);commit(p,doc)}
 }
 async function retrieve(p,sid,query,continuing,rank){
  const rows=entries(p).filter(e=>e.sid!==sid&&(!e.changes||e.delivery==='已写入'))
  const eligible=rows.map(({id,title,artifacts,excerpt,delivery,changes,at})=>({id,title,artifacts,excerpt,delivery,changes,at}))
  if(!eligible.length)return []
  const matches=await rank({query,continuing},eligible)
  return matches.map(hit=>{
   const original=rows.find(e=>e.id===hit.task)
   const changed=drift(p,original.proof)
   return {...hit,changed,note:changed.length?'对象已经变化，请重新读取。'+original.title:hit.note}
  })
 }
 return {index,view,prepare,change,reconcile,retrieve}
}
