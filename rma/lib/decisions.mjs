// Decide from successful tool receipts and the current project, not the model's final prose.
import {evaluateGoals} from './goals.mjs'
import {editNames} from './studio.mjs'
import {clip} from './context.mjs'
const evidenceTools=new Set(['review_layers','review_events','growth_scenario','search_project','rgss_playtest',...editNames,'review_scene','live_cues','inspect_cell','trace_quest','event_contact','live_input','live_quest','live_start','review_story','review_game','impact','audit','simulate_events','references','sprites','plugins','balance_report','journey','pathfind','live_walk','verify','inspect_map','actor_stats','music_audit','engine_compare'])
export function remaining(p,s){
 const goals=evaluateGoals(p,s)
 const current=s.assignment
 const successful=[...new Set(s.evidence.filter(r=>!['review_layers','review_events','growth_scenario','search_project','rgss_playtest','verify','review_scene','live_cues','inspect_cell','trace_quest','event_contact','live_input','live_quest','live_start','review_story','review_game','journey','simulate_events','pathfind','actor_stats','balance_report'].includes(r.tool)||r.revision===p.edits.length).map(r=>r.tool))]
 const missing=(current?.requires||[]).filter(name=>!successful.includes(name))
 const issues=Object.values(s.playStatus||{}).filter(Boolean)
 if(current){
  if(missing.length)issues.push('缺少验收工具 '+missing.join(', '))
  if(!current.requires.length&&!successful.some(t=>editNames.has(t))&&!goals.total)issues.push('缺少制作结果或明确的验收目标')
  if(!successful.some(t=>evidenceTools.has(t)))issues.push('没有新工具证据')
  if(current.requires.some(t=>editNames.has(t))&&p.edits.length===s.before)issues.push('没有新改动')
  if(current.changed?.length&&!successful.some(t=>['impact','inspect_map','actor_stats','sprites','references','audit'].includes(t)))issues.push('先核对外部改动 '+current.changed.join(', '))
 }
 for(const c of goals.checks)if(!c.met)issues.push('未达到 '+clip(JSON.stringify(c.goal),225))
 if(s.invalidBatch)issues.push(s.invalidBatch)
 if(s.goalError)issues.push('验收目标登记失败')
 if(s.unresolved.length)issues.push(...s.unresolved.map(r=>r[1]))
 if(s.planError||s.plan.some(t=>t.state!=='done'))issues.push('当前计划仍有未完成步骤')
 return {issues:[...new Set(issues)].slice(0,8),successful,goals}
}
export function decision(project,s,reply){
 const {issues,successful,goals}=remaining(project,s)
 const waiting=reply.startsWith('[NEED_INPUT]')||s.plan.some(x=>x.state==='blocked')
 const blockers=issues.join(' / ')
 const previous=s.repair||[]
 const repair=!!s.assignment&&!waiting&&!s.stalled&&issues.length&&previous.length<2&&!previous.includes(blockers)
 const action=waiting?'wait':!issues.length?'accept':repair?'repair':'hold'
 return {action,issues,successful,met:goals.met,total:goals.total}
}
export function correction(s,choice){
 s.repair??=[]
 s.repair.push(choice.issues.join(' / '))
 s.guidance={missing:choice.issues,attempt:s.repair.length,
 instruction:'只修复这次验收未通过的项目。先检查已有草稿，不能改目标、重复已完成的写入、付费或试玩动作。无法继续时说明原因，需用户输入时使用 [NEED_INPUT]。'}
}
