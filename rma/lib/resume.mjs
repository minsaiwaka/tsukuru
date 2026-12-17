import {impact} from './impact.mjs'
// A saved turn may move forward past unrelated map saves. Never replay an
// unacknowledged external effect, or silently accept a changed input.
import {hash} from './project.mjs'
import {fileStamp} from './live.mjs'
import {clip} from './context.mjs'
const mapFile=/^data\/Map(\d+)\.(?:json|rxdata|rvdata2)$/i
const local=new Set(['read_skill','read_attachment','read_result','update_plan','set_goals','plan_production','select_tools',
 'project','inspect_map','pathfind','draft_event','revise_event','draft_link','draft_quest','draft_character','draft_pixel','draft_document',
 'draft_actor','draft_curve','actor_stats','balance_report','simulate_events','verify','knowledge','sprites'])
export function scopeFor(p,log,items,memory,revision){
 const maps={},base=[]
 for(const [file,h] of p.files){
  const match=file.match(mapFile)
  if(match)maps[+match[1]]=h
  else base.push([file,h])
 }
 return {maps,other:hash(JSON.stringify([p.root,p.version,base,fileStamp(p,true),log,items.map(i=>[i.key,i.body]),memory,revision]))}
}
function touch(data,ids){
 if(!data||typeof data!=='object')return
 for(const [k,v] of Object.entries(data)){
  if((k==='mapId'||k==='toMap')&&Number.isInteger(v))ids.add(v)
  else if(typeof v==='object')touch(v,ids)
 }
}
export function analyzeResume(job,p,log,items,memory,revision){
 if(!job.scope||!p.root)return null
 const now=scopeFor(p,log,items,memory,revision)
 if(now.other!==job.scope.other)return null
 const changed=[...new Set([...Object.keys(job.scope.maps),...Object.keys(now.maps)])].filter(k=>job.scope.maps[k]!==now.maps[k]).map(Number)
 if(!changed.length)return {changed}
 if(changed.some(id=>!now.maps[id]||!job.scope.maps[id]))return null
 const ids=new Set([job.loop.focus,p.focus,job.initialFocus])
 const calls=[...job.loop.groups,...(job.loop.pending?[job.loop.pending]:[])].flatMap(g=>g.message.tool_calls)
 if(calls.some(c=>!local.has(c.function.name)))return null
 for(const c of calls){
  try{
   const a=JSON.parse(c.function.arguments)
   touch(a,ids)
   if(c.function.name==='draft_quest'){
    const refs=impact(p,{kind:'variable',id:a.variableId,direction:'in',depth:1})
    if(refs.count||refs.dynamic)return null
   }
  }catch{return null}
 }
 for(const a of [...job.append,...log])touch(a.args,ids)
 for(const g of job.loop.goals||[])touch(g,ids)
 for(const e of p.edits)ids.add(Number(e.file.match(mapFile)?.[1]))
 for(const m of job.text.matchAll(/(?:地图|マップ|맵|map|#)\s*#?0*(\d+)/giu))ids.add(+m[1])
 return changed.some(id=>ids.has(id))?null:{changed}
}
export function resumeHint(job){
 const completed=job.loop.groups.flatMap(g=>g.summaries||[]).slice(-6).map(x=>x.name+' '+clip(x.summary||'',110))
 return {reason:job.loop.interruption||'restart',acknowledged:completed,changes:job.append.length,changedMaps:job.rebased||[],
  instruction:'已确认的操作已在草稿重建。检查当前状态，再继续未完成部分。不得重复制作、再次付费或重复移动。'}
}
export function suspend(state,reason){
 state.interruption=reason
 throw Object.assign(Error(reason),{code:'CHECKPOINT_PAUSE'})
}
