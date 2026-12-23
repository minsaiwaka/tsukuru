import {workshop,focusStage} from './workshop.mjs'
import {trackPlay,productionReview} from './production-review.mjs'
import {retainChecks} from './playback.mjs'
import {workshopHint} from './curriculum.mjs'
import {proposalTool,normalizePlan} from './production.mjs'
import {decision,correction} from './decisions.mjs'
import {suspend} from './resume.mjs'
import {discovery,routeTools,selectTools} from './routing.mjs'
import {goalTool,defineGoals,evaluateGoals} from './goals.mjs'
import {lookup,settle,advancePlan,recordEvidence,noteRound,initPolicy,preflight} from './policy.mjs'
import {validate,request} from './bounds.mjs'
import {check} from './project.mjs'
import {projectContext,foldObservations,defaultBudget,toolText,readResult,clip} from './context.mjs'

const str={type:'string',minLength:1}
const fields=(properties,required)=>({type:'object',properties,required,additionalProperties:false})
export const sessionTools=[proposalTool,goalTool,discovery,
 {name:'update_plan',description:'复杂任务用此工具创建和推进计划。每次传入全部步骤，可用 requires 声明需成功调用的工具名，完成时需有新的工具结果。',parameters:fields({items:{type:'array',minItems:1,maxItems:12,items:fields({title:{...str,maxLength:96},state:{type:'string',enum:['pending','running','done','blocked']},requires:{type:'array',maxItems:8,items:{...str,maxLength:64}}},['title','state'])}},['items'])},
 {name:'recall_project',description:'按关键词检索同一工程过去的对话与对应的改动状态。旧资料用于回忆，当前事实查工程。',parameters:fields({query:{...str,maxLength:120}},['query'])},
 {name:'read_result',description:'读取本次任务被折叠的长结果。使用返回的 resultId 和 next 作为 offset，或用 query 定位。',parameters:fields({resultId:str,offset:{type:'integer',minimum:0},query:str},['resultId'])}
]
const ownNames=new Set(sessionTools.map(t=>t.name))
const names={plan_production:'制定长期计划',select_tools:'载入工具',set_goals:'登记验收目标',update_plan:'更新计划',recall_project:'查工程历史',read_result:'读取工具结果'}
export function newTurn(){
 return {groups:[],pending:null,round:0,plan:[],store:{},done:[],unresolved:[],seen:[],calls:0,
  budget:defaultBudget(),recovery:false,last:'',repeat:0,reply:null,prefill:[],started:false}
}
export {modelSpec} from './providers.mjs'

// A checkpoint is written after each acknowledged tool and before any effect we cannot replay.
export function createTurn({project,tools,dispatch,text,history,system,selected,api,signal,emit,label,summary,
 language='zh-CN',memory='',search=()=>[],state:s=newTurn(),checkpoint=()=>{},pause=()=>false}){
 initPolicy(s)
 if(project.maps.size<=12&&/场景美术|完整关卡|从零制作|从头制作|全流程制作|level design|level art/i.test(text)&&/制作|布置|重做|设计|完善|create|design/i.test(text)&&!/只读|仅分析|不要修改|read.only/i.test(text))s.productionReview=true
 s.slice??={round:0,calls:0}
 const boundary=()=>{
  if(pause()){s.interruption='已按要求暂停。';persist();suspend(s,s.interruption)}
  if(s.round-s.slice.round>=36||s.calls-s.slice.calls>=96){
   s.interruption='本段已到任务预算，已保存进度。'
   persist();suspend(s,s.interruption)
  }
 }
 const all=api.plain?[]:[...tools,...sessionTools]
 const defs=new Map(all.map(t=>[t.name,t]))
 const persist=()=>{
  s.focus=project.focus
  checkpoint(s)
 }
 const phase=next=>{
  if(s.phase===next)return
  s.phase=next
  emit({type:'phase',phase:next,round:s.round,calls:s.calls,changes:project.edits.length-s.before})
 }
 const revision=()=>s.steering?.length||0
 const skipped=()=>({skipped:true,reason:'用户已补充指令，未执行此调用。'})
 const call=async(name,args={},id='',preError='',version=null)=>{
  if(version!==null&&version!==revision())return skipped()
  signal?.throwIfAborted()
  const def=defs.get(name)
  const rule=lookup(s,name,args,project)
  const {edit,external,fp,cached}=rule
  if(!preError&&name==='verify'&&s.verified?.count===project.edits.length&&(!project.legacy||s.verified.revision===project.rev))return s.verified.value
  s.calls++
  phase(name==='verify'?'verify':rule.kind==='control'?'plan':rule.kind==='read'?'observe':'execute')
  const command=name+'('+clip(JSON.stringify(args),360)+')'
  const title=names[name]||label(name,args)
  const started=performance.now()
  emit({type:'start',label:title,tool:name,command})
  await new Promise(r=>setImmediate(r))
  signal?.throwIfAborted()
  if(version!==null&&version!==revision()){
   emit({type:'skip',tool:name})
   return skipped()
  }
  let result
  if(edit&&!s.originalIssues&&!preError)s.originalIssues=project.scan(Infinity).issues
  const previous=s.externalLog[fp]
  const reuse=external&&previous&&!['live_walk','live_quest','live_start','live_input','rgss_playtest','rgss_save'].includes(name)
  if(def&&external&&!preError&&!reuse&&!cached){s.effect=name;persist()}
  try{
   check(!preError,preError)
   check(def,'当前工程未启用该工具。')
   if(ownNames.has(name))validate(def.parameters,args)
   if(name==='plan_production'){
    result=normalizePlan(args)
    s.proposal=result
   }else if(name==='update_plan'){
    s.plan=advancePlan(s,args.items,project)
    result={items:s.plan}
    emit({type:'plan',items:s.plan})
   }else if(name==='set_goals')result=defineGoals(s,project,args.goals)
   else if(name==='select_tools')result=selectTools(s,args.names,defs)
   else if(name==='read_result')result=readResult(s.store,args)
   else if(name==='recall_project')result={matches:await search(args.query)}
   else if(cached)result={duplicate:true,previous:cached}
   else if(reuse)result=previous.error?{error:previous.error,duplicate:true}:{duplicate:true,previous}
   else {
    if(name==='draft_room'){
     const prior=s.sessions?.findLast(t=>t.complete&&t.actions?.length)
     if(prior)project.layoutProof=prior.actions
    }
    result=(await dispatch(name,args))??{error:'工具没有返回结果。'}
   }
  }catch(e){result={error:String(e.message||e)}}
  signal?.throwIfAborted()
  s.effect=null
  if(external&&def&&!preError&&!cached&&!reuse&&!['live_walk','live_quest','live_start','live_input','rgss_playtest','rgss_save'].includes(name))s.externalLog[fp]=result
  if(name==='live_quest'&&!preError){retainChecks(s,args,result);trackPlay(s,project,args,result)}
  if(!preError)settle(s,rule,result,project)
  if(name==='update_plan')s.planError=!!result?.error
  if(name==='set_goals'&&!s.goals?.length)s.goalError=!!result?.error
  if(name==='verify'&&!result?.error){
   if(s.originalIssues){
    const old=new Map(),current=result.scan.errors<=50?result.scan.issues:project.scan(Infinity).issues
    for(const issue of s.originalIssues)old.set(issue,(old.get(issue)||0)+1)
    const added=current.filter(x=>{
     if(!old.get(x))return true
     old.set(x,old.get(x)-1);return false
    })
    Object.assign(result.scan,{introduced:added.length,existing:current.length-added.length,newIssues:added.slice(0,8)})
   }
   s.verified={count:project.edits.length,value:result,...(project.legacy?{revision:project.rev}:{})}
  }
  recordEvidence(s,name,result,rule,id,project)
  const brief=preError||summary(name,result)
  const item={type:'step',id,round:s.round,kind:rule.kind,duplicate:!!result?.duplicate,label:title,tool:name,command,error:!!result?.error,summary:brief,ms:Math.round(performance.now()-started),detail:clip(JSON.stringify(result),2400)}
  emit(item)
  return result
 }

 const begin=async()=>{
  if(!s.started){
  s.before=project.edits.length
  emit({type:'skills',items:api.plain?[]:selected})
  if(!api.plain)for(const name of selected)s.prefill.push(await call('read_skill',{name}))
  if(!api.plain)await call('project')
  s.started=true;persist()
 }
 if(s.plan.length)emit({type:'plan',items:s.plan})
 }
 const state=()=>({pending:!!s.pending,done:s.reply!==null,round:s.round,calls:s.calls,
  edits:project.edits.length-s.before,steering:revision(),stalled:s.stalled})
 const nextTool=async()=>{
  signal?.throwIfAborted()
  if(s.pending){
   const batch=s.pending
   const calls=batch.message.tool_calls
   const prepared=preflight(calls,batch.offered?new Map(batch.offered.map(n=>[n,defs.get(n)])):defs)
   const invalid=prepared.findIndex(row=>row.error)
   const blocked=invalid<0?'':'批次第 '+(invalid+1)+' 项 '+prepared[invalid].error+' 整批未执行，请修正后重新提交。'
   if(blocked)s.invalidBatch=blocked
   else if(calls.some(c=>!ownNames.has(c.function.name)))s.invalidBatch=null
   if(batch.results.length<calls.length){
    const c=calls[batch.results.length]
    boundary()
    const name=c.function.name,{args}=prepared[batch.results.length]
    const result=await call(name,args,c.id,blocked,batch.version??0)
    const id='r'+s.round+'_'+(batch.results.length+1)
    const content=toolText(result,id,s.store)
    batch.results.push({role:'tool',tool_call_id:c.id,content})
    batch.summaries.push({name,summary:clip(result.skipped?result.reason:summary(name,result)||content,230),...(s.store[id]?{resultId:id}:{})})
    persist()
    if(batch.results.length<calls.length)return
   }
   if((batch.version??0)===revision())noteRound(s,batch)
   else {s.invalidBatch=null;s.stalled=false;emit({type:'redirect',number:revision()})}
   s.groups.push(batch)
   s.pending=null
   persist()
  }
 }
 let projectionState
 const prepare=()=>{
  signal?.throwIfAborted()
  if(s.workshop==='room'&&project.edits.slice(s.before).some(t=>t.mapId===s.roomId&&t.world)){
   s.reply=project.edits.at(-1).summary
   return null
  }
  boundary()
  phase('model')
  const goals=s.goals?.length?evaluateGoals(project,s):undefined
  const version=revision()
  const instructions=s.steering?.join('\n\n')||''
  const intent=text+'\n'+instructions+'\n'+(s.assignment?.step||'')
  const stage=api.plain?null:focusStage(project,s)
  const route=stage?workshop(project,s,stage,all):routeTools(all,sessionTools,intent,s)
  const declarations=route.offered.map(t=>({type:'function',function:t}))
  const audit=api.plain?null:productionReview(project,s,intent)
  const diagnostics=(audit?'\n系统自动检查。依据本版统计补齐用户要求。solid 为完全阻挡格数，detail 为上层图块格数，events 为 [编号,名字,x,y,页数]。上一版的成功路线仅供复测。missing 中保留原有断言，顺序按实机时间线修正。\n'+JSON.stringify(audit):'')+(s.modelCallsLeft!=null?'\n本段剩余模型请求含本次 '+s.modelCallsLeft:'')+(s.repairNote&&s.unresolved.length?'\n'+s.repairNote:'')
  const view=projectContext({system:system+route.hint+diagnostics+(api.plain?'':workshopHint(intent,project.version)),text,history,info:project.overview(),focus:project.focus,memory,
   groups:s.groups,plan:s.plan,budget:s.budget,skills:s.prefill,goals,stalled:s.stalled,continuity:s.brief,resumed:s.resumed,guidance:s.guidance})
  const projection=foldObservations(view.messages,s)
  if(s.checklistCorrection&&audit?.gaps.length)projection.messages.push({role:'user',content:'【制作检查】'+s.checklistCorrection})
  if(instructions){
   const content='用户追加指令，按顺序处理，以最新要求为准。先核实已发生的操作，不重复执行。\n'+instructions
   projection.messages.push({role:'user',content})
  }
  const payload={...api.params,messages:projection.messages,tools:declarations}
  const chars=JSON.stringify(payload).length
  if(s.retrySize!=null){
   check(chars<s.retrySize,'上下文已无法进一步压缩，请缩小任务或更换长上下文模型。')
   delete s.retrySize
  }
  emit({type:'projection',round:s.round+1,chars,tools:declarations.length,folded:projection.folded,omitted:view.compressed})
  if(view.compressed&&view.compressed!==s.compacted){
   s.compacted=view.compressed
   emit({type:'context',history:view.historyOmitted,groups:view.groupsOmitted})
  }
  emit({type:'status',label:s.round?'模型处理工具结果 · 第 '+(s.round+1)+' 轮':'等待模型响应'})
  projectionState={stage,audit,route,version,chars}
  return payload
 }
 const shrink=()=>{
  const {chars}=projectionState
  check(!s.recovery,'上下文仍超出模型限制，请使用更大上下文或缩小任务。')
   s.retrySize=chars;s.recovery=true;s.budget=Math.max(1200,Math.floor(s.budget*.22))
   emit({type:'status',label:'上下文超限，压缩旧记录后重试'})
   persist()
 }
 const accept=answer=>{
  const {stage,audit,route,version}=projectionState
  let message
   message={role:'assistant',content:typeof answer.content==='string'?answer.content:null}
   if(typeof answer.reasoning_content==='string'&&answer.tool_calls?.length)message.reasoning_content=answer.reasoning_content
   if(answer.wire)message.wire=answer.wire
   if(answer.tool_calls?.length)message.tool_calls=answer.tool_calls.map(c=>({id:c.id,type:'function',function:{name:c.function.name,arguments:c.function.arguments}}))
  s.round++
  if(revision()!==version){
   emit({type:'redirect',number:revision()})
   s.stalled=false
   persist();return
  }
  if(!message.tool_calls){
   if(stage==='room'&&(s.roomAttempts||0)<2){s.roomAttempts=(s.roomAttempts||0)+1;persist();return}
   if(stage==='layout'&&s.workshop){
    const unfinished=productionReview(project,{...s,productionReview:true},text).layout.maps.filter(m=>!m.detail&&!m.solid)
    if(unfinished.length&&(s.drawRetry||0)<2){
     s.drawRetry=(s.drawRetry||0)+1
     s.guidance={action:'repair',issues:unfinished.map(m=>'地图 #'+m.id+' 尚未实际绘制，请直接执行 draft_tiles')}
     persist();return
    }
   }
   check(message.content?.trim(),'模型未返回答复。')
   const answer=message.content.trim()
   if((project.painted||s.productionReview)&&!api.plain&&s.unresolved.length&&(s.repairCount||0)<2){
    s.repairCount=(s.repairCount||0)+1
    s.repairNote='仍有未解决的修改错误，先修正相同目标的参数。'+s.unresolved.map(r=>r[1]).join(' / ')
    persist();return
   }
   if(audit&&audit.gaps.length&&!s.workshop&&!s.stalled&&(s.reviewCount||0)<2){
    s.reviewCount=(s.reviewCount||0)+1
    emit({type:'status',label:'制作检查 · '+audit.gaps[0]})
    s.guidance={issues:audit.gaps,action:'repair'}
    s.checklistCorrection='系统尚未验收。先继续调用制作工具修正列出的缺项。'+audit.gaps.join(' / ')
    persist();return
   }
   if(s.assignment){
    const assessment=decision(project,s,answer)
    s.assessment=assessment
    emit({type:'decision',stage:s.assignment.index+1,...assessment})
    if(assessment.action==='repair'){
     correction(s,assessment)
     emit({type:'status',label:'补齐阶段验收 · '+assessment.issues[0]})
     persist();return
    }
   }
   s.reply=answer
  }else{
   check(!s.stalled,'工具结果反复相同，已停止空转。本轮草稿未提交。')
   for(const c of message.tool_calls){
    check(!s.seen.includes(c.id),'检测到重复工具调用 ID，已停止本轮。')
    s.seen.push(c.id)
   }
   s.pending={version,message,results:[],summaries:[],offered:route.offered.map(t=>t.name)}
  }
  persist()
 }
 const finish=async()=>{
 phase('verify')
 const goals=evaluateGoals(project,s)
 if(goals.total){
  s.outcome=goals
  emit({type:'goals',...goals})
  check(goals.met===goals.total,'本轮草稿未提交。验收 '+goals.met+'/'+goals.total+'，未满足 '+goals.checks.map((c,i)=>c.met?null:'#'+(i+1)+' '+c.goal.kind).filter(Boolean).join('、'))
 }
 check(!s.invalidBatch,s.invalidBatch)
 check(!s.goalError,'验收目标登记失败，本轮草稿未提交。')
 let reply=s.reply
 if(s.assignment&&s.assessment?.action==='hold'){
  s.planError=true
  reply='阶段未完成 · '+s.assessment.issues.join(' / ')
 }
 if(reply.startsWith('[NEED_INPUT]')){emit({type:'needsInput'});reply=reply.slice(12).trim()}
 check(!s.unresolved.length,'本轮草稿未提交。'+s.unresolved.map(x=>x[1]).join(' / '))
 if(project.edits.length>s.before){
  const result=await call('verify')
  check(!result?.error,'草稿验证失败。')
  const unmet=result.playability?.filter(t=>!t.complete)||[]
  if(unmet.length){
   reply+='\n\n任务尚未走通 · '+unmet.map(t=>t.stop).join(' / ')+'。保留草稿。'
   s.blockedRoute=unmet.map(t=>t.stop)
   emit({type:'status',label:'任务路线未走通 · '+unmet[0].stop})
  }
  const count=project.edits.length-s.before,a=result.scan
  const add=a.introduced??0,old=a.existing??a.errors
  check(!add,'本轮草稿未提交。新增 '+add+' 个错误。'+a.newIssues.slice(0,2).join(' / '))
  const [status,issues]=({
   en:[count+' staged · Structure checked · Not applied',add+' new errors · '+old+' existing · '+a.warnings+' warnings'],
   ja:[count+' 件の変更案 · 構造チェック済み · 未反映','新規エラー '+add+' · 既存 '+old+' · 警告 '+a.warnings],
   ko:[count+'개 초안 · 구조 확인 · 미적용','새 오류 '+add+' · 기존 오류 '+old+' · 경고 '+a.warnings]
  })[language]||['已暂存 '+count+' 项 · 结构核对通过 · 未写入工程','全工程静态检查 · '+summary('verify',result)]
  reply+='\n\n'+status+(a.errors||a.warnings?'\n'+issues:'')
 }
 phase('ready')
 const quality=s.workshop?null:productionReview(project,s,text+' '+(s.steering||[]).join(' '))
 if(quality?.gaps.length){s.missingProduction=quality.gaps;reply='制作缺项 · '+quality.gaps.join(' / ')+'\n\n'+reply}
 const incomplete=Object.values(s.playStatus||{}).filter(Boolean)
 if(incomplete.length)reply='实机验收未完成 · '+incomplete.join(' / ')+'\n\n'+reply
 return clip(reply,32000)
 }
 return {begin,state,nextTool,prepare,shrink,accept,finish}
}

// In-process driver for native RGSS jobs and engine regression tests.
export async function executeTurn(options){
 const turn=createTurn(options)
 const {api,signal,emit}=options
 await turn.begin()
 while(!turn.state().done){
  if(turn.state().pending){await turn.nextTool();continue}
  const payload=turn.prepare()
  if(!payload)break
  try{
   turn.accept(await request(api.url,api.token,payload,signal,emit,api.protocol,api.plain,api.advanced))
  }catch(e){
   if(e.code!=='CONTEXT_LIMIT')throw e
   turn.shrink()
  }
 }
 return turn.finish()
}
