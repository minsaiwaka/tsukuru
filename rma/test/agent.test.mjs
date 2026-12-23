import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import {once} from 'node:events'
import {spawn,spawnSync} from 'node:child_process'
import {createInterface} from 'node:readline'
import {Project} from '../lib/project.mjs'
import {catalog,active,definitions,invoke,runAgent,here} from '../lib/agent.mjs'
import {reading,totals} from '../lib/meter.mjs'
import {classify} from '../lib/tasks.mjs'
import {knowledge} from '../lib/knowledge.mjs'
import {fileStamp} from '../lib/live.mjs'
const items=active(catalog(),{})
const npc={mapId:1,x:10,y:9,type:'npc',name:'林',text:'晚安。'}
const revise={mapId:1,eventId:2,type:'transfer',toMap:2,toX:8,toY:9}
const read=f=>fs.readFileSync(f,'utf8')
function tmp(t){
 const root=path.resolve(here,'test')
 const f=fs.mkdtempSync(path.join(root,'tsukuru-'))
 t.after(()=>{if(path.dirname(f)===root&&path.basename(f).startsWith('tsukuru-'))fs.rmSync(f,{recursive:true,force:true,maxRetries:5})})
 return f
}
function fixture(root,version='MV'){
 const d=path.join(root,version),demo=new Project()
 fs.mkdirSync(path.join(d,'data'),{recursive:true})
 fs.mkdirSync(path.join(d,'js/plugins'),{recursive:true})
 fs.writeFileSync(path.join(d,version==='MV'?'Game.rpgproject':'game.rmmzproject'),version)
 const save=(k,data)=>fs.writeFileSync(path.join(d,'data',k+'.json'),JSON.stringify(data))
 save('System',demo.system);save('MapInfos',[null,{id:1,name:'甲'},{id:2,name:'乙'}])
 save('Tilesets',demo.tiles)
 save('Map001',demo.get(1));save('Map002',demo.get(2))
 return d
}
test('transfer fix preserves direction, fade and event ID',()=>{
 const p=new Project()
 assert.equal(p.scan().errors,1)
 const original=structuredClone(p.get(1))
 p.revise(revise)
 original.events[2].pages[0].list[0].parameters.splice(1,3,2,8,9)
 assert.deepEqual(p.get(1),original)
 assert.equal(p.verify().scan.errors,0)
 assert.deepEqual(p.verify().maps[0].edited,[2])
})
test('only exact event line is replaced and conflicting coordinates fail',()=>{
 const p=new Project()
 const a={mapId:1,eventId:1,type:'text',oldText:'晚报已经卖完了。',text:'明天再来。'}
 p.revise(a)
 assert.equal(p.get(1).events[1].pages[0].list[1].parameters[0],a.text)
 assert.throws(()=>p.revise(a),/唯一/)
 assert.throws(()=>p.add({...npc,x:7,y:7}),/事件/)
 assert.throws(()=>p.add({...npc,x:22}),/越界/)
 assert.throws(()=>p.add({...npc,type:'transfer',toMap:2,toX:0,toY:0}),/阻挡/)
})
for(const v of ['MV','MZ'])test(v+' choice and repeat pages, only requested map edited',t=>{
 const p=new Project(fixture(tmp(t),v))
 p.add({...npc,repeatText:'再会',choices:[{label:'甲',reply:'a'},{label:'乙',reply:'b'}]})
 const pages=p.get(1).events.at(-1).pages
 assert.equal(pages.length,2);assert.equal(pages[1].conditions.selfSwitchValid,true)
 assert.equal(pages[0].list[0].parameters.length,v==='MV'?4:5)
 assert.deepEqual(pages[0].list.slice(-3).map(c=>c.code),[404,123,0])
 assert.deepEqual(p.verify().maps[0].added,[3])
})
test('static path, missing plugin, PNG header audit',t=>{
 const d=fixture(tmp(t))
 fs.writeFileSync(path.join(d,'js/plugins.js'),'var $plugins=[{"name":"Missing","status":true}];')
 fs.mkdirSync(path.join(d,'img/characters'),{recursive:true})
 fs.writeFileSync(path.join(d,'img/characters/test.png'),'wrong')
 const p=new Project(d)
 assert.equal(p.run('pathfind',{mapId:1,x:9,y:12,toX:16,toY:7}).points.length,13)
 assert.match(p.pluginsReport().issues[0],/Missing/)
 assert.equal(p.characters().issueCount,1)
})
test('write and byte-for-byte before image, stale revision refusal',t=>{
 const root=tmp(t),d=fixture(root),p=new Project(d)
 const f=path.join(d,'data/Map001.json'),raw=read(f)
 p.revise(revise)
 assert.throws(()=>p.apply(root,'old'))
 const saved=p.apply(root,p.rev)
 assert.equal(read(path.join(saved,'before/data/Map001.json')),raw)
 assert.equal(read(path.join(saved,'after/data/Map001.json')),read(f))
 assert.equal(new Project(d).scan().errors,0)
})
test('changed source is never overwritten',t=>{
 const root=tmp(t),p=new Project(fixture(root))
 const f=path.join(p.root,'data/Map001.json'),sig=fileStamp(p)
 p.add(npc);fs.appendFileSync(f,' ')
 assert.notEqual(sig,fileStamp(p))
 assert.throws(()=>p.apply(root,p.rev),/变化/)
 assert.ok(read(f).endsWith(' '))
})
test('later write failure rolls back earlier map',t=>{
 const root=tmp(t),p=new Project(fixture(root)),f=path.join(p.root,'data/Map001.json'),s=read(f)
 p.add(npc);p.run('draft_hud')
 const file=path.join(p.root,'js/plugins/TsukuruHUD.js')
 fs.writeFileSync(file,'retained')
 assert.throws(()=>p.apply(root,p.rev),/回退/)
 assert.equal(read(f),s);assert.equal(read(file),'retained')
})
test('skill lookup, worker tool, disabled tool and malformed argument',async()=>{
 const p=new Project()
 assert.equal(items.length,12);assert.equal(definitions(items).length,66);assert.equal(definitions(items).filter(t=>t.name==='impact').length,1)
 assert.ok((await invoke(p,items,'read_skill',{name:'rm-events'})).instructions)
 assert.equal((await invoke(p,items,'dialogue_search',{keyword:'晚报'})).count,1)
 await assert.rejects(invoke(p,[],'dialogue_search',{}),/未启用/)
 await assert.rejects(invoke(p,items,'inspect_map',{mapId:'1'}),/mapId/)
 assert.match(knowledge({query:'传送'}).matches[0].fragment,/command201/)
})
test('usage counts subsets once, keeps unknowns separate',()=>{
 const r=reading({prompt_tokens:20,completion_tokens:5,prompt_tokens_details:{cached_tokens:10},completion_tokens_details:{reasoning_tokens:3}})
 assert.equal(r.total,25);assert.equal(r.cache,10);assert.equal(r.reasoning,3)
 assert.equal(totals([r,r]).total,50)
 assert.equal(totals([r,reading()]).known,25)
 assert.equal(totals([r,reading()]).total,null)
 assert.deepEqual(classify([{tool:'draft_event'},{tool:'live_state'}],''),['实时试玩','事件制作'])
})
async function mock(t,callback){
 let n=0
 const server=http.createServer(async(req,res)=>{
  let text=''
  for await(const chunk of req)text+=chunk
  const data=await callback(JSON.parse(text),++n)
  if(!data)return
  res.statusCode=typeof data.status==='number'?data.status:200
  res.end(JSON.stringify(data))
 })
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 t.after(()=>{server.closeAllConnections();server.close()})
 return 'http://127.0.0.1:'+server.address().port+'/v1/chat/completions'
}
const call=(id,name,args)=>({id,type:'function',function:{name,arguments:JSON.stringify(args)}})
function response(calls=[],reason,content='结果已返回'){
 return {usage:{prompt_tokens:64,completion_tokens:8,total_tokens:72},choices:[{finish_reason:reason||(calls.length?'tool_calls':'stop'),message:{role:'assistant',content:calls.length?null:content,...(calls.length?{tool_calls:calls}:{})}}]}
}
const options=endpoint=>({project:new Project(),provider:'local',model:'test-local',endpoint,items,text:'为当前地图生成 NPC'})
test('API multi-turn routing, idempotent edit, one verification and progress',async t=>{
 const pages=[],events=[]
 const endpoint=await mock(t,(msg,i)=>{
  pages.push(msg)
  return i===1?response([call('1','draft_event',npc),call('2','draft_event',npc)]):i===2?response([call('3','verify',{})]):response()
 })
 const args=options(endpoint)
 await runAgent({...args,emit:e=>events.push(e)})
 assert.equal(args.project.edits.length,1)
 assert.equal(pages[1].messages.at(-1).tool_call_id,'2')
 assert.equal(pages[1].messages.at(-1).role,'tool')
 assert.equal(events.filter(e=>e.tool==='verify'&&e.type==='step').length,1)
 assert.equal(events.filter(e=>e.type==='usage').length,3)
 assert.equal(events.filter(e=>e.type==='step').length,events.filter(e=>e.type==='start').length)
})
test('truncated batches and duplicate ids never dispatch',async t=>{
 for(const reason of ['length','tool_calls']){
  const c=call('x','draft_event',npc)
  const args=options(await mock(t,()=>response([c,c],reason)))
  await assert.rejects(runAgent(args),/截断|重复/)
  assert.equal(args.project.edits.length,0)
 }
})
test('retry transient response without replaying a mutation',async t=>{
 const events=[]
 const opts=options(await mock(t,(_,i)=>i===1?{status:503}:i===2?response([call('y','draft_event',npc)]):response()))
 await runAgent({...opts,emit:v=>events.push(v)})
 assert.equal(opts.project.edits.length,1)
 assert.equal(events.filter(e=>e.type==='usage').length,3)
 assert.ok(events.some(x=>x.label?.includes('重试')))
})
test('MCP stdio initializes, lists and invokes tools',()=>{
 const input=['initialize','tools/list','tools/call'].map((method,id)=>JSON.stringify({jsonrpc:'2.0',method,id,params:{name:'audit',arguments:{}}})).join('\n')+'\n'
 const result=spawnSync(process.env.TSUKURU_PYTHON||'python',['server.py','--mcp'],{cwd:here,input,encoding:'utf8',timeout:8000})
 assert.equal(result.status,0)
 const rows=result.stdout.trim().split('\n').map(s=>JSON.parse(s).result)
 assert.ok(rows[0].capabilities.tools);assert.ok(rows[1].tools.length>=16)
 assert.equal(JSON.parse(rows[2].content[0].text).errors,1)
})
test('HTTP state: failed batch isolated, stale tabs rejected, session persists, conflict forks',async t=>{
 const tmpdir=tmp(t),root=fixture(tmpdir),app=path.join(tmpdir,'Agent')
 fs.mkdirSync(app)
 for(const file of ['lib','web','skills','extensions','vendor','engine.mjs','tsukuru','server.py','SYSTEM.md'])fs.cpSync(path.join(here,file),path.join(app,file),{recursive:true})
 const endpoint=await mock(t,(_,i)=>i===1?response([call('a','draft_event',npc),call('b','draft_event',{...npc,x:7,y:7})]):i===3?response([call('c','draft_event',npc)]):response())
 let child,uri,session=''
 async function start(){
  child=spawn(process.env.TSUKURU_PYTHON||'python',['server.py','--no-open','--demo'],{cwd:app,env:{...process.env,LOCALAPPDATA:app,RMA_LOCAL_URL:endpoint},stdio:['ignore','pipe','inherit']})
  for await(const line of createInterface({input:child.stdout}))if(line.includes('http://')){uri=new URL(line.trim());break}
  const login=await post(session?'auth/login':'auth/create',{id:'tester',password:'test only password 42'})
  assert.ok(login.session,login.error)
  session=login.session
 }
 async function stop(){const end=once(child,'exit');child.kill();await end}
 t.after(async()=>{if(child?.exitCode===null&&!child.killed)await stop()})
 let state
 await start()
 async function post(command,fields={}){
  const res=await fetch(uri.origin+'/'+command,{method:'POST',headers:{'X-Tsukuru':uri.hash.slice(1),'X-Tsukuru-Session':session},body:JSON.stringify({sid:state?.sid,rev:state?.rev,focus:state?.view.id,...fields})})
  return JSON.parse((await res.text()).trim().split('\n').at(-1))
 }
 state=await post('state');state=await post('open',{root})
 const run={task:'q',text:'新建 NPC',provider:'local',model:'test-local',key:'do-not-log'}
 assert.match((await post('run',{...run,provider:'other'})).error,/API/)
 const fail=await post('run',run)
 assert.equal(fail.type,'fail');assert.equal(fail.state.info.pending.length,0)
 state=fail.state
 const earlier=state.rev
 const success=await post('run',run)
 assert.equal(success.type,'done')
 state=success.state;assert.equal(state.info.pending.length,1);assert.equal(state.usage.total,288)
 assert.match((await post('run',{...run,rev:earlier})).error,/版本/)
 const sid=state.sid,save=path.join(workDir(app),sid+'.json')
 assert.ok(!read(save).includes('do-not-log'))
 await stop();await start()
 state=await post('state');state=await post('open',{id:sid})
 assert.equal(state.info.pending.length,1);assert.equal(state.tasks.length,2)
 const old=read(save)
 fs.appendFileSync(path.join(root,'data/Map001.json'),' ')
 state=await post('open',{id:sid})
 assert.notEqual(state.sid,sid);assert.equal(state.info.pending.length,0)
 assert.match(state.notice,/冲突/);assert.equal(read(save),old)
 await stop()
})


import {vault} from '../lib/vault.mjs'
import {modelSpec} from '../lib/providers.mjs'
import {archivePreview} from '../lib/diff.mjs'
import {projectContext,toolText,readResult,planUpdate} from '../lib/context.mjs'
test('vault scopes, aliases, headings, duplicate titles, refresh and stale write',t=>{
 const home=tmp(t),p=new Project(),v=vault(home,p)
 v.save({name:'地点/街角',body:'---\naliases: [路口]\ntags:\n  - 街道\n---\n# 街角\n看见路灯 #灯'})
 v.save({name:'角色/病人',body:'[[路口#站台|那里]] [[未定]] '+String.fromCharCode(96)+'[[忽略]]'+String.fromCharCode(96)})
 const u=vault(home,p),d=u.read('街角')
 assert.deepEqual(d.backlinks,['角色/病人'])
 assert.deepEqual(u.read('病人').missing,['未定'])
 assert.equal(u.search('#街道 路灯').count,1)
 assert.equal(u.excerpt({name:'路口',line:7}).body,'看见路灯 #灯')
 assert.throws(()=>u.save({name:'../outside',body:'x'}))
 fs.appendFileSync(path.join(v.dir,'地点/街角.md'),'外部修改')
 assert.throws(()=>u.save(d),/别处/)
 assert.equal(vault(home,{root:'Game2'}).search().count,0)
 v.save({name:'别处/街角',body:'第二条街道'})
 assert.throws(()=>vault(home,p).read('街角'),/同名/)
})
for(const version of ['MV','MZ'])test(version+' staged production chain and byte restore points',async t=>{
 const dir=tmp(t),root=fixture(dir,version),data=new Project().db
 for(const k of Object.keys(data))fs.writeFileSync(path.join(root,'data',k+'.json'),JSON.stringify(data[k]))
 const p=new Project(root)
 const use=(n,a)=>invoke(p,items,n,a)
 await use('draft_actor',{actorId:2,cloneFrom:1,name:'白',profile:'店员'})
 await use('draft_curve',{classId:1,param:'atk',levelFrom:1,levelTo:3,from:8,to:14})
 assert.equal((await use('actor_stats',{actorId:2,levels:[2]})).base[0].atk,11)
 assert.equal((await use('database',{table:'Actors',id:2})).entry.name,'白')
 assert.equal((await use('balance_report',{param:'atk',level:2})).median,11)
 const pixels={name:'灯',kind:'picture',rows:['.1.','111'],palette:['#778899']}
 await use('draft_pixel',pixels)
 await use('draft_pixel',{...pixels,kind:'character',rows:['.1.','111','111','111']})
 assert.equal(p.characters().issueCount,0)
 assert.equal((await use('asset_catalog',{kind:'pictures'})).count,1)
 const result=await use('draft_scene',{mapId:1,name:'场景',character:'$灯',x:10,y:9,beats:[{type:'say',actorId:2,text:'你好'},{type:'switch',id:1,value:1},{type:'picture',id:1,name:'灯'},{type:'choice',options:[{label:'收下',reply:'好'},{label:'拒绝',reply:'算了'}]}]})
 const list=p.get(1).events[result.eventId].pages[0].list
 assert.equal(list[0].parameters.length,version==='MV'?4:5)
 assert.equal(list.at(-1).code,0)
 assert.equal(list[2].parameters[2],0)
 assert.ok(archivePreview(p,2).image)
 assert.equal(archivePreview(p,1).changes.length,3)
 await use('draft_ui',{padding:12})
 await assert.rejects(use('draft_plugin',{name:'Broken',source:'function ('}))
 await use('draft_plugin',{name:'CheckOnly',source:'throw Error("must not run")'})
 await use('draft_document',{title:'一幕',content:'北门关闭。'})
 assert.equal(p.verify().extra.length,5)
 const out=p.apply(path.join(dir,'patch'),p.rev)
 assert.equal(read(path.join(out,'before/data/Actors.json')),JSON.stringify(data.Actors))
 assert.equal(new Project(root).db.Actors[2].name,'白')
 assert.ok(fs.existsSync(path.join(root,'img/pictures/灯.png')))
})
test('audio reference audit reports missing and present files, ignores file contents',async t=>{
 const dir=tmp(t),root=fixture(dir)
 fs.mkdirSync(path.join(root,'audio/bgm'),{recursive:true})
 fs.writeFileSync(path.join(root,'audio/bgm/sample.ogg'),'')
 const p=new Project(root)
 p.system.battleBgm={name:'sample'}
 p.system.titleBgm={name:'missing'}
 const r=await invoke(p,items,'music_audit',{})
 assert.equal(r.count,2);assert.equal(r.missing,1)
})
test('context keeps whole groups and allows result retrieval, plan cannot regress',()=>{
 const p=new Project(),store={}
 const id='r1'
 assert.equal(JSON.parse(toolText({text:'A'.repeat(8000)+'END'},id,store)).resultId,id)
 assert.match(readResult(store,{resultId:id,query:'END'}).part,/END/)
 const group={message:{role:'assistant',content:null,tool_calls:[{id:'q'}]},results:[{role:'tool',tool_call_id:'q',content:'a'.repeat(2000)}],summaries:[]}
 const view=projectContext({system:'',text:'x',history:[],info:p.overview(),focus:1,groups:[group,group],plan:[],budget:1000})
 assert.equal(view.groupsOmitted,1);assert.equal(view.messages.at(-2).role,'assistant')
 assert.throws(()=>planUpdate([{title:'读取',state:'done'}],[{title:'读取',state:'pending'}]))
})
for(const provider of ['compatible','responses','anthropic','gemini'])test(provider+' round trip with actual HTTP tool response and usage',async t=>{
 const pages=[],usage=[]
 const endpoint=await mock(t,(b,i)=>{
  pages.push(b)
  const first=i===1, fn={name:'draft_actor',arguments:'{"actorId":1,"name":"小林"}'}
  if(provider==='compatible')return first?response([call('a',fn.name,JSON.parse(fn.arguments))]):response()
  if(provider==='responses')return {status:'completed',output:first?[{type:'function_call',call_id:'a',...fn}]:[{type:'message',content:[{type:'output_text',text:'完成'}]}],usage:{input_tokens:20,output_tokens:2}}
  if(provider==='anthropic')return {stop_reason:first?'tool_use':'end_turn',content:first?[{type:'tool_use',name:fn.name,id:'a',input:JSON.parse(fn.arguments)}]:[{type:'text',text:'完成'}],usage:{input_tokens:10,output_tokens:2,cache_read_input_tokens:10}}
  return {candidates:[{finishReason:'STOP',content:{parts:first?[{functionCall:{name:fn.name,args:JSON.parse(fn.arguments)},thoughtSignature:'abc'}]:[{text:'完成'}]}}],usageMetadata:{promptTokenCount:20,candidatesTokenCount:2,totalTokenCount:22}}
 })
 const p=new Project()
 await runAgent({project:p,items,text:'更新人物',provider,model:'test',endpoint,emit:e=>{if(e.type==='usage')usage.push(e.reading)}})
 assert.equal(p.db.Actors[1].name,'小林')
 assert.equal(pages.length,2)
 assert.match(JSON.stringify(pages[1]),/Actors\.json/)
 assert.equal(totals(usage).total,provider==='compatible'?144:44)
 if(provider==='gemini')assert.equal(pages[1].contents.at(-2).parts[0].thoughtSignature,'abc')
})
test('no credentials forwarded between services, plain mode sends no tools',async t=>{
 assert.throws(()=>modelSpec('local','x','key','https://example.com/v1'))
 assert.throws(()=>modelSpec('compatible','x','key','http://example.com'))
 assert.throws(()=>modelSpec('compatible','x','key','https://example.com?key=abc'))
 let body
 const endpoint=await mock(t,b=>{body=b;return response()})
 await runAgent({...options(endpoint),plain:true})
 assert.ok(!body.tools)
})
test('process crash during next request resumes without repeating acknowledged actions', {timeout:12000},async t=>{
 const dir=tmp(t),app=path.join(dir,'app')
 fs.mkdirSync(app)
 for(const f of ['lib','web','skills','extensions','vendor','engine.mjs','tsukuru','server.py','SYSTEM.md'])fs.cpSync(path.join(here,f),path.join(app,f),{recursive:true})
 let release,pages=0
 const blocked=new Promise(r=>{release=r})
 const endpoint=await mock(t,(b,i)=>{
  pages++
  if(i===1)return response([call('a','draft_event',npc),call('b','draft_document',{title:'追踪',content:'已执行'})])
  if(i===2){release();return null}
  return response()
 })
 let uri,child,state,session=''
 async function boot(){
  child=spawn(process.env.TSUKURU_PYTHON||'python',['server.py','--no-open','--demo'],{cwd:app,env:{...process.env,LOCALAPPDATA:app,RMA_LOCAL_URL:endpoint},stdio:['ignore','pipe','inherit']})
  for await(const line of createInterface({input:child.stdout}))if(line.includes('http://')){uri=new URL(line.trim());break}
  const login=await post(session?'auth/login':'auth/create',{id:'tester',password:'test only password 42'})
  assert.ok(login.session,login.error)
  session=login.session
  state=await post('state')
 }
 async function kill(){const end=once(child,'exit');child.kill();await end}
 t.after(async()=>{if(child&&!child.killed)await kill()})
 async function post(cmd,options={}){
  const r=await fetch(uri.origin+'/'+cmd,{method:'POST',headers:{'X-Tsukuru':uri.hash.slice(1),'X-Tsukuru-Session':session},body:JSON.stringify({sid:state?.sid,rev:state?.rev,focus:1,...options})})
  return JSON.parse((await r.text()).trim().split('\n').at(-1))
 }
 await boot()
 const b={task:'tt',provider:'local',model:'test',text:'做一个场景',key:'dont-store-this'}
 const first=post('run',b).catch(()=>null)
 await blocked
 assert.equal((await post('state')).active.task,b.task)
 const follow=await fetch(uri.origin+'/follow',{method:'POST',headers:{'X-Tsukuru':uri.hash.slice(1),'X-Tsukuru-Session':session},body:JSON.stringify({task:b.task,sid:state.sid})})
 assert.equal(follow.status,200)
 await follow.body.cancel()
 await kill();await first
 assert.ok(!read(path.join(workDir(app),'pending-'+state.sid+'.json')).includes(b.key))
 await boot()
 assert.equal(state.recovery.edits,2)
 assert.match((await post('run',{...b,resume:state.recovery.id,model:'other'})).error,/模型/)
 const done=await post('run',{...b,resume:state.recovery.id})
 assert.equal(done.type,'done');assert.equal(done.state.info.pending.length,2);assert.equal(pages,3)
 assert.equal(done.state.usage.missing,1)
 await kill()
})

test('move between folders keeps path links and disallows collisions',t=>{
 const home=tmp(t),p=new Project(),open=()=>vault(home,p)
 const v=open()
 v.mkdir('人物/主角')
 v.save({name:'人物/阿澄',body:'人物设定'})
 v.save({name:'剧情/第一幕',body:'[[人物/阿澄#姓名|阿澄]]'})
 const data=open().read('人物/阿澄')
 open().move({...data,folder:'人物/主角'})
 assert.equal(open().read('第一幕').body,'[[人物/主角/阿澄#姓名|阿澄]]')
 assert.deepEqual(open().read('阿澄').backlinks,['剧情/第一幕'])
 assert.throws(()=>open().move({...open().read('阿澄'),folder:'人物/主角'}))
 assert.throws(()=>open().mkdir('../x'))
})
test('verify separates an existing broken transfer from this turn',async t=>{
 const endpoint=await mock(t,(_,i)=>i===1?response([call('newactor','draft_actor',{actorId:1,nickname:'小澄'})]):response())
 const answer=await runAgent(options(endpoint))
 assert.match(answer,/新增 0 个错误 · 原有 1 个错误/)
})
import {reaLookup} from '../lib/knowledge.mjs'
test('REA index locates MV command and distinguishes methods with the same name',()=>{
 assert.equal(reaLookup('Game_Interpreter.prototype.command201').start,9709)
 assert.equal(reaLookup('Game_Player.moveStraight').start,7971)
 assert.equal(reaLookup('Game_CharacterBase.moveStraight').start,6692)
})

test('language instruction, status and international project filenames',async t=>{
 for(const [language,word,label] of [['en','English','staged'],['ja','日本語','未反映'],['ko','한국어','미적용'],['zh-CN','简体中文','已暂存']]){
  let instruction
  const endpoint=await mock(t,(b,i)=>{instruction=b.messages[0].content;return i===1?response([call('a','draft_pixel',{name:'한국어_よる_夜',kind:'picture',rows:['1'],palette:['#ffffff']})]):response()})
  const answer=await runAgent({...options(endpoint),language})
  assert.ok(instruction.includes('默认使用 '+word))
  assert.ok(answer.includes(label))
 }
})

function workDir(app){
 const d=path.join(app,'Tsukuru','accounts')
 return path.join(d,fs.readdirSync(d)[0],'work')
}


// Evidence and failure injection for the desktop agent.
test('A → B → A edits refer to current state instead of a stale cached result',async t=>{
 const opts=options(await mock(t,(_,i)=>i<4?response([call('a'+i,'draft_actor',{actorId:1,name:i===2?'乙':'甲'})]):response()))
 await runAgent(opts)
 assert.equal(opts.project.db.Actors[1].name,'甲')
 assert.equal(opts.project.edits.length,3)
})
test('no dispatch when a later argument in a batch fails preflight',async t=>{
 const opts=options(await mock(t,(_,i)=>i===1?response([call('create','draft_event',npc),call('bad','database',{table:99})]):response()))
 await assert.rejects(runAgent(opts),/整批未执行/)
 assert.equal(opts.project.edits.length,0)
})
test('goal checks ignore a fabricated positive answer and compare final values',async t=>{
 const goals=[{kind:'actor',actorId:1,name:'小雨'}]
 const opts=options(await mock(t,(_,i)=>i===1?response([call('goals','set_goals',{goals}),call('edit','draft_actor',{actorId:1,name:'小雪'})]):response([],undefined,'目标全部完成。')))
 await assert.rejects(runAgent(opts),/验收 0\/1/)
})
test('actual goals and plan receipt survive the checkpoint, no reuse for a later step',async t=>{
 const {newTurn}=await import('../lib/turn.mjs')
 const state=newTurn()
 const one={title:'改名',state:'done',requires:['draft_actor']}
 const opts=options(await mock(t,(_,i)=>i===1?response([
  call('goal','set_goals',{goals:[{kind:'actor',actorId:1,name:'舟'}]}),
  call('a1','draft_actor',{actorId:1,name:'舟'}),call('plan','update_plan',{items:[one]})
 ]):i===2?response([call('p2','update_plan',{items:[one,{title:'再次改名',state:'done',requires:['draft_actor']}]})]):response()))
 await runAgent({...opts,state})
 assert.equal(state.outcome.met,1)
 assert.equal(state.receipts.length,1)
 assert.equal(state.receipts[0].tools[0].id,'a1')
 assert.equal(state.planError,true)
})
test('A/B repeated calls with unchanged observations stop before dispatching a seventh batch',async t=>{
 const events=[]
 const opts=options(await mock(t,(_,i)=>response([call('read'+i,i%2?'audit':'sprites',{})])))
 await assert.rejects(runAgent({...opts,emit:x=>events.push(x)}),/空转/)
 assert.equal(events.filter(e=>e.type==='step'&&['audit','sprites'].includes(e.tool)).length,6)
})
test('context overflow retries only when payload shrinks, permits an enabled tool to be reselected',async t=>{
 const caps=[]
 const opts=options(await mock(t,(body,i)=>{
  caps.push(body.tools.map(d=>d.function.name))
  if(i===1)return {status:400,error:{message:'maximum context length exceeded'}}
  if(i===2)return response([call('load','select_tools',{names:['draft_ui']})])
  return response()
 }))
 await runAgent(opts)
 assert.ok(caps[0].length>caps[1].length)
 assert.ok(caps[1].includes('select_tools')&&!caps[1].includes('draft_ui'))
 assert.ok(caps[2].includes('draft_ui'))
})
test('an unchanged plain request is not retried after a context rejection',async t=>{
 let count=0
 const opts=options(await mock(t,()=>{count++;return {status:400,error:{message:'maximum context length exceeded'}}}))
 await assert.rejects(runAgent({...opts,plain:true}),/无法进一步压缩/)
 assert.equal(count,1)
})
test('repeated tool results are compacted without overwriting the raw data',async()=>{
 const {foldObservations}=await import('../lib/context.mjs')
 const m={role:'tool',tool_call_id:'id',content:'x'.repeat(5600)}
 const state={budget:1200,seen:['id'],store:{}}
 const out=foldObservations([m],state)
 assert.equal(out.folded,1)
 assert.equal(state.store[JSON.parse(out.messages[0].content).resultId],m.content)
 assert.equal(m.content.length,5600)
})
test('network and attachment capabilities are absent by default, enabled per job',async t=>{
 const observed=[]
 for(const online of [false,true]){
  const opts=options(await mock(t,body=>{observed.push(body.tools.map(t=>t.function.name));return response()}))
  await runAgent({...opts,online,files:online?[{id:1,size:5,name:'brief.md',text:'hello'}]:[]})
 }
 for(const name of ['web_search','web_read','read_attachment']){
  assert.ok(!observed[0].includes(name));assert.ok(observed[1].includes(name))
 }
})


import {accessControl,autoDeliver} from '../lib/access.mjs'
test('full access requires a matching project and session, rejects stale views and existing drafts',t=>{
 const dir=tmp(t),p=new Project(fixture(dir)),other=new Project(fixture(dir,'MZ'))
 const a=accessControl()
 const enable=()=>a.change(p,{root:p.root,rev:p.rev,intent:'enable-auto-delivery',mode:'full'})
 assert.equal(a.view(p).mode,'standard');assert.equal(a.begin(p,{}),false)
 assert.throws(()=>a.change(p,{mode:'full'}))
 enable()
 const grant=a.view(p).id
 assert.ok(a.begin(p,{grant}))
 assert.equal(a.begin(p,{grant,resume:true}),false)
 assert.equal(a.view(other).mode,'standard')
 assert.throws(()=>a.begin(other,{grant}))
 a.clear()
 assert.throws(()=>a.begin(p,{grant}))
 p.run('draft_event',npc)
 assert.throws(enable,/草稿/)
})
test('automated handoff writes only a completed job and leaves a byte-identical before image',t=>{
 const dir=tmp(t),root=fixture(dir),p=new Project(root)
 const file=path.join(root,'data/Map001.json'),old=fs.readFileSync(file)
 const m={state:'未完成',changes:1,timeline:[],content:''}
 p.run('draft_event',npc)
 assert.equal(autoDeliver(p,dir,m),undefined)
 assert.deepEqual(fs.readFileSync(file),old)
 m.state='已完成'
 assert.ok(autoDeliver(p,dir,m))
 assert.equal(m.delivery,'已写入')
 const backup=path.join(dir,path.basename(m.folder),'before/data/Map001.json')
 assert.deepEqual(fs.readFileSync(backup),old)
 const current=JSON.parse(read(file))
 assert.equal(current.events.at(-1).name,'林')
 fs.copyFileSync(backup,file)
 assert.deepEqual(fs.readFileSync(file),old)
})
test('changed files during full access are preserved with a held delivery and an exact error',t=>{
 const dir=tmp(t),root=fixture(dir),p=new Project(root)
 const file=path.join(root,'data/Map001.json')
 p.run('draft_event',npc)
 fs.appendFileSync(file,' ')
 const modified=read(file)
 const m={state:'已完成',changes:1,timeline:[],content:''}
 assert.equal(autoDeliver(p,dir,m),false)
 assert.equal(m.timeline[0].result,'held')
 assert.equal(read(file),modified)
 assert.equal(p.edits.length,1)
})