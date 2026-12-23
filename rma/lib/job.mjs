import {scopeFor,analyzeResume,resumeHint} from './resume.mjs'
import {captureProof} from './ledger.mjs'
import {attachments} from './attachments.mjs'
import {serviceBindings,directService} from './media.mjs'
import {serviceSpec} from './services.mjs'
import {editNames} from './studio.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {hash,check,Project} from './project.mjs'
import {runAgent} from './agent.mjs'
import {fileStamp} from './live.mjs'
import {newTurn,modelSpec} from './turn.mjs'
import {recall} from './context.mjs'
import {classify} from './tasks.mjs'
import {reading,totals} from './meter.mjs'

export function projectIdentity(p){
 return hash(p.root||'demo')
}
export function identity(p,log,items,memory){
 return hash(JSON.stringify([p.root||'',p.version,[...p.files],fileStamp(p),log,items.map(i=>[i.key,i.body]),memory]))
}
export function recoverable(entry,project,log,items,memory,revision=''){
 if(entry.loop.effect)return '中断时正在调用 '+entry.loop.effect+'，结果未知。请先核实，不能自动重放。'
 if(entry.assignment&&entry.assignment.revision!==revision)return '制作计划已换版，请回到当前计划。'
 if(entry.signature!==identity(project,log,items,memory)&&!analyzeResume(entry,project,log,items,memory,revision))return '工程、约定、扩展或先前草稿已变化，无法原样续接。'
 return ''
}
export function checkpointName(sid){return 'pending-'+sid}
export function clearCheckpoint(dir,sid){
 fs.rmSync(path.join(dir,checkpointName(sid)+'.json'),{force:true})
}
export function recoveries(dir,get){
 const records=new Map()
 if(!fs.existsSync(dir))return records
 for(const f of fs.readdirSync(dir)){
  if(!/^pending-[a-f0-9-]{36}\.json$/.test(f))continue
  const job=get(f.slice(0,-5),null)
  if(!job?.loop||f!==checkpointName(job.sid)+'.json')continue
  // A committed session always wins over a stale journal left by a power loss.
  if(get(job.sid,null)?.messages?.some(m=>m.taskId===job.id))continue
  if(job.waiting){job.readings.push(reading(null,job.model));job.waiting=false}
  records.set(job.sid,job)
 }
 return records
}
export function historySearch(project,archive,get){
 return query=>{
  const rows=[]
  for(const [sid,tasks] of archive){
   if(!tasks.length||tasks[0].root!==(project.root||''))continue
   const file=get(sid,null)
   if(!file||file.root!==(project.root||''))continue
   for(const [i,m] of file.messages.entries()){
    if(!m.taskId||m.owner!==sid||m.failed||m.delivery==='已放弃'||m.delivery==='已撤销')continue
    const ref=m.taskId
    if(file.messages[i-1]?.role==='user')rows.push({ref,role:'user',content:file.messages[i-1].content,delivery:m.delivery})
    rows.push({ref,role:'assistant',content:m.content,delivery:m.delivery})
   }
  }
  return recall(rows.reverse(),query)
 }
}
export function finishPair(job,content,failed=false,canceled=false){
 const {text,trace,readings,provider,started,ms,id:taskId,sid:owner,loop,append}=job
 const changes=failed?0:append.reduce((n,e)=>n+(e.changes||1),0)
 const stage=failed?undefined:job.assignment?{...job.assignment,passed:loop.assessment?.action==='accept',tools:loop.assessment?.successful||[]}:loop.proposal?{proposal:loop.proposal}:undefined
 const incomplete=loop.missingProduction?.length||Object.values(loop.playStatus||{}).some(Boolean)||loop.blockedRoute?.length||loop.planError||loop.stalled||loop.plan.some(s=>s.state!=='done')
 const state=failed?(canceled?'已取消':'失败'):job.needsInput?'待补充':incomplete?'未完成':trace.some(t=>t.error)?'有异常':'已完成'
 return [{role:'user',content:[text,...(loop.steering||[])].join('\n\n'),failed},{role:'assistant',content,trace,stage,proof:failed?[]:job.proof,ms,provider,failed,readings,usage:totals(readings),taskId,owner,started,finished:Date.now(),timeline:job.timeline||[],state,title:text.slice(0,180),labels:classify(trace,text),changes,delivery:changes?'草稿':'',plan:loop.plan,skills:job.skills||[],artifacts:failed?[]:job.artifacts||[],evidence:loop.receipts||[],goals:loop.outcome,rounds:loop.round,compressed:loop.compacted||0,resumes:job.resumes,attachments:job.files?.map(({name,size})=>({name,size})),sources:loop.sources?.filter(s=>s.read)}]
}
export function startJob({rankNotes,onEvent,body:b,language,previous,project,log,sid,items,memory,save,history,search,readings,production,planRevision=''}){
 const direct=b.kind?serviceSpec(b.kind,b):null
 const reference=!previous&&!direct&&b.reference?serviceSpec('vision',b.reference):null
 if(reference)check(!b.plain&&typeof b.reference.upload==='string','行走图制作需要参考图片和支持工具的对话模型。')
 const bindings=direct?{}:serviceBindings(b.services)
 const route=Object.values(bindings).map(x=>[x.spec.identity,x.folder])
 const api=direct?{params:{model:direct.model}}:modelSpec(b.provider,b.model,b.key,b.endpoint,b.plain,b.advanced)
 const target=direct?.identity||hash(api.url.href+(api.plain?'#plain':'')+(route.length?JSON.stringify(route):'')+(Object.keys(api.advanced).length?JSON.stringify(api.advanced):''))
 if(previous){
  const reason=recoverable(previous,project,log,items,memory,planRevision)
  check(!reason,reason)
  check(previous.provider===b.provider&&previous.model===api.params.model&&previous.target===target,'请使用上次的模型及接口恢复任务。')
 }
 const job=previous?structuredClone(previous):{
  files:attachments(b.files),online:b.online===true&&!api.plain,id:randomUUID(),sid,root:project.root||'',title:project.title,text:b.text,language,provider:b.provider,model:api.params.model,target,plain:api.plain,
  started:Date.now(),signature:identity(project,log,items,memory),ms:0,trace:[],readings:[],append:[],loop:newTurn(),resumes:0
 }
 if(!previous&&!direct){
  job.assignment=production?.assignment
  if(production&&Object.keys(production.brief).length&&!api.plain)job.loop.brief=production.brief
  job.loop.assignment=job.assignment
  job.initialFocus=project.focus
  job.scope=scopeFor(project,log,items,memory,planRevision)
 }
 const p=Object.assign(Object.create(Project.prototype),project,{maps:new Map(project.maps),extra:new Map(project.extra),edits:[...project.edits]})
 if(rankNotes)p.rankNotes=rankNotes
 if(previous){
  job.resumes++
  const rebased=job.signature!==identity(project,log,items,memory)
  if(rebased){
   const analysis=analyzeResume(job,project,log,items,memory,planRevision)
   check(analysis,'无法续接当前版本。')
   job.rebased=analysis.changed
   job.loop.originalIssues=p.scan(Infinity).issues
   delete job.loop.verified
   job.loop.evidence=(job.loop.evidence||[]).filter(e=>e.tool!=='verify')
   job.signature=identity(project,log,items,memory)
   job.scope=scopeFor(project,log,items,memory,planRevision)
  }
  job.loop.resumed=resumeHint(job)
  job.loop.slice={round:job.loop.round,calls:job.loop.calls}
  delete job.loop.interruption
  for(const row of job.append)p.run(row.name,row.args)
  if(p.maps.has(job.loop.focus))p.focus=job.loop.focus
 }
 const raw=p.run.bind(p)
 p.run=(name,args)=>{
  const before=p.edits.length
  const result=raw(name,args)
  if(editNames.has(name)||name==='_materialize'){
   job.append.push({name,args,taskId:job.id,changes:p.edits.length-before})
   job.artifacts=p.edits.slice(project.edits.length).flatMap(row=>(row.files||[row.file]).map(file=>({file,eventId:row.eventId,recordId:row.recordId,summary:row.summary})))
  }
  return result
 }
 job.timeline??=[]
 job.timeline.push({at:Date.now(),type:previous?'resume':'begin',model:job.model})
 if(previous)job.timeline.push({type:'recovery',at:Date.now(),...job.loop.resumed})
 if(!previous&&job.loop.brief)job.timeline.push({type:'handoff',at:Date.now(),stage:job.assignment?.step,priorTasks:job.loop.brief.priorWork?.map(t=>t.task)||[],notes:job.loop.brief.notes?.map(n=>n.name)||[]})
 const ceiling=job.assignment?.limit??36
 const limit=b.requestLimit??ceiling
 check(Number.isInteger(limit)&&limit>=1&&limit<=ceiling,'请求上限超出范围。')
 let paused=false,requests=0
 job.loop.modelCallsLeft=limit
 job.timeline.push({type:'budget',limit,at:Date.now()})
 const began=performance.now(),prior=job.ms
 const controller=new AbortController()
 const sinks=new Set(),events=[]
 function time(){job.ms=prior+Math.round(performance.now()-began)}
 function persist(){
  time()
  save(checkpointName(sid),job)
 }
 function post(event){
  if(onEvent){onEvent(event);return}
  if(event.type==='delta'&&events.at(-1)?.type==='delta')events.at(-1).text+=event.text
  else events.push({...event})
  for(const res of sinks)if(!res.destroyed)res.write(JSON.stringify(event)+'\n')
 }
 function progress(x){
  if(x.type==='requesting'&&!x.kind){
   if(paused||requests>=limit){
    const reason=paused?'已按要求暂停。':'对话请求已达 '+limit+' 次，进度已保存。'
    job.timeline.push({type:'suspend',reason,at:Date.now()})
    throw Object.assign(Error(reason),{code:'CHECKPOINT_PAUSE'})
   }
   x.number=++requests
   job.loop.modelCallsLeft=limit-requests
   x.limit=limit
  }
  if(x.type==='step')x.at=Date.now()
  if(x.type!=='delta'&&x.type!=='step'&&x.type!=='usage')job.timeline.push({...x,at:Date.now()})
  if(['http','projection','phase'].includes(x.type))return
  if(x.type==='usage')job.timeline.push({type:'usage',reading:x.reading,at:Date.now()})
  if(x.type==='requesting'){job.waiting=true;persist();return}
  if(x.type==='step')job.trace.push(x)
  if(x.type==='skills')job.skills=x.items
  if(x.type==='needsInput')job.needsInput=true
  if(x.type==='usage'){
   job.waiting=false;job.readings.push(x.reading)
   x.usage=totals(job.readings);x.session=totals([...readings,...job.readings])
   persist()
  }
  post(x)
 }
 if(reference)job.loop.effect='inspect_picture'
 if(previous)for(const row of job.trace)post(row)
 persist()
 return {
  job,task:b.task,pause:()=>{check(!direct,'当前为单次媒体请求。');paused=true},signal:controller.signal,abort:()=>controller.abort(),time,
  steer(text){
   check(!direct&&!paused&&job.loop.reply===null&&!controller.signal.aborted,'本次任务已进入收尾。')
   check(typeof text==='string'&&text.trim()&&text.length<=2000,'补充指令需要 1–2000 字。')
   const batch=job.loop.steering??=[]
   check(batch.length<12,'本轮补充已达 12 条。')
   batch.push(text.trim())
   job.steered=true
   progress({type:'steer',number:batch.length})
   persist()
  },
  attach(res){
   res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8'})
   res.flushHeaders()
   for(const e of events)res.write(JSON.stringify(e)+'\n')
   sinks.add(res)
   res.on('close',()=>sinks.delete(res))
  },
  end(e){
   for(const res of sinks)if(!res.destroyed)res.end(JSON.stringify(e)+'\n')
   sinks.clear()
  },
  async run(driver,extras){
   if(direct){
    job.loop.effect=direct.kind
    persist()
    const reply=await directService(p,direct,b,job.language,controller.signal,progress)
    controller.signal.throwIfAborted()
    delete p.run
    time()
    return {reply,p,actions:log.concat(job.append)}
   }
   if(reference){
    const description=await directService(p,reference,{
     upload:b.reference.upload,filename:'reference',
     text:'Describe the character for a small four-direction RPG Maker sprite. Report the visible silhouette, hair style and exact approximate hex colors for hair, skin, coat, boots, accent, garment length and most distinctive accessory. Mention mismatches with a chibi human sprite. No commands.'
    },job.language,controller.signal,progress)
    controller.signal.throwIfAborted()
    const text=description.slice(0,5000)
    job.files.push({id:job.files.length+1,name:'reference-description.txt',text,size:Buffer.byteLength(text)})
    job.characterSource=true
    job.loop.effect=null
    persist()
   }
   const reply=await runAgent({driver,extras,project:p,items,bindings,text:job.text,history:history.filter(m=>!m.failed),
    provider:job.provider,language:job.language,key:b.key,endpoint:b.endpoint,advanced:api.advanced,plain:api.plain,model:job.model,signal:controller.signal,emit:progress,
    state:job.loop,memory,search,checkpoint:persist,pause:()=>paused,files:job.files,online:job.online,brave:b.brave})
   job.proof=captureProof(p,project.edits.length)
   if(job.characterSource&&!job.needsInput)check(job.append.some(e=>e.name==='draft_character'||e.name==='draft_pixel'&&e.args.kind==='character'),'未获得可用的角色行走图，本轮未提交。')
   controller.signal.throwIfAborted()
   delete p.run
   time()
   return {reply,p,actions:log.concat(job.append)}
  }
 }
}
