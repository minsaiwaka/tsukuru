import {snapshot,buildMap,key,inside} from './spatial.mjs'
import {find,initial} from './journey.mjs'

function expect(value,why){if(!value)throw Error(why)}
function test(s,c,mid,eid){
 const [k,id,b,n,op]=c
 if(k===0)return s.switches.has(id)===(b===0)
 if(k===1){
  const a=s.vars[id]??0,v=b===0?n:s.vars[n]??0
  expect(b===0||b===1,'条件操作数未知')
  expect(op>=0&&op<=5,'未知比较符')
  return [a===v,a>=v,a<=v,a>v,a<v,a!==v][op]
 }
 if(k===2)return s.locals.has(key(mid,eid,id))===(b===0)
 if(k===4&&b===0)return s.actors.has(id)
 if(k===7&&[0,1,2].includes(b))return [s.gold>=id,s.gold<=id,s.gold<id][b]
 if(k===8)return (s.items.get(id)||0)>0
 throw Error('条件分歧 '+k+' 需实测')
}
function change(s,c,mid,eid){
 const x=c.parameters,[a,b,op,t,v]=x
 switch(c.code){
  case 121:case 122:{
   expect(Number.isInteger(a)&&Number.isInteger(b)&&a>0&&a<=b&&b-a<=500,'编号范围不支持')
   if(c.code===121){
    for(let k=a;k<=b;k++)op===0?s.switches.add(k):s.switches.delete(k)
    return
   }
   expect(t===0||t===1,'变量操作数需实测')
   const n=t===0?v:s.vars[v]??0
   for(let k=a;k<=b;k++){
    const old=s.vars[k]??0
    const next=Math.floor([n,old+n,old-n,old*n,old/n,old%n][op])
    expect(Number.isSafeInteger(next),'变量运算结果超限')
    s.vars[k]=next
   }
   return
  }
  case 123:{
   expect(eid>0,'独立开关缺少事件上下文')
   const k=key(mid,eid,a)
   b===0?s.locals.add(k):s.locals.delete(k)
   return
  }
  case 125:case 126:{
   const [type,source,id]=c.code===125?x:x.slice(1)
   expect(source===0||source===1,'数量操作数需实测')
   const delta=(type===0?1:-1)*(source===0?id:s.vars[id]??0)
   expect(Number.isSafeInteger(delta),'道具或金币数量异常')
   if(c.code===125)s.gold=Math.min(99999999,Math.max(0,s.gold+delta))
   else s.items.set(a,Math.min(99,Math.max(0,(s.items.get(a)||0)+delta)))
   return
  }
  case 129:b===0?s.actors.add(a):s.actors.delete(a);return
  default:throw Error('指令 '+c.code+' 需实测')
 }
}
function execute(p,s,ctx,row,step,list,depth=0){
 expect(depth<=6,'公共事件嵌套过深')
 const branches=new Map(),mid=row.mapId,eid=row.eventId||0
 for(const [k,c] of list.entries()){
  const {code,parameters:x,indent:i=0}=c
  if(--ctx.instructions<0)throw Error('超过指令预算')
  if(code===0&&i===0)break
  if([...branches].some(([j,b])=>j<i&&!b.on))continue
  try{
   if([0,101,401,108,408,212,213,221,222,223,224,225,230,231,232,233,234,235,241,242,243,244,245,246,249,250,251,261].includes(code))continue
   if(code===111)branches.set(i,{kind:'if',on:test(s,x,mid,eid)})
   else if(code===411){
    const b=branches.get(i)
    expect(b?.kind==='if','分歧缺失');b.on=!b.on
   }else if(code===102){
    const pick=step.choices?.[ctx.pick++]
    expect(Number.isInteger(pick)&&pick>=0&&pick<x[0].length,'需要明确选择项，从 0 开始')
    branches.set(i,{kind:'choice',pick,on:false})
   }else if(code===402||code===403){
    const b=branches.get(i);expect(b?.kind==='choice','选择分支异常')
    b.on=code===402&&b.pick===x[0]
   }else if(code===301){
    const outcome=step.outcome
    expect(!row.battle&&x[0]===0&&p.db.Troops?.[x[1]],'敌群不存在、动态指定或同一步有多场战斗')
    expect(['win','lose','escape'].includes(outcome)&&!(outcome==='escape'&&!x[2]||outcome==='lose'&&!x[3]),'需指定有效战斗结果')
    const selection={win:601,escape:602,lose:603}[outcome]
    branches.set(i,{kind:'battle',selection,on:false})
    row.battle={outcome,troopId:x[1],assumed:true}
   }else if([601,602,603].includes(code)){
    const b=branches.get(i);expect(b?.kind==='battle','战斗分支异常');b.on=code===b.selection
   }else if([412,404,604].includes(code)){
    expect(branches.get(i)?.kind===({412:'if',404:'choice',604:'battle'})[code],'分支结束不匹配')
    branches.delete(i)
   }else if(code===314)row.recover=true
   else if(code===117){
    const common=p.common?.[x[0]]
    expect(common?.list,'公共事件缺失')
    execute(p,s,ctx,row,step,common.list,depth+1)
   }else if(code===201){
    expect(x[0]===0||x[0]===1,'传送指令格式错误')
    const [mapId,xx,yy]=x.slice(1,4).map(n=>x[0]===0?n:s.vars[n]??0)
    expect(inside(p.get(mapId),xx,yy),'落点越界')
    if(ctx.player.mapId!==mapId)s.erased.clear()
    ctx.player={mapId,x:xx,y:yy,d:x[4]||ctx.player.d}
    row.transfer={...ctx.player}
   }else if(code===214)s.erased.add(mid+'/'+eid)
   else if(code===115)return
   else change(s,c,mid,eid)
  }catch(error){throw Error('L'+(k+1)+' '+error.message)}
 }
 expect(!branches.size,'未闭合分支')
}
function summary(s){
 return {variables:s.vars,switches:[...s.switches],selfSwitches:[...s.locals],items:Object.fromEntries(s.items),actors:[...s.actors],gold:s.gold}
}
export function traceQuest(p,{from,direction,state,steps}){
 const s=snapshot(p,state),gold=s.gold,rows=[],risks=new Set()
 const ctx={player:{...(from||initial(p)),d:direction??2},instructions:24000,pick:0}
 const budget={left:220000}
 let failed,focus,done=0
 function run(q,action,step={},route){
  const row={mapId:ctx.player.mapId,eventId:q.id,page:q.index,action,route}
  if(q.common)row.commonId=q.common
  rows.push(row)
  ctx.pick=0
  execute(p,s,ctx,row,step,q.page.list)
  expect(!step.outcome||row.battle,'预期的战斗没有发生')
  expect(!step.choices||ctx.pick===step.choices.length,'选择项数不匹配')
  row.after={...ctx.player,gold:s.gold,variables:{...s.vars}}
 }
 function drain(){
  for(let n=0;n<20;n++){
   const g=buildMap(p,ctx.player.mapId,s)
   expect(inside(g.m,ctx.player.x,ctx.player.y),'玩家坐标越界')
   if(g.moving.length)risks.add('移动事件使用初始位置 #'+g.id)
   expect(!g.parallel.length&&!p.common?.some(c=>c?.trigger===2&&s.switches.has(c.switchId)),'活动并行事件需实测')
   const autorun=g.automatic[0]
   const common=p.common?.find(c=>c?.trigger===1&&s.switches.has(c.switchId))
   if(autorun)run(autorun,'autorun')
   else if(common)run({common:common.id,page:common},'common')
   else return
  }
  throw Error('自动执行未交还控制权，检查结束条件')
 }
 let stop=''
 try{
  drain()
  for(const step of steps){
   focus=step
   const path=find(p,s,ctx.player,null,{target:step,strict:true,budget})
   if(!path.complete){failed=path;throw Error(path.reason)}
   for(const v of path.risks)risks.add(v)
   if(path.legs.some(leg=>leg.transfer&&leg.transfer.mapId!==leg.mapId))s.erased.clear()
   ctx.player=path.at
   const g=buildMap(p,step.mapId,s),q=g.all.get(step.eventId)
   expect(!step.page||q.index===step.page,'实际 P'+q.index+'，预期 P'+step.page)
   expect(!step.action||path.action===step.action,'实际触发方式为 '+path.action)
   run(q,path.action,step,path)
   drain()
   if(step.expectedGold!=null)expect(s.gold===step.expectedGold,'金币实得 '+s.gold+'，预期 '+step.expectedGold)
   for(const {id,value} of step.expect||[])expect((s.vars[id]??0)===value,'V['+id+'] 实得 '+(s.vars[id]??0)+'，预期 '+value)
   done++
  }
 }catch(e){stop=(focus?'#'+focus.mapId+' E'+focus.eventId+' · ':'')+e.message}
 const complete=!stop
 return {complete,stop,summary:'站位触发 '+done+'/'+steps.length+(stop?' · '+stop:' · 金币变化 '+(s.gold-gold)),
  failed,done,at:ctx.player,goldDelta:s.gold-gold,...summary(s),risks:[...risks],steps:rows,
  limit:'静态步行输入推演。战斗结果为指定分支，不结算战利品。插件、运行时移动、遭遇和时序需实测。'}
}
export function proveQuest(p,{giver:g,target:t,gold,variableId:id,battle}){
 const step=(v,page,ref,extra={})=>({...ref,page,expect:[{id,value:v}],...extra})
 const steps=[step(1,1,g),step(1,2,g)]
 if(battle)steps.push(step(1,2,t,{outcome:'lose'}),step(1,2,t,{outcome:'escape'}))
 steps.push(step(2,battle?2:1,t,battle?{outcome:'win'}:{}),step(3,3,g,{expectedGold:gold}),step(3,4,g,{expectedGold:gold}))
 const r=traceQuest(p,{steps})
 return {complete:r.complete,summary:r.summary,stop:r.stop,risks:r.risks,steps,failed:r.failed,actions:r.steps.map(t=>[t.mapId,t.eventId,t.page,t.action])}
}
