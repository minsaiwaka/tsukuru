import {pageText} from './dialogue.mjs'
// Postconditions are evaluated on the current in-memory project, never on assistant text.
// All IDs and event page/command positions are 1-based. Coordinates are 0-based.
import {check} from './project.mjs'
import {attributes} from './studio.mjs'

const id={type:'integer',minimum:1},coord={type:'integer',minimum:0}
const str={type:'string',minLength:1,maxLength:300}
const schemas={
 transfer:{mapId:id,eventId:id,page:id,line:id,toMap:id,toX:coord,toY:coord},
 story:{mapId:id,eventId:id,page:id,phrase:str,present:{type:'boolean'}},
 dialogue:{mapId:id,eventId:id,page:id,line:id,text:str},
 event:{mapId:id,x:coord,y:coord,name:str},
 actor:{actorId:id,name:str},
 learning:{classId:id,skillId:id,level:{...id,maximum:99}},
 encounter:{mapId:id,troopId:id,region:{...coord,maximum:255},weight:{...id,maximum:100}},
 stat:{classId:id,param:{type:'string',enum:attributes},level:{...id,maximum:99},value:coord},
 file:{file:str}
}
export const goalTool={
 name:'set_goals',
 description:'多步修改前一次性登记可实测目标，结束时逐项核对工程草稿。transfer 需 mapId/eventId/page/line/toMap/toX/toY，story 需 mapId/eventId/page/phrase/present 检查剧情词句，dialogue 需 mapId/eventId/page/line/text（401 整行），event 需 mapId/x/y/name，actor 需 actorId/name，stat 需 classId/param/level/value，learning 需 classId/skillId/level，encounter 需 mapId/troopId/region/weight，file 需新草稿的相对路径 file。行和页从 1 开始。只登记已知、确定的目标。',
 parameters:{type:'object',properties:{goals:{type:'array',minItems:1,maxItems:24,items:{
  type:'object',properties:{kind:{type:'string',enum:Object.keys(schemas)},...Object.assign({},...Object.values(schemas))},
  required:['kind'],additionalProperties:false
 }}},required:['goals'],additionalProperties:false}
}

export function defineGoals(state,project,goals){
 check(!state.goals?.length&&project.edits.length===state.before,'只能在本轮改动前登记一次目标。')
 const unique=new Set()
 for(const g of goals){
  const required=Object.keys(schemas[g.kind])
  check(required.every(k=>Object.hasOwn(g,k))&&Object.keys(g).length===required.length+1,g.kind+' 需要 '+required.join(', '))
  if(g.kind==='file')check(/^(?:(?:img|audio|js)\/[^\\:]+|Tsukuru_[^\\/:]+\.md)$/.test(g.file)&&!g.file.split('/').some(s=>!s||s==='.'||s==='..'),'目标应为新文件的相对路径。')
  const key=JSON.stringify([g.kind,g.phrase,g.mapId,g.eventId,g.page,g.line,g.actorId,g.classId,g.param,g.skillId,g.troopId,g.region,g.kind==="learning"?null:g.level,g.x,g.y,g.file])
  check(!unique.has(key),'同一目标重复或冲突。')
  unique.add(key)
 }
 state.goals=structuredClone(goals)
 return evaluateGoals(project,state)
}

function match(p,g,before){
 if(g.kind==='story'){const t=pageText(p,g);return t!==null&&t.includes(g.phrase)===g.present}
 if(g.kind==='file'){
  const files=p.edits.slice(before).flatMap(e=>e.files||[e.file])
  return files.includes(g.file)&&(p.extra.has(g.file)||g.file==='js/plugins/TsukuruHUD.js'&&p.hud)
 }
 if(g.kind==='actor')return p.db.Actors?.[g.actorId]?.name===g.name
 if(g.kind==='stat')return p.db.Classes?.[g.classId]?.params?.[attributes.indexOf(g.param)]?.[g.level]===g.value
 const map=p.maps.get(g.mapId)
 if(g.kind==='learning')return !!p.db.Classes?.[g.classId]?.learnings?.some(r=>r.skillId===g.skillId&&r.level===g.level)
 if(g.kind==='encounter')return !!map?.encounterList?.some(t=>t.troopId===g.troopId&&t.weight===g.weight&&(g.region?t.regionSet.includes(g.region):!t.regionSet.length))
 if(g.kind==='event')return !!map?.events.some(e=>e?.x===g.x&&e.y===g.y&&e.name===g.name)
 const cmd=map?.events[g.eventId]?.pages[g.page-1]?.list[g.line-1]
 if(g.kind==='dialogue')return cmd?.code===401&&cmd.parameters[0]===g.text
 if(g.kind==='transfer'){
  const target=p.maps.get(g.toMap)
  return cmd?.code===201&&!!target&&g.toX<target.width&&g.toY<target.height&&
    [0,g.toMap,g.toX,g.toY].every((n,i)=>cmd.parameters[i]===n)
 }
 return false
}

export function evaluateGoals(project,state){
 const checks=(state.goals||[]).map(g=>({goal:g,met:match(project,g,state.before)}))
 return {met:checks.filter(c=>c.met).length,total:checks.length,checks}
}
