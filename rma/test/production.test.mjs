import test from 'node:test'
import assert from 'node:assert/strict'
import {Project} from '../lib/project.mjs'
import {production,normalizePlan} from '../lib/production.mjs'
import {startJob,finishPair,recoverable} from '../lib/job.mjs'
import {impact,projectSignals} from '../lib/impact.mjs'
import {decision,correction} from '../lib/decisions.mjs'
import {captureProof,drift,memoryView} from '../lib/ledger.mjs'
import {journey} from '../lib/journey.mjs'
import {newTurn} from '../lib/turn.mjs'
import {initPolicy} from '../lib/policy.mjs'

const proposal={objective:'邮局',stages:[{title:'核对工程',requires:['audit']},{title:'检索变量',requires:['impact']}]}
function setup(){
 const p=new Project(),files=new Map()
 const plan=production((k,d)=>structuredClone(files.get(k)||d),(k,v)=>files.set(k,structuredClone(v)))
 const view=()=>plan.view(p,'A')
 const change=(operation,args={})=>plan.change(p,'A',{operation,revision:view().revision,...args})
 change('create',{...proposal,limit:3})
 return {p,view,plan,change}
}
test('plan validation rejects duplicated milestones, invalid tools and request limits',()=>{
 const {change,view}=setup()
 assert.throws(()=>normalizePlan({...proposal,stages:[proposal.stages[0],proposal.stages[0]]}))
 assert.throws(()=>normalizePlan({objective:'x',stages:[{title:'x',requires:['unavailable']}]}))
 for(const limit of [0,3.5,37,'2'])assert.throws(()=>change('edit',{...proposal,limit}))
 assert.equal(view().limit,3)
})
test('goal phases, stale writes and archival survive serialized storage',()=>{
 const {plan,p,change,view}=setup(),v=view()
 assert.equal(plan.prepare(p,'A','继续').assignment.limit,3)
 assert.equal(plan.prepare(p,'A','角色的称呼').assignment,undefined)
 change('pause')
 assert.throws(()=>plan.prepare(p,'A','继续'),/恢复/)
 assert.throws(()=>change('resume',{revision:v.revision}),/变化/)
 change('resume')
 change('block',{reason:'等美术'})
 assert.equal(view().goal.blockedReason.message,'等美术')
 change('resume')
 assert.throws(()=>change('complete'))
 change('clear')
 assert.ok(!view().goal)
 assert.equal(view().past.at(-1).objective,'邮局')
 change('create',proposal)
 assert.notEqual(view().goal.id,v.goal.id)
})
test('concurrent pin appends merge but conflicting replacements fail',()=>{
 const {change,view}=setup()
 change('pins',{pins:'A'})
 const revision=view().revision
 change('pins',{pins:'A\nB'})
 change('pins',{revision,original:'A',pins:'A\nC'})
 assert.deepEqual(view().pins.split('\n').sort(),['A','B','C'])
 change('pins',{pins:'D'})
 assert.throws(()=>change('pins',{revision,original:'A',pins:'A\nE'}))
})
test('draft in another session never enters memory or closes a stage',()=>{
 const {p,plan,view}=setup(),v=view()
 const m={role:'assistant',content:'ok',owner:'B',title:'门',taskId:'t',state:'已完成',changes:1,delivery:'草稿',
  stage:{index:0,key:v.stages[0].key,goal:v.goal.id,passed:true,tools:['audit']}}
 plan.index('B',{messages:[m]})
 assert.equal(view().stages[0].state,'other')
 assert.equal(plan.view(p,'B').stages[0].state,'draft')
 assert.throws(()=>plan.prepare(p,'A','继续'),/草稿/)
 plan.index('B',{messages:[{...m,delivery:'已写入'}]})
 plan.reconcile(p,'A')
 plan.reconcile(p,'A')
 assert.equal(view().rounds,1)
 assert.equal(view().next,1)
 assert.equal(plan.prepare(p,'A','继续').brief.priorWork[0].task,'t')
 plan.index('B',{messages:[{...m,delivery:'已撤销'}]})
 assert.equal(view().next,0)
 assert.equal(memoryView([{root:'elsewhere',sid:'B',title:'门'}],p,'A','门',true).length,0)
})
test('proof follows a single event through unrelated edits but detects loss and change',()=>{
 const p=new Project()
 const row=p.run('draft_event',{mapId:1,type:'npc',x:9,y:7,text:'你好',name:'邮局'})
 const proof=captureProof(p,0)
 p.get(1).events[1].name='门'
 assert.deepEqual(drift(p,proof),[])
 p.get(1).events[row.eventId].name='站台'
 assert.equal(drift(p,proof).length,1)
 p.get(1).events[row.eventId]=null
 assert.equal(drift(p,proof).length,1)
})
test('impact indexes nested common event calls, text references, variable ranges and uncertain code',()=>{
 const p=new Project()
 p.get(1).events[1].pages[0].list=[{code:117,parameters:[1]}]
 p.common=[null,{id:1,name:'灯',list:[{code:401,parameters:['\\V[6]']},{code:122,parameters:[7,105,0,0,1]},{code:355,parameters:['...']}]}]
 const a=impact(p,{kind:'variable',id:6,depth:3})
 assert.ok(a.rows.some(r=>r.from==='event:1/1'&&r.relation==='call'))
 assert.equal(a.dynamic,1)
 assert.equal(impact(p,{kind:'variable',id:70,depth:1}).count,1)
 assert.ok(!projectSignals(p).variableCandidates.includes(6))
})
test('quest rejects variables already read inside dialogue',()=>{
 const p=new Project()
 p.get(1).events[1].pages[0].list=[{code:401,parameters:['\\V[1]']}]
 assert.throws(()=>p.run('draft_quest',{variableId:1}),/已有/)
 assert.equal(p.edits.length,0)
})
test('static trip requires a real return gate and leaves focus and routing intact',()=>{
 const p=new Project(),a={mapId:1,x:10,y:7},b={mapId:2,x:8,y:6}
 const query={from:a,to:b,roundTrip:true}
 assert.equal(journey(p,query).complete,false)
 p.run('draft_link',{a:{...a,x:11,landX:10,landY:7,name:'东门'},b:{...b,x:7,landX:8,landY:6,name:'西门'}})
 const before=[p.focus,p.route,p.rev]
 const hit=journey(p,query)
 assert.equal(hit.complete,true)
 assert.equal(hit.steps,2)
 assert.deepEqual([p.focus,p.route,p.rev],before)
 p.get(2).events.at(-1).pages[0].conditions.switch1Valid=true
 assert.equal(journey(p,query).complete,false)
 assert.equal(journey(p,{...query,roundTrip:false}).complete,true)
})
test('no success from prose and no infinite corrections',()=>{
 const s=newTurn(),p=new Project()
 initPolicy(s);s.before=0;s.assignment={requires:['audit']}
 const a=decision(p,s,'已完成')
 assert.equal(a.action,'repair')
 correction(s,a)
 assert.equal(decision(p,s,'已完成').action,'hold')
 assert.equal(decision(p,s,'[NEED_INPUT] 地图编号').action,'wait')
 s.evidence.push({tool:'audit',revision:0})
 assert.equal(decision(p,s,'完成').action,'accept')
})
const makeCall=(name,args={},id='id1')=>({id,type:'function',function:{name,arguments:JSON.stringify(args)}})
const stale=makeCall('draft_event',{type:'npc',mapId:1,x:11,y:7,name:'旧指令',text:'旧指令'})
const respond=(...calls)=>Response.json({choices:[{finish_reason:calls.length?'tool_calls':'stop',
 message:calls.length?{role:'assistant',content:null,tool_calls:calls}:{role:'assistant',content:'结束'}}]})
function runtime(t,handler,extra={}){
 const p=new Project(),journal=[]
 t.mock.method(globalThis,'fetch',async (url,opt)=>{
  assert.equal(url.hostname,'127.0.0.1')
  return handler(JSON.parse(opt.body))
 })
 const config={body:{task:'T',provider:'local',endpoint:'http://127.0.0.1:1/v1/chat/completions',model:'test',text:'核对工程',...extra},
  language:'zh-CN',project:p,log:[],sid:'A',items:[],memory:'',history:[],readings:[],save:(_,v)=>journal.push(structuredClone(v))}
 return {start:previous=>startJob({...config,previous}),journal}
}
test('request ceiling stops before fetch, checkpoint resumes without duplicate tools',async t=>{
 let count=0
 const {start,journal}=runtime(t,()=>++count===1?respond(makeCall('audit')):respond(),{requestLimit:1})
 const first=start()
 await assert.rejects(first.run(),{code:'CHECKPOINT_PAUSE',message:/上限|已达/})
 assert.equal(count,1)
 const next=start(journal.at(-1))
 assert.equal((await next.run()).reply,'结束')
 assert.equal(count,2)
 assert.equal(next.job.trace.filter(r=>r.tool==='audit').length,1)
 assert.equal(next.job.readings.length,2)
})
test('HTTP retries also consume the same chat budget',async t=>{
 let count=0
 const {start}=runtime(t,()=>{count++;return Response.json({},{status:429})},{requestLimit:1})
 await assert.rejects(start().run(),{code:'CHECKPOINT_PAUSE'})
 assert.equal(count,1)
})
test('in-flight response is superseded before a stale edit can run',async t=>{
 let task,count=0
 const {start}=runtime(t,body=>{
  if(++count===1){task.steer('改为只读');return respond(stale)}
  assert.match(body.messages.at(-1).content,/改为只读/)
  return respond()
 })
 task=start()
 const result=await task.run()
 assert.equal(result.actions.length,0)
 assert.equal(count,2)
 assert.match(finishPair(task.job,result.reply)[0].content,/改为只读/)
 assert.throws(()=>task.steer('太迟了'))
})
test('steering at a pending batch boundary preserves the full provider tool transcript',async t=>{
 let task
 const {start}=runtime(t,body=>{
  const skipped=body.messages.filter(m=>m.role==='tool')
  assert.equal(skipped.length,1)
  assert.equal(skipped[0].tool_call_id,stale.id)
  assert.equal(JSON.parse(skipped[0].content).skipped,true)
  return respond()
 })
 task=start()
 task.job.loop.pending={message:{role:'assistant',content:null,tool_calls:[stale]},results:[],summaries:[],version:0}
 task.steer('只读')
 const result=await task.run()
 assert.equal(result.actions.length,0)
})
test('unknown external effects must never be replayed',()=>{
 assert.match(recoverable({loop:{effect:'live_walk'}}),/不能自动重放/)
})
