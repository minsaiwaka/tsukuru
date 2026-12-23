// One decision point for sequencing, retry, evidence and recovery.
// Unknown extensions run exclusively and may have external effects.
import {canonicalize} from '../vendor/reuse.mjs'
import {validate} from './bounds.mjs'
import {check,hash} from './project.mjs'
import {editNames,studioNames} from './studio.mjs'
import {planUpdate} from './context.mjs'

const control=new Set(['plan_production','read_skill','select_tools','update_plan','set_goals','read_result','recall_project'])
const observe=new Set(['review_layers','review_events','growth_scenario','game_plan','search_project','live_cues','rm_guide','impact','web_read','read_attachment','project','inspect_map','live_state','knowledge','database','engine','audit','sprites','plugins',
 'verify','journey','pathfind','vault_search','vault_read','engine_compare','references',...studioNames])
const remote=new Set(['web_search','generate_picture','voice_line','inspect_picture','semantic_notes'])
const material=new Set(['generate_picture','voice_line'])
const mutable=new Set(['revise_costume','revise_picture','draft_tiles','draft_foe','draft_effects','revise_page','revise_tile','draft_actor','draft_curve','revise_event','revise_dialogue'])

export function toolPolicy(name){
 const edit=editNames.has(name)||material.has(name)
 const external=remote.has(name)||(!control.has(name)&&!observe.has(name)&&!edit)
 return {edit,external,kind:external?'effect':edit?'draft':control.has(name)?'control':'read'}
}
export function preflight(calls,defs){
 // Validate every envelope before the first plugin, paid service or playtest command.
 return calls.map(({function:f})=>{
  const def=defs.get(f.name)
  try{
   check(def,'当前工程未启用该工具。')
   check(f.arguments.length<=256000,'工具参数超长。')
   const args=JSON.parse(f.arguments)
   validate(def.parameters,args)
   return {args}
  }catch(e){
   return {error:e instanceof SyntaxError?'参数不是完整的 JSON 对象。':String(e.message)}
  }
 })
}

export function target(name,a){
 if(!a)return name
 const key=({
  draft_quest:[a.variableId],draft_link:[a.a?.mapId,a.a?.x,a.a?.y,a.b?.mapId,a.b?.x,a.b?.y],
  draft_encounter:[a.mapId,a.troopId,a.region],draft_learning:[a.classId,a.skillId],draft_battle_quest:[a.variableId],
  draft_actor:[a.actorId],draft_curve:[a.classId,a.param],
  draft_room:[a.mapId],draft_tiles:[a.mapId],draft_foe:[a.name],draft_effects:[a.mapId,a.eventId,a.page],
  revise_costume:[a.mapId,a.eventId],
  revise_picture:[a.mapId,a.eventId,a.page,a.name],
  stage_portrait:[a.mapId,a.eventId,a.page,a.slot],
  revise_tile:[a.mapId,a.x,a.y,a.layer],revise_page:[a.mapId,a.eventId,a.page],
  revise_dialogue:[a.mapId,a.eventId,a.page,a.line],
  revise_event:[a.mapId,a.eventId,a.page??1,a.line??null],
  draft_event:[a.mapId,a.x,a.y],draft_scene:[a.mapId,a.x,a.y],
  draft_document:[a.title],draft_pixel:[a.kind,a.name]
 })[name]||[a.name]
 return JSON.stringify([name,...key])
}

export function lookup(state,name,args,project){
 const rule=toolPolicy(name)
 const slot=target(name,args)
 const fp=hash(name+'\n'+canonicalize(args))
 const prior=state.done.find(x=>x[0]===fp)
 // An intervening edit may change the very field we now want to restore.
 const cached=prior&&(!mutable.has(name)||prior[2]===project.edits.length)?prior[1]:undefined
 return {...rule,slot,fp,cached}
}
export function settle(state,rule,result,project){
 if(!rule.edit)return
 state.unresolved=state.unresolved.filter(([key])=>key!==rule.slot)
 if(result.error)state.unresolved.push([rule.slot,String(result.error)])
 else if(!rule.cached){
  state.done=state.done.filter(([fp])=>fp!==rule.fp)
  state.done.push([rule.fp,result,project.edits.length])
 }
}
export function recordEvidence(state,name,result,rule,commandId,project){
 if(rule.kind==='control'||result?.error||result?.duplicate||!commandId)return
 if(['live_cues','live_quest'].includes(name)&&!result?.complete)return
 if(name==='review_scene'&&(result?.errors||result?.unknown))return
 if(name==='rgss_playtest'&&!result?.verified)return
 if(name==='trace_quest'&&(!result?.complete||result?.risks?.length))return
 if(name==='live_start'&&(!result?.controls||result.stale))return
 if(name==='live_input'&&(result?.status!=='finished'||!result.controls||result.stale))return
 if(name==='pathfind'&&!result?.points?.length)return
 if(name==='review_story'&&result?.errors>0)return
 if(name==='verify'&&result?.scan?.introduced>0)return
 if((name==='simulate_events'||name==='journey')&&!result?.complete)return
 if(name==='live_state'&&(!result?.mapId||result.stale))return
 if(name==='live_walk'&&(result?.status!=='finished'||!result?.steps?.length||result.stale))return
 state.evidence.push({id:commandId,tool:name,revision:project.edits.length})
}
export function advancePlan(s,items,project){
 const planned=planUpdate(s.plan,items)
 const pool=s.evidence.slice(s.proofCursor)
 const assigned=new Set()
 const done=planned.filter(step=>step.state==='done'&&!s.plan.some(v=>v.title===step.title&&v.state==='done'))
 for(const prior of s.plan){
  const step=items.find(i=>i.title.trim()===prior.title)
  check(step,'请保留已有计划步骤，无法继续的步骤标记 blocked。')
  if(prior.requires?.length)check(prior.requires.every(t=>step.requires?.includes(t)),'请保留已声明的验收工具。')
 }
 const receipts=[]
 for(const step of done){
  const expected=items.find(e=>e.title.trim()===step.title).requires||[]
  const receipt=pool.filter(e=>!assigned.has(e.id)&&e.revision<=project.edits.length&&
    (!['verify','live_quest','review_scene','live_cues','inspect_cell','trace_quest','event_contact','pathfind','journey','live_input','live_walk'].includes(e.tool)||e.revision===project.edits.length)&&(!expected.length||expected.includes(e.tool)))
  check(receipt.length&&expected.every(tool=>receipt.some(e=>e.tool===tool)),'步骤「'+step.title+'」缺少对应的新工具结果，请执行后再完成，或标记 blocked。')
  const used=expected.length?expected.map(t=>receipt.find(e=>e.tool===t)):receipt.slice(0,1)
  for(const e of used)assigned.add(e.id)
  receipts.push({title:step.title,tools:used})
 }
 if(done.length)s.proofCursor=s.evidence.length
 s.receipts.push(...receipts)
 return planned.map(step=>{
  const requires=items.find(i=>i.title.trim()===step.title).requires||[]
  return requires.length?{...step,requires}:step
 })
}
// Identify repeated *observations*, including A/B/A/B. Fresh results break the cycle.
// Compare whole completed rounds so ordinary batch reads do not trigger this.
export function noteRound(s,batch){
 const calls=batch.message.tool_calls
 const digest=hash(JSON.stringify(calls.map((c,i)=>{
  let args
  try{args=canonicalize(JSON.parse(c.function.arguments))}catch{args='invalid'}
  const output=batch.results[i].content
  let data
  try{data=JSON.parse(output)}catch{}
  return [c.function.name,args,data?.resultId&&data?.preview?hash(s.store[data.resultId]||data.preview):output]
 })))
 s.cycles.push(digest)
 s.cycles=s.cycles.slice(-12)
 for(let period=1;period<=4&&s.cycles.length>=period*3;period++){
  const last=s.cycles.slice(-period)
  if(last.every((v,i)=>v===s.cycles.at(i-period*2)&&v===s.cycles.at(i-period*3))){
   s.stalled=true
   return
  }
 }
}
export function initPolicy(s){
 s.cycles??=[]
 s.evidence??=[]
 s.receipts??=[]
 s.proofCursor??=0
 s.externalLog??={}

}

