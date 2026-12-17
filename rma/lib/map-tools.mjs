import {randomUUID} from 'node:crypto'
import {point,stateSchema,obj,pos,uint,dir} from './journey.mjs'
import {traceQuest} from './quest-run.mjs'
import {snapshot,buildMap,inspectCell,eventMove,inside} from './spatial.mjs'
const choose=(...values)=>({type:typeof values[0]==='number'?'integer':'string',enum:values})
const step=obj({mapId:pos,eventId:pos,page:pos,outcome:choose('win','escape','lose'),action:choose('step','bump','front','here','counter'),
 choices:{type:'array',items:uint,maxItems:12},expect:stateSchema.properties.variables,expectedGold:uint},['mapId','eventId'])
const settings=obj({trigger:choose(0,1,2,3,4),priorityType:choose(0,1,2),through:{type:'boolean'}})
const ref={mapId:pos,eventId:pos,page:pos}
const tool=(name,description,parameters)=>({name,description,parameters})
export const mapTools=[
 tool('inspect_cell','按当前或假设状态查格子的通行判定栈、图层绘制、区域、事件生效页与未满足的条件。directions 按上下左右编号返回走动和确定键触发列表。',obj({...point.properties,state:stateSchema},['mapId','x','y'])),
 tool('trace_quest','按真实站位推演事件顺序。默认从开局，自动执行先结算，路径包含朝向、撞击和柜台。steps 按顺序列要触发的事件，可校验页码、变量、金币，战斗需指定 outcome，选项从 0 开始。',obj({from:point,direction:dir,state:stateSchema,steps:{type:'array',minItems:1,maxItems:24,items:step}},['steps'])),
 tool('event_contact','给定玩家站位，预测事件主动朝指定方向移动是否撞到玩家并触发。',obj({mapId:pos,eventId:pos,x:uint,y:uint,direction:dir,state:stateSchema},['mapId','eventId','x','y','direction'])),
 tool('revise_page','仅修改指定事件页的触发、优先级及穿透，必须同时提供原值和新值。trigger 为 0 确认 1 玩家接触 2 事件接触 3 自动 4 并行，priorityType 为 0 下 1 同层 2 上。',obj({...ref,before:settings,after:settings})),
 tool('revise_tile','仅替换一个坐标、一个数据层的图块。必须提供旧 ID。0–3 需使用当前图块组的现有 ID，4 为阴影 0–15，5 为区域 0–255。',obj({...point.properties,layer:choose(0,1,2,3,4,5),before:uint,after:uint}))
]
export const runtimeTools=[
 tool('live_start','用户要求实测时启动本机 MV 的隔离工程副本。editor 模式从 RPGMV.exe 进入试玩，runtime 模式直接启动本机 Game.exe。等待引擎返回。',obj({mode:choose('editor','runtime')})),
 tool('live_input','操控本次 MV 试玩。new_game 在标题启动，ok 确认，advance 仅推进对白直到选择、行动或地图空闲，select 按当前 window 名和 index（从 0）或 symbol 操作。probe 指定 x,y 查询实机碰撞。close 仅关闭受控副本。',obj({action:choose('new_game','ok','cancel','advance','select','probe','close'),x:uint,y:uint,window:{type:'string',maxLength:64},symbol:{type:'string',maxLength:64},index:uint},['action']))
]
const guard=(v,s)=>{if(!v)throw Error(s)}
export function mapAction(p,tool,a){
 if(tool==='trace_quest')return traceQuest(p,a)
 if(tool==='inspect_cell')return inspectCell(p,a)
 const m=p.get(a.mapId)
 const edit={file:p.mapFile(a.mapId),modified:true,x:a.x,y:a.y}
 if(tool==='event_contact'){
  const g=buildMap(p,a.mapId,snapshot(p,a.state)),q=g.all.get(a.eventId)
  guard(q?.page&&inside(m,a.x,a.y),'事件页未激活或玩家位置无效。')
  const r=eventMove(g,q,a.direction,a)
  return {...r,summary:r.starts?'事件主动接触玩家并启动':'不会启动事件接触'}
 }
 if(tool==='revise_page'){
  const e=structuredClone(m.events[a.eventId]),page=e?.pages[a.page-1]
  guard(page&&e.id===a.eventId,'事件或页码无效。')
  guard(['priorityType','through','trigger'].every(k=>page[k]===a.before[k]),'原始页设置已变化。')
  guard(Object.keys(a.after).some(k=>page[k]!==a.after[k]),'页设置未变化。')
  if(p.version==='XP'&&a.after.priorityType!=null)guard(a.after.priorityType===2||a.after.priorityType===(page.image?.characterName?1:0),'XP derives priority from its graphic.')
  Object.assign(page,a.after)
  const events=m.events.slice();events[a.eventId]=e
  p.maps.set(a.mapId,{...m,events})
  Object.assign(edit,{page:a.page,eventId:e.id,name:e.name,x:e.x,y:e.y,summary:'P'+a.page+' · 触发 '+page.trigger+' · 优先级 '+page.priorityType+' · 穿透 '+page.through})
 }else{
  guard(tool==='revise_tile'&&inside(m,a.x,a.y),'坐标越界。')
  if(p.legacy)guard(a.layer<3||p.version==='VXAce'&&a.layer>=4,'Unsupported RGSS layer.')
  const index=(a.layer*m.height+a.y)*m.width+a.x
  guard(m.data[index]===a.before&&a.before!==a.after,'图块旧值不符或未变化。')
  if(a.layer<4){
   guard(Number.isInteger(p.flags(m)?.[a.after])&&a.after<8192,'图块标记缺失或 ID 越界。')
   guard(p.legacy||a.after===0||[...p.maps.values()].some(t=>t.tilesetId===m.tilesetId&&t.data.indexOf(a.after)>=0&&t.data.indexOf(a.after)<4*t.width*t.height),'仅可引用此图块组已使用的图块。')
  }else guard(a.after<=(a.layer===4?15:255),'阴影或区域值超出范围。')
  const data=m.data.slice();data[index]=a.after
  p.maps.set(a.mapId,{...m,data})
  if(p.painted?.has(a.mapId))p.painted=new Map(p.painted).set(a.mapId,new Map(p.painted.get(a.mapId)).set(index,a.after))
  Object.assign(edit,{cell:index,layer:a.layer,before:a.before,after:a.after,name:'L'+a.layer,
   summary:'('+a.x+','+a.y+') L'+a.layer+' · '+a.before+' → '+a.after})
 }
 p.rev=randomUUID();p.focus=a.mapId;p.route=null;p.edits.push(edit)
 return edit
}
