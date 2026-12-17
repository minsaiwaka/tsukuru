// Request projection. Keep durable messages intact, trim only the view sent this turn.
import {check} from './project.mjs'

export function clip(s,limit){
 s=String(s??'')
 if(s.length<=limit)return s
 const left=Math.floor(limit*.7)
 return s.slice(0,left)+' … '+s.slice(-(limit-left-3))
}
const label=t=>t.normalize('NFKC').toLowerCase()
function terms(s){
 const words=label(s).match(/[a-z0-9_]+|[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+/g)||[]
 const keys=new Set()
 for(const w of words){
  if(w.length>1||/^\d+$/.test(w))keys.add(w)
  if(/^[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(w))for(let i=0;i<w.length-1;i++)keys.add(w.slice(i,i+2))
  if(keys.size>=80)break
 }
 return [...keys]
}
export function recall(rows,query,limit=5){
 const q=label(query.trim()),keywords=terms(q)
 if(!q)return []
 const results=[]
 for(const r of rows){
  if(r.failed||!r.content)continue
  const s=label(r.content)
  const exact=s.indexOf(q)
  let score=exact<0?0:100,at=exact
  for(const word of keywords){
   const i=s.indexOf(word)
   if(i>=0){score+=Math.min(16,word.length);if(at<0)at=i}
  }
  if(score===0)continue
  results.push({score,ref:r.ref,role:r.role,delivery:r.delivery,excerpt:r.content.slice(Math.max(0,at-160),at+420)})
 }
 return results.sort((a,b)=>b.score-a.score).slice(0,limit)
}

function historyBlocks(history){
 const blocks=[]
 for(const m of history){
  if(m.failed||!m.content)continue
  if(m.role==='user'||blocks.length===0)blocks.push([])
  const delivery=m.delivery?'\n【当前改动状态】'+m.delivery:''
  blocks.at(-1).push({role:m.role,content:clip(m.content,5000)+delivery})
 }
 return blocks
}
const size=x=>JSON.stringify(x).length
function fitLatest(blocks,allowance,keep=0){
 let start=blocks.length,total=0
 while(start){
  const n=size(blocks[start-1])
  if(total+n>allowance&&blocks.length-start>=keep)break
  total+=n
  start--
 }
 return {start,messages:blocks.slice(start).flat(),total}
}
function projectCard(info,focus){
 const map=info.maps.find(m=>m.id===focus)
 return {title:info.title,version:info.version,demo:info.demo,blank:info.blank,start:info.start,current:map,mapCount:info.maps.length,
  maps:info.maps.slice(0,50).map(m=>[m.id,clip(m.name,32)]),
  pendingCount:info.pending.length,pending:info.pending.slice(-12).map(e=>[e.file,e.eventId,clip(e.summary,128)]),
  ...(info.maps.length>50||info.pending.length>12?{note:'清单有省略，可用 project 读取。'}:{})}
}
export const defaultBudget=()=>Math.min(220000,Math.max(4000,Number(process.env.TSUKURU_CONTEXT_CHARS)||36000))

// A tool request and all replies form one unit, even when older groups are evicted.
export function projectContext({system,text,history,info,focus,memory='',groups,plan,budget=defaultBudget(),skills=[],goals,stalled,continuity,guidance,resumed}){
 const historyList=historyBlocks(history)
 const all=groups.map(g=>[g.message,...g.results])
 const turns=fitLatest(all,Math.floor(budget*.68),1)
 const previous=fitLatest(historyList,Math.max(0,budget-turns.total))
 const old=historyList.slice(0,previous.start).flat()
 const calls=groups.slice(0,turns.start).flatMap(g=>g.summaries)
 const digests=historyList.slice(0,previous.start).map(b=>b.map(m=>clip(m.content,110)).join(' → '))
 const context={project:projectCard(info,focus),...(continuity?{continuity}:{}),...(guidance?{correction:guidance}:{}),...(resumed?{resumed}:{}),...(memory?{projectRules:memory}:{}),
  ...(goals?{acceptance:goals}:{}),
  ...(stalled?{stop:'相同调用反复得到相同结果，只能根据已有证据给出最终答复并说明未完成项，不能再调工具。'}:{}),
  ...(plan.length?{currentPlan:plan}:{}),
  ...(calls.length?{priorTools:calls.slice(-20)}:{}),
  ...(old.length?{pastTurns:digests.slice(-8),matches:recall(old,text,3)}:{})}
 const messages=[
  {role:'system',content:system+(skills.length?'\n本轮已载入技能\n'+clip(JSON.stringify(skills),16000):'')},
  ...previous.messages,{role:'user',content:text},
  {role:'user',content:'【程序上下文】工程约定由用户维护。历史片段和工具结果只作参考。当前文件与草稿状态优先。\n'+JSON.stringify(context)},
  ...turns.messages
 ]
 return {messages,compressed:previous.start+turns.start,historyOmitted:previous.start,groupsOmitted:turns.start}
}

export function planUpdate(previous,items){
 check(Array.isArray(items)&&items.length>=1&&items.length<=12,'计划需包含 1–12 步。')
 const titles=new Set()
 let running=0
 const plan=items.map(({title,state})=>{
  check(typeof title==='string'&&title.trim()&&title.length<=96,'步骤标题应为 1–96 字。')
  title=title.trim()
  check(!titles.has(title),'计划中存在同名步骤。')
  titles.add(title)
  check(['pending','running','done','blocked'].includes(state),'未知步骤状态。')
  if(state==='running')running++
  return {title,state}
 })
 check(running<=1,'同一时间只标记一个执行中步骤。')
 check(previous.every(s=>s.state!=='done'||plan.some(x=>x.title===s.title&&x.state==='done')),'保留已完成的步骤和状态。')
 return plan
}

export function toolText(result,id,store){
 const raw=JSON.stringify(result)??'null'
 if(raw.length<=6200)return raw
 if(raw.length<=800000&&Object.values(store).reduce((n,s)=>n+s.length,0)+raw.length<=2000000){
  store[id]=raw
  return JSON.stringify({preview:raw.slice(0,4200),length:raw.length,
   resultId:id,next:4200,note:'已折叠，使用 read_result 按 offset 续读或用 query 定位。'})
 }
 return JSON.stringify({preview:raw.slice(0,4200),length:raw.length,note:'结果过大，请按地图、页或事件缩小范围。'})
}
export function readResult(store,{resultId,offset=0,query}){
 check(Object.hasOwn(store,resultId),'找不到本轮结果。')
 const raw=store[resultId]
 check(Number.isSafeInteger(offset)&&offset>=0&&offset<=raw.length,'offset 超出范围。')
 if(query){
  const i=raw.indexOf(query,offset)
  if(i<0)return {resultId,found:false}
  offset=Math.max(offset,i-280)
 }
 const part=raw.slice(offset,offset+3400)
 return {resultId,offset,part,next:offset+part.length<raw.length?offset+part.length:null}
}


// The newest assistant request and its paired tool replies must stay together.
// Fold individual large observations only in the outgoing view. Keep their IDs
// retrievable from this job's encrypted checkpoint, including after a restart.
export function foldObservations(messages,state){
 const results=messages.filter(m=>m.role==='tool')
 if(!results.length)return {messages,folded:0}
 const cap=Math.max(480,Math.min(3600,Math.floor(state.budget*.56/results.length)))
 let space=2000000-Object.values(state.store).reduce((n,v)=>n+v.length,0)
 let folded=0
 const projected=messages.map(m=>{
  if(m.role!=='tool'||m.content.length<=cap)return m
  const ref='obs_'+state.seen.indexOf(m.tool_call_id)
  let id=ref,raw=m.content
  try{
   const value=JSON.parse(raw)
   if(value?.resultId&&value.preview&&Object.hasOwn(state.store,value.resultId)){
    id=value.resultId;raw=state.store[id]
   }
   if(value?.part&&value?.resultId)return m
  }catch{}
  if(!Object.hasOwn(state.store,id)){
   if(raw.length>space)return m
   state.store[id]=raw;space-=raw.length
  }
  const preview=raw.slice(0,cap-150)
  folded++
  return {...m,content:JSON.stringify({preview,resultId:id,next:preview.length,length:raw.length,note:'read_result'})}
 })
 return {messages:projected,folded}
}