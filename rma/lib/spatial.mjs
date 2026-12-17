// One frozen map per state revision. Walking, event activation and draw order use different rules.
export const dirs=[2,4,6,8]
export const inside=(m,x,y)=>Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0&&x<m.width&&y<m.height
export const key=(mid,id,ch)=>mid+'/'+id+'/'+ch
export function snapshot(p,a={}){
 return {switches:new Set(a.switches||[]),vars:Object.fromEntries((a.variables||[]).map(o=>[o.id,o.value])),
  locals:new Set((a.selfSwitches||[]).map(o=>key(o.mapId,o.eventId,o.channel))),actors:new Set(a.actors??p.system.partyMembers??[]),
  items:new Map((a.items||[]).map(o=>[o.id,o.count])),gold:a.gold||0,erased:new Set()}
}
export function conditions(c={},s,mid,id){
 const miss=[]
 for(const k of ['switch1','switch2'])if(c[k+'Valid']&&!s.switches.has(c[k+'Id']))miss.push('S['+c[k+'Id']+']=OFF')
 if(c.variableValid&&(s.vars[c.variableId]??0)<c.variableValue)miss.push('V['+c.variableId+']='+(s.vars[c.variableId]??0)+' < '+c.variableValue)
 if(c.selfSwitchValid&&!s.locals.has(key(mid,id,c.selfSwitchCh)))miss.push('Self '+c.selfSwitchCh+'=OFF')
 if(c.actorValid&&!s.actors.has(c.actorId))miss.push('Actor #'+c.actorId+' absent')
 if(c.itemValid&&!(s.items.get(c.itemId)>0))miss.push('Item #'+c.itemId+' absent')
 return miss
}
export function selectPage(e,s,mid){
 if(s.erased.has(mid+'/'+e.id))return 0
 for(let j=e.pages.length-1;j>=0;j--)if(!conditions(e.pages[j].conditions,s,mid,e.id).length)return j+1
 return 0
}
export function adjacent(m,x,y,d){
 x+=d===4?-1:d===6?1:0;y+=d===8?-1:d===2?1:0
 if(m.scrollType&2)x=(x+m.width)%m.width
 if(m.scrollType&1)y=(y+m.height)%m.height
 return [x,y]
}
function tileList(m,x,y){
 const i=y*m.width+x,n=m.width*m.height
 if(m.rgss)return [m.data[i+2*n],m.data[i+n],m.data[i]]
 return [m.data[i+3*n],m.data[i+2*n],m.data[i+n],m.data[i]]
}
function tileFlag(flags,id){
 // An absent flags array is not the same as an all-star stack.
 if(!flags||!Number.isInteger(id)||!Number.isInteger(flags[id]))return null
 return flags[id]
}
function xpMask(stack){
 let mask=0
 for(const f of stack){
  if(f===null)return null
  mask|=f&15
  if(!(f&16)||mask===15)break
 }
 return mask
}
export function passage(m,flags,x,y,d){
 if(!inside(m,x,y)||!dirs.includes(d)||!flags)return null
 if(m.rgss==='XP')return can(xpMask(tileList(m,x,y).map(t=>tileFlag(flags,t))),d)
 for(const id of tileList(m,x,y)){
  const f=tileFlag(flags,id)
  if(f===null)return null
  if(!(f&16))return !(f&(1<<(d/2-1)))
 }
 return false
}
export function buildMap(p,id,state){
 const m=p.get(id),flags=p.flags(m),at=new Map(),all=new Map(),moving=[],automatic=[],parallel=[],boats=new Map()
 for(const e of m.events){
  if(!e)continue
  const index=selectPage(e,state,id),page=e.pages[index-1]
  const q={e,page,index,id:e.id,priority:page?.priorityType,trigger:page?.trigger,through:page?.through??true,
   tile:page?.image?.tileId||0,valid:page?.list?.length>1}
  all.set(e.id,q)
  if(!page)continue
  const i=e.y*m.width+e.x
  if(!at.has(i))at.set(i,[])
  at.get(i).push(q)
  if(page.moveType>0)moving.push(e.id)
  if(q.valid&&q.trigger===3)automatic.push(q)
  if(q.valid&&q.trigger===4)parallel.push(e.id)
 }
 for(const type of ['boat','ship','airship']){
  const v=p.system[type]
  if(v?.startMapId===id&&inside(m,v.startX,v.startY))boats.set(v.startY*m.width+v.startX,type)
 }
 const events=(x,y)=>inside(m,x,y)?at.get(y*m.width+x)||[]:[]
 const vehicle=(x,y)=>inside(m,x,y)?boats.get(y*m.width+x):undefined
 const cell=(x,y)=>{
  if(!inside(m,x,y))return null
  const tiles=tileList(m,x,y),stack=[]
  const row=(tileId,source)=>({tileId,...source,flag:tileFlag(flags,tileId)})
  for(const q of events(x,y))if(!q.through&&q.priority===0&&q.tile>0)stack.push(row(q.tile,{eventId:q.id}))
  const layers=tiles.map((t,i)=>row(t,{layer:tiles.length-1-i}))
  stack.push(...layers)
  const first=stack.find(t=>t.flag===null||!(t.flag&16))
  const mask=m.rgss==='XP'?xpMask(stack.map(t=>t.flag)):!first?15:first.flag===null?null:first.flag&15
  const props=layers.reduce((a,t)=>a|(t.flag||0),0)
  return {mask,first,stack,layers,props}
 }
 const mask=(x,y)=>{
  if(!inside(m,x,y)||!flags)return null
  if(m.rgss==='XP')return cell(x,y).mask
  for(const q of events(x,y))if(!q.through&&q.priority===0&&q.tile>0){
   const f=tileFlag(flags,q.tile)
   if(f===null)return null
   if(!(f&16))return f&15
  }
  for(const tile of tileList(m,x,y)){
   const f=tileFlag(flags,tile)
   if(f===null)return null
   if(!(f&16))return f&15
  }
  return 15
 }
 const counter=(x,y)=>inside(m,x,y)&&tileList(m,x,y).some(t=>flags?.[t]&128)
 return {m,id,at,all,flags,moving,parallel,automatic,vehicle,events,cell,mask,counter}
}
export const can=(mask,d)=>mask===null?null:!(mask&(1<<(d/2-1)))
export function edge(g,x,y,d,actor){
 const [nx,ny]=adjacent(g.m,x,y,d)
 const result={d,x:nx,y:ny,pass:false}
 if(!inside(g.m,nx,ny)){result.reason='boundary';return result}
 if(actor?.through){result.pass=true;return result}
 const out=can(g.mask(x,y),d),into=can(g.mask(nx,ny),10-d)
 result.exit=out;result.enter=into
 if(!out||!into){result.reason=out===false?'exit':into===false?'entry':'unknown';return result}
 const occupied=g.events(nx,ny).find(e=>!e.through&&(actor||e.priority===1))
 if(occupied){result.reason='event';result.eventId=occupied.id;return result}
 const v=g.vehicle(nx,ny)
 if(v&&v!=='airship'){result.reason=v;return result}
 result.pass=true
 return result
}
const starting=(g,x,y,triggers,normal)=>g.events(x,y).filter(q=>q.valid&&triggers.includes(q.trigger)&&(q.priority===1)===normal)
export function attempt(g,x,y,d){
 const movement=edge(g,x,y,d)
 const {pass}=movement
 const hits=starting(g,movement.x,movement.y,[1,2],!pass)
 return {x:pass?movement.x:x,y:pass?movement.y:y,d,movement,hits,action:pass?'step':'bump'}
}
export function confirm(g,x,y,d){
 const [fx,fy]=adjacent(g.m,x,y,d),v=g.vehicle(fx,fy)
 if(g.vehicle(x,y)==='airship'||v==='boat'||v==='ship')return {action:'board',hits:[]}
 let hits=starting(g,x,y,[0],false)
 if(hits.length)return {action:'here',hits}
 hits=starting(g,fx,fy,[0,1,2],true)
 if(!hits.length&&g.counter(fx,fy)){
  const [tx,ty]=adjacent(g.m,fx,fy,d)
  return {action:'counter',hits:starting(g,tx,ty,[0,1,2],true)}
 }
 return {action:'front',hits}
}
export function eventMove(g,q,d,hero){
 const move=edge(g,q.e.x,q.e.y,d,q)
 const contact=hero.x===move.x&&hero.y===move.y
 if(!q.through&&contact&&q.priority===1&&move.pass){move.pass=false;move.reason='player'}
 return {move,starts:!!(!move.pass&&contact&&q.priority===1&&q.trigger===2&&q.valid)}
}
export function describe(g,q,state){
 return {eventId:q.id,name:q.e.name,x:q.e.x,y:q.e.y,page:q.index,trigger:q.trigger,priority:q.priority,
  z:q.index?q.priority*2+1:null,through:q.through,blocks:q.priority===1&&!q.through,commands:q.valid,
  tileId:q.tile,moveType:q.page?.moveType,
  pages:q.e.pages.map((p,j)=>({page:j+1,active:j+1===q.index,missing:conditions(p.conditions,state,g.id,q.id)}))}
}
const ids=qs=>qs.map(q=>q.id)
export function inspectCell(p,a){
 const {mapId,x,y}=a,s=snapshot(p,a.state),g=buildMap(p,mapId,s)
 if(!inside(g.m,x,y))throw Error('坐标超出地图。')
 const {m}=g,{stack,layers,first,mask,props}=g.cell(x,y)
 const i=y*m.width+x,n=m.width*m.height
 const events=[...g.all.values()].filter(q=>q.e.x===x&&q.e.y===y).map(q=>describe(g,q,s))
 const directions=dirs.map(d=>{
  const step=attempt(g,x,y,d),ok=confirm(g,x,y,d)
  const from=inside(m,step.movement.x,step.movement.y)?attempt(g,step.movement.x,step.movement.y,10-d):null
  const src=from?g.cell(step.movement.x,step.movement.y):null
  return {...step.movement,atDestination:src?.first??null,move:step.action,started:ids(step.hits),
   ok:ok.action,buttons:ids(ok.hits),inbound:from&&{pass:from.movement.pass,action:from.action,started:ids(from.hits)}}
 })
 const draw=layers.slice().reverse().filter(t=>t.tileId>0).map(t=>({...t,z:t.flag===null?null:t.flag&16?4:0}))
 const parallax=m.parallaxName||''
 return {summary:'#'+mapId+' ('+x+','+y+') · '+(first?(first.eventId?'事件 #'+first.eventId:'L'+first.layer)+' 图块 '+first.tileId:'全星标')+
  ' · '+(mask===null?'标记缺失':directions.filter(d=>d.pass).length+' 个可走方向')+' · '+events.length+' 个事件',
  mapId,x,y,mask,first:first??null,stack,draw,shadow:m.data[4*n+i]&15,region:m.data[5*n+i],
  counter:!!(props&128),ladder:!!(props&32),bush:!!(props&64),damage:!!(props&256),
  terrain:layers.map(t=>(t.flag||0)>>12).find(t=>t>0)||0,parallax,vehicle:g.vehicle(x,y),
  events,directions,autorun:ids(g.automatic),parallel:g.parallel,moving:g.moving,
  order:'底图 z0 → 下层事件 z1 → 人物 z3 → 星标 z4 → 上层事件 z5。同 z 按屏幕 y 再按 spriteId。',
  limit:'步行快照。方向从本格出发，inbound 从相邻格进入。动作键按朝向试算。画面透明度和插件需实测。'}
}
