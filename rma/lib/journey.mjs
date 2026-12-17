import {inside,buildMap,snapshot,attempt,confirm,dirs,describe} from './spatial.mjs'
export const uint={type:'integer',minimum:0},pos={...uint,minimum:1}
export const obj=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false})
const arr=(items,maxItems=128)=>({type:'array',items,maxItems})
export const point=obj({x:uint,y:uint,mapId:pos})
export const dir={type:'integer',enum:dirs}
export const stateSchema=obj({
 switches:arr(pos),variables:arr(obj({id:pos,value:{type:'integer'}})),actors:arr(pos),gold:uint,
 items:arr(obj({id:pos,count:uint})),selfSwitches:arr(obj({mapId:pos,eventId:pos,channel:{type:'string',enum:['A','B','C','D']}}))
},[])
export const journeyTool={name:'journey',description:'固定当前开关、变量、独立开关、队伍、持有物，寻找跨图最短步行路径。仅自动穿过直接接触传送。涉及实际任务推进用 trace_quest。',
 parameters:obj({from:point,to:point,roundTrip:{type:'boolean'},state:stateSchema},['from','to'])}
export const initial=p=>({mapId:p.system.startMapId,x:p.system.startX,y:p.system.startY,d:2})
export function direct(q){
 const list=q.page.list.filter(c=>![0,108,408].includes(c.code))
 if(list.length!==1||list[0].code!==201)return
 const [type,mapId,x,y,d]=list[0].parameters
 if(type===0)return {eventId:q.id,mapId,x,y,d}
}
const here=({mapId,x,y})=>({mapId,x,y})
export function pathTo(node){
 const chain=[]
 for(let t=node;t.prev;t=t.prev)chain.push(t)
 return chain.reverse()
}
function finish(node,mode,order,risks,visits){
 const chain=pathTo(node),legs=[]
 for(const t of chain){
  if(!legs.length||legs.at(-1).transfer)legs.push({mapId:t.prev.mapId,from:[t.prev.x,t.prev.y],moves:[]})
  const leg=legs.at(-1)
  leg.moves.push(t.input)
  leg.to=t.enter||[t.x,t.y]
  if(t.gate)leg.transfer=t.gate
 }
 return {complete:true,steps:chain.length,legs,action:mode,started:order,at:{...here(node),d:node.d},risks:[...risks],visited:visits}
}
// Search directed inputs, including blocked steps that change facing. Never assume that an
// adjacent square can be used for interaction without checking the actual facing and trigger.
export function find(p,s,start,end,{target,single=false,budget={left:120000},strict=false}={}){
 const maps=new Map(),risks=new Set(),obstacles=new Set()
 const world=id=>{
  if(!maps.has(id))maps.set(id,buildMap(p,id,s))
  return maps.get(id)
 }
 const stop=(reason,extra={})=>({complete:false,reason,risks:[...risks],obstacles:[...obstacles].slice(0,8),...extra})
 const warn=v=>{if(obstacles.size<8)obstacles.add(v)}
 const g0=world(start.mapId)
 if(!inside(g0.m,start.x,start.y))return stop('起点超出地图')
 if(!target&&!inside(world(end.mapId).m,end.x,end.y))return stop('终点超出地图')
 let goal
 if(target){
  const g=world(target.mapId)
  goal=g.all.get(target.eventId)
  if(!goal)return stop('目标事件不存在')
  if(!goal.page||!goal.valid||goal.trigger>=3)return stop(!goal.page?'无有效事件页':!goal.valid?'当前页无执行内容':'该页不接受玩家互动',{target:describe(g,goal,s)})
 }
 const q=[{...here(start),d:start.d||2}],seen=new Set()
 const identity=t=>t.mapId+'/'+t.x+'/'+t.y+(target?'/'+t.d:'')
 seen.add(identity(q[0]))
 const queued=t=>{
  const k=identity(t)
  if(!seen.has(k)){seen.add(k);q.push(t)}
 }
 const settled=new Set()
 for(let i=0;i<q.length;i++){
  if(--budget.left<0)return stop('达到路径搜索上限')
  const node=q[i],{mapId,x,y,d}=node,g=world(mapId)
  if(!settled.has(mapId)){
   settled.add(mapId)
   if(g.moving.length)risks.add('#'+mapId+' 移动事件 '+g.moving.slice(0,6).join(','))
   if(g.parallel.length)risks.add('#'+mapId+' 并行事件 '+g.parallel.slice(0,6).join(','))
   if(g.automatic.length)risks.add('#'+mapId+' 自动执行事件')
  }
  if(!target&&end.mapId===mapId&&x===end.x&&y===end.y)return finish(node,null,[],risks,i+1)
  if(target?.mapId===mapId){
   const ok=confirm(g,x,y,d)
   if(ok.hits[0]===goal&&(!target.action||target.action===ok.action)){
    if(strict&&ok.hits.length>1)return stop('同一次互动启动多个事件，需实测')
    return finish(node,ok.action,ok.hits.map(h=>h.id),risks,i+1)
   }
   if(ok.hits[0]!==goal&&ok.hits.includes(goal))warn('被事件 #'+ok.hits[0].id+' 抢先触发')
  }
  for(const input of [2,8,4,6]){
   const a=attempt(g,x,y,input),hit=a.hits[0]
   const step={mapId,x:a.x,y:a.y,d:input,input,prev:node}
   if(a.movement.pass&&g.flags&&g.cell(a.x,a.y).props&32)step.d=8
   if(hit){
    if(hit===goal&&target?.mapId===mapId&&(!target.action||target.action===a.action)){
     if(strict&&a.hits.length!==1)return stop('同时触发多个事件，需实测')
     return finish(step,a.action,a.hits.map(h=>h.id),risks,i+1)
    }
    const gate=a.hits.length===1&&direct(hit)
    if(single||!gate||!p.maps.has(gate.mapId)){
     warn('#'+mapId+' 途中触发 E'+hit.id+' P'+hit.index)
     continue
    }
    const dest=world(gate.mapId)
    if(!inside(dest.m,gate.x,gate.y)){warn('传送越界 E'+hit.id);continue}
    if(strict&&(dest.automatic.length||dest.parallel.length)){warn('传送后存在自动/并行事件，需先指定入口为步骤');continue}
    if(dest.events(gate.x,gate.y).some(t=>t.priority===1&&!t.through)){
     warn('传送落点与事件重叠');continue
    }
    queued({...step,...here(gate),d:gate.d||step.d,gate,enter:[a.x,a.y]})
   }else if(a.movement.pass)queued(step)
   else{
    const m=a.movement
    if(m.reason==='event'||m.reason==='unknown'||m.reason==='ship'||m.reason==='boat')warn('#'+mapId+' ('+m.x+','+m.y+') '+m.reason+(m.eventId?' #'+m.eventId:''))
    if(target&&m.reason!=='unknown'&&input!==d)queued(step)
   }
  }
 }
 if(goal){
  const g=world(target.mapId)
  const approaches=dirs.map(d=>{
   const a=attempt(g,goal.e.x,goal.e.y,d)
   const ok=inside(g.m,a.movement.x,a.movement.y)
   const b=ok?attempt(g,a.movement.x,a.movement.y,10-d):null
   const button=ok?confirm(g,a.movement.x,a.movement.y,10-d):null
   return {x:a.movement.x,y:a.movement.y,d:10-d,entry:b?.movement.reason||(!ok?'boundary':'pass'),
    move:b?.hits.map(t=>t.id),ok:button?.hits.map(t=>t.id)}
  })
  return stop('找不到能触发目标的站位、朝向和输入',{target:describe(g,goal,s),approaches})
 }
 return stop('未找到已知通路')
}
export function route(p,a){
 const {mapId,x,y,toX,toY}=a
 const m=p.get(mapId)
 if(!inside(m,x,y)||!inside(m,toX,toY))throw Error('起点或终点超出地图。')
 if(!p.flags(m))throw Error('缺少图块通行标记，无法验证。')
 const r=find(p,snapshot(p,a.state),{mapId,x,y},{mapId,x:toX,y:toY},{single:true})
 const points=r.complete?[[x,y]]:[]
 for(const d of r.legs?.[0]?.moves||[]){
  const [a,b]=points.at(-1)
  points.push([(a+(d===4?-1:d===6?1:0)+m.width)%m.width,(b+(d===8?-1:d===2?1:0)+m.height)%m.height])
 }
 return {...r,points,summary:r.complete?'静态路径共 '+r.steps+' 步。':r.reason,limit:'固定页状态，不穿越会触发事件的格。移动、插件和自动执行需实测。'}
}
export function journey(p,{from,to,roundTrip=false,state}){
 const s=snapshot(p,state)
 const outbound=find(p,s,from,to)
 const back=roundTrip&&outbound.complete?find(p,s,outbound.at,from):undefined
 const complete=outbound.complete&&(!roundTrip||back.complete)
 const steps=complete?outbound.steps+(back?.steps||0):undefined
 return {complete,steps,outbound,back,summary:complete?'静态'+(back?'往返':'单程')+' '+steps+' 步':(outbound.reason||'返程'+back.reason),
  limit:'以给定状态或新游戏快照为准，穿过有效页的直接接触传送。移动事件、自动执行、插件、载具需实测。'}
}
