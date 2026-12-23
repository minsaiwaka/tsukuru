import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {fileURLToPath} from 'node:url'
import {randomUUID,createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
const here=path.dirname(fileURLToPath(import.meta.url)),app=path.join(here,'rma')
const mode='simulated'
const dest=path.join(here,'audit6',mode)
fs.mkdirSync(dest,{recursive:true})
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'TsukuruCampaign-'))
const base=path.join(temp,'profile'),project=path.join(temp,'Game')
const data=path.join(project,'data')
const file=n=>path.join(data,n+'.json')
const save=(k,obj)=>fs.writeFileSync(file(k),JSON.stringify(obj))
const get=k=>JSON.parse(fs.readFileSync(file(k),'utf8'))
const hash=b=>createHash('sha256').update(b).digest('hex')
const map=n=>({displayName:'车站 '+n,width:20,height:15,tilesetId:1,scrollType:0,data:[...Array(300).fill(2816),...Array(1500).fill(0)],events:[null]})
fs.mkdirSync(data,{recursive:true})
fs.mkdirSync(path.join(project,'img/characters'),{recursive:true})
fs.writeFileSync(path.join(project,'Game.rpgproject'),'RPGMV 1.6.1')
for(const n of [1,2,3])save('Map00'+n,map(n))
save('MapInfos',[null,...[1,2,3].map(id=>({id,name:['','候车室','钟楼','码头'][id]}))])
save('System',{gameTitle:'雾站',startMapId:1,startX:4,startY:5,switches:['','站灯'],variables:['','送信进度','',''],partyMembers:[1]})
save('Tilesets',[null,{id:1,flags:[16,...Array(2815).fill(15),1536]}])
save('Actors',[null,{id:1,name:'旅人',profile:'',classId:1,initialLevel:1,maxLevel:99,characterName:'',characterIndex:0,faceName:'',faceIndex:0}])
save('Classes',[null,{id:1,name:'学徒',params:Array.from({length:8},(_,k)=>Array.from({length:100},(_,i)=>10+i*(k?1:10)))}])
const objective='雾站 · 信使的委托'
const stages=[
 {title:'制作信使行走图并绑定人物 1',requires:['draft_character','draft_actor']},
 {title:'制作双地图送信支线',requires:['draft_quest']},
 {title:'验收委托页、单次奖励和变量引用',requires:['simulate_events','impact']}
]
const character={name:'Courier',hair:'#253451',coat:'#237460',accent:'#f0ba37',accessory:'scarf',style:'short',width:48,height:48}
const actor={actorId:1,name:'青禾',characterName:'$Courier',characterIndex:0}
const quest={variableId:1,giver:{mapId:1,x:6,y:7,name:'青禾',character:'$Courier'},target:{mapId:2,x:9,y:6,name:'守钟人'},
 offer:'请把信交给守钟人。',reminder:'信送到了吗？',contact:'信已收到。',complete:'多谢。',after:'再会。',gold:45}
const steps=[2,1,1,2,2,1,1].map(mapId=>({mapId,eventId:1}))
const tasks=[
 '继续制作。按长期设定用 draft_character 制作 Courier，48×48 每帧，发色 #253451、斗篷 #237460、围巾 #f0ba37。再用 draft_actor 绑定人物 1 并按设定改名。登记 file、actor 目标。只用内置工具，直接执行，验收后简报。',
 '继续制作。创建一个 draft_quest 并加入供往返任务使用的双向入口，委托人青禾使用现成 $Courier 在地图1 (6,7)，目标守钟人无图像在地图2 (9,6)，已有专用变量 1，送信奖励 45 金。把读取核实合并成一批，登记事件目标，生成后直接简报。阶段已有计划，不要再分计划，限 7 轮。',
 '继续。只读验收上阶段支线。无需再规划，合并一批完成。用 impact 查变量 1，再用 simulate_events 一次按地图 2、1、1、2、2、1、1 的顺序分别触发两图的事件 1。报告页码序列和总奖励，不修改文件。'
]
const password=randomUUID()+randomUUID()
let child,session,origin,secret,S,stage=0,round=0,serial=0,cut=false,requestCount=0
const schedules=[
 [ [['set_goals',{goals:[{kind:'file',file:'img/characters/$Courier.png'},{kind:'actor',actorId:1,name:'青禾'}]}],['draft_character',character]],[],[['draft_actor',actor]],[] ],
 [ [['inspect_map',{mapId:2}],['draft_quest',quest],['draft_link',{a:{mapId:1,name:'站内通道',x:18,y:11,landX:17,landY:11},b:{mapId:2,name:'钟楼通道',x:1,y:11,landX:2,landY:11}}]],[],[] ],
 [ [['impact',{kind:'variable',id:1,depth:3}],['simulate_events',{steps}]],[] ],
 [ [['draft_link',{a:{mapId:1,name:'往钟楼',x:15,y:8,landX:14,landY:8},b:{mapId:2,name:'回站',x:3,y:5,landX:4,landY:5}}],['draft_curve',{classId:1,param:'atk',levelFrom:1,levelTo:10,from:20,to:65}],['draft_scene',{name:'序章',mapId:1,x:8,y:3,beats:[{type:'say',text:'今天的信到了。'}]}]], [['journey',{from:{mapId:1,x:7,y:7},to:{mapId:2,x:8,y:6},roundTrip:true}]],[] ],
 [ [['inspect_map',{mapId:1,eventId:1}]],[] ]
]
let endpoint=''
const mock=createServer(async(req,res)=>{
 let raw=''
 for await(const chunk of req)raw+=chunk
 const body=JSON.parse(raw),ctx=JSON.parse(body.messages.find(m=>m.content?.startsWith?.('【程序上下文】')).content.split('\n').slice(1).join('\n'))
 const hand=ctx.continuity
 console.log('MODEL fixture',stage,round+1,'history refs',hand?.priorWork?.length||0,'correction',!!ctx.correction,'recovery',!!ctx.resumed)
 assert.equal(hand.pinned,'信使名叫青禾。人物 1 的行走图固定用 $Courier。')
 if(stage===1&&round===2)assert.match(JSON.stringify(ctx.correction),/draft_actor/)
 if(stage===2&&round===0)assert.ok(hand.priorWork.some(m=>m.note.includes('$Courier')))
 if(stage===2&&round===1&&!cut){cut=true;console.log('INJECT hard stop after draft_quest checkpoint');child.kill();res.destroy();return}
 if(stage===2&&cut)assert.deepEqual(ctx.resumed.changedMaps,[3])
 const calls=schedules[stage-1][round++]||[]
 for(const [name] of calls)assert.ok(body.tools.some(t=>t.function.name===name),name)
 if(stage===5)await new Promise(r=>setTimeout(r,350))
 const msg={role:'assistant',content:calls.length?null:'模拟回复 · 阶段完成'}
 if(calls.length)msg.tool_calls=calls.map(([name,args])=>({id:'call'+(++serial),type:'function',function:{name,arguments:JSON.stringify(args)}}))
 res.writeHead(200,{'content-type':'application/json'})
 res.end(JSON.stringify({choices:[{message:msg,finish_reason:calls.length?'tool_calls':'stop'}]}))
})
async function boot(create=false){
 const env={...process.env,LOCALAPPDATA:base,TSUKURU_ENV_ACCOUNT:'Studio',RMA_STREAM:'0',TEMP:temp,TMP:temp}
 for(const key of ['NODE_OPTIONS','TSUKURU_DESKTOP','RMA_LOCAL_KEY','RMA_LOCAL_URL'])delete env[key]
 delete env.DEEPSEEK_API_KEY
 const args=['server.py','--no-open',project]
 child=spawn(process.env.TSUKURU_PYTHON||'python',args,{env,cwd:app,windowsHide:true,stdio:['ignore','pipe','inherit']})
 for await(const line of createInterface({input:child.stdout}))if(line.includes('http://')){
  const url=new URL(line.trim());origin=url.origin;secret=url.hash.slice(1);break
 }
 assert.ok(origin)
 session='';S=null
 session=(await post(create?'auth/create':'auth/login',{id:'Studio',password})).session
 S=await post('state')
 if(!S.recovery)S=await post('open',{root:project})
 console.log('Fresh process',child.pid,'stage',stage,'goal',S.production.goal?.phase,'completed',S.production.done,'recovery',!!S.recovery)
}
async function stop(){
 if(child&&child.exitCode===null&&!child.signalCode){const end=once(child,'exit');child.kill();await end}
 child=null
}
async function post(cmd,body={}){
 const r=await fetch(origin+'/'+cmd,{method:'POST',headers:{'X-Tsukuru':secret,'X-Tsukuru-Session':session},body:JSON.stringify({sid:S?.sid,rev:S?.rev,focus:S?.view?.id,...body})})
 if(!r.ok)throw Error(cmd+' '+(await r.json()).error)
 if(cmd!=='run')return r.json()
 const events=(await r.text()).trim().split('\n').map(JSON.parse)
 const last=events.at(-1)
 assert.ok(last.state)
 S=last.state
 return last
}
const command=async (cmd,body)=>S=await post(cmd,body)
const change=(operation,extra={})=>command('production',{root:S.root,operation,revision:S.production.revision,...extra})
const full=()=>command('access',{mode:'full',intent:'enable-auto-delivery',root:S.root})
async function run(opt={}){
 const resumed=S.recovery
 const text=resumed?.text||tasks[stage-1]||(!opt.pause?'部署双向传送，调整攻击成长并编排剧情':'检查地图1的事件')
 const task=randomUUID()
 const job=post('run',{provider:'local',endpoint,model:'test-local',task,text,
  grant:S.access.id,resume:resumed?.id,continueStage:stage<=3&&!resumed,planRevision:S.production.revision})
 if(opt.pause){await new Promise(r=>setTimeout(r,140));await post('pause',{task})}
 const result=await job
 if(result.type==='paused'){
  console.log('PAUSE',result.error)
  assert.ok(opt.pause,'Unexpected pause')
  return
 }
 const m=S.history.at(-1)
 const summary={stage,type:result.type,provider:m.provider,assignment:m.stage,title:m.title,usage:m.usage,
   state:m.state,delivery:m.delivery,goal:m.goals,resumes:m.resumes,artifacts:m.artifacts,proof:m.proof,
   events:m.timeline?.filter(e=>['recovery','handoff','http','decision','delivery'].includes(e.type)),reply:m.content,
   tools:m.trace.map(t=>({round:t.round,name:t.tool,error:t.error,summary:t.summary,detail:t.tool==='simulate_events'||t.tool==='impact'?t.detail:undefined}))}
 fs.writeFileSync(path.join(dest,'round-'+stage+'.json'),JSON.stringify(summary,null,2))
 console.log('ROUND',stage,result.type,m.state,m.delivery,'requests',m.usage.requests,'usage',m.usage.total,'sum of completed stages',S.production.done)
 console.log('Tools',m.trace.map(t=>t.tool+(t.error?'!':'')).join(' → '),'reply',m.content.slice(0,180))
 for(const e of summary.events)if(e.type!=='http')console.log('>',e.type,JSON.stringify(e).slice(0,300))
 assert.equal(result.type,'done',m.content)
 if(stage===2){assert.doesNotMatch(m.content,/尚未走通/);assert.equal(m.delivery,'草稿')}
 assert.equal(m.state,'已完成',m.trace.filter(t=>t.error).map(t=>t.summary).join(' / '))
 if(stage<=3)assert.ok(m.stage.passed)
 requestCount+=m.usage.requests
 return m
}
try{
 {mock.listen(0,'127.0.0.1');await once(mock,'listening');endpoint='http://127.0.0.1:'+mock.address().port+'/v1/chat/completions'}
 const first=1
 for(stage=first;stage<=3;stage++){
  round=0
  await boot(stage===first)
  if(stage===first){
   await change('create',{objective,stages})
   await change('pins',{pins:'信使名叫青禾。人物 1 的行走图固定用 $Courier。'})
  }
  assert.equal(S.production.done,stage-first)
  if(stage<3)await full()
  let m
  try{m=await run()}catch(e){
   if(stage!==2||!cut)throw e
   await stop()
   const other=get('Map003');other.displayName='手动修改的码头';save('Map003',other)
   console.log('CHANGED unrelated Map003')
   await boot()
   assert.ok(S.recovery&&!S.recovery.reason,S.recovery?.reason)
   m=await run()
   assert.equal(m.resumes,1)
   assert.equal(m.trace.filter(t=>t.tool==='draft_quest').length,1)
   assert.equal(m.delivery,'草稿')
   await command('apply',{intent:'save-reviewed-draft'})
   assert.equal(get('Map003').displayName,'手动修改的码头')
  }
  assert.equal(S.production.done,stage-first+1)
  if(stage===1){
   const image=fs.readFileSync(path.join(project,'img/characters/$Courier.png'))
   assert.equal(image.readUInt32BE(16),144);assert.equal(image.readUInt32BE(20),192)
   assert.equal(get('Actors')[1].characterName,'$Courier');assert.equal(get('Actors')[1].name,'青禾')
   fs.writeFileSync(path.join(dest,'$Courier.png'),image)
   console.log('PROOF Actor 1, PNG 144x192',hash(image))
  }
  if(stage===2){
   assert.equal(get('Map001').events[1].pages[0].image.characterName,'$Courier')
   assert.equal(get('Map002').events[1].name,'守钟人')
   console.log('PROOF map #1 → #2',hash(fs.readFileSync(file('Map001'))),hash(fs.readFileSync(file('Map002'))))
   for(const n of ['Map001','Map002','Actors'])fs.copyFileSync(file(n),path.join(dest,n+'.json'))
  }
  if(stage===3){
   const sequence=JSON.parse(m.trace.findLast(t=>t.tool==='simulate_events'&&!t.error).detail)
   assert.equal(sequence.goldDelta,45)
   assert.deepEqual(sequence.steps.map(s=>s.page),[0,1,2,1,2,3,4])
   console.log('PROOF interaction order',sequence.steps.map(s=>s.page).join('/'),'gold',sequence.goldDelta)
   await change('complete')
   assert.equal(S.production.goal.phase,'complete')
   console.log('CLOSED',S.production.rounds)
  }
  await stop()
 }
 {
  round=0;await boot()
  await full()
  const route=JSON.parse((await run()).trace.find(t=>t.tool==='journey').detail)
  assert.ok(route.complete)
  assert.equal(route.outbound.legs[0].transfer.mapId,2)
  assert.equal(route.back.legs[0].transfer.mapId,1)
  console.log('PROOF static journey',JSON.stringify(route))
  for(const n of ['Map001','Map002'])fs.copyFileSync(file(n),path.join(dest,'linked-'+n+'.json'))
  fs.writeFileSync(path.join(dest,'journey.json'),JSON.stringify(route,null,2))
  assert.equal(get('Classes')[1].params[2][10],65)
  assert.equal(get('Map001').events[2].pages[0].list[0].code,201)
  assert.equal(get('Map001').events[3].pages[0].list[0].code,201)
  assert.equal(S.production.done,3)
  console.log('PROOF non-target event preserved original completion, attack level 10 = 65')
  await stop()
  stage=5;round=0;await boot()
  await run({pause:true});assert.ok(S.recovery)
  await stop()
  const primary=get('Map001')
  primary.events[1].name='用户改名';save('Map001',primary)
  await boot()
  assert.ok(S.recovery.reason)
  assert.equal(S.production.stages[1].state,'changed')
  console.log('PROOF changed target flagged',S.production.stages[1].changed,S.recovery.reason)
  await command('abandon',{id:S.recovery.id})
  assert.equal(get('Map001').events[1].name,'用户改名')
  await change('review',{task:S.production.stages[1].task})
  assert.equal(S.production.done,3)
  assert.equal(get('Map001').events[1].name,'用户改名')
  console.log('PASS simulation 5/5, manual revision acknowledged without rewriting any game data')
 }
}finally{
 await stop();mock.closeAllConnections();mock.close()
 fs.rmSync(temp,{recursive:true,force:true,maxRetries:6,retryDelay:350})
}
