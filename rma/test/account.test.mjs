import test from 'node:test'
import assert from 'node:assert/strict'
import {createAccount,unlockAccount,resetAccount,accountGate,deadline,WEEK,protectWindows} from '../lib/accounts.mjs'
import {vault} from '../lib/vault.mjs'
import {Project,releaseOutput} from '../lib/project.mjs'
import {modelSpec} from '../lib/providers.mjs'
import {serviceSpec,providers} from '../lib/services.mjs'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {randomBytes} from 'node:crypto'
const pass='test only '+randomBytes(16).toString('hex')
function temp(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tsukuru-account-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 return dir
}
const app=()=>({abort(){},busy:()=>false})
test('private work and output, title encryption, per-user separation, tamper rejection and one-use config recovery',async t=>{
 const base=temp(t)
 const {store:a,recovery}=await createAccount(base,'Alice',pass)
 const {store:b}=await createAccount(base,'Bob',pass)
 await assert.rejects(createAccount(base,'alice',pass))
 await assert.rejects(unlockAccount(base,'Alice','incorrect password'))
 await assert.rejects(createAccount(base,'../bad',pass))
 await assert.rejects(createAccount(base,'bad','short'))
 const project=new Project()
 let folder
 a.run(()=>{
  a.save('test',{data:'secret-first-user'})
  vault(base,project).save({name:'人物/我的机密',body:'secret-first-user'})
  project.run('draft_document',{title:'私有文件',content:'secret-first-user'})
  folder=project.exportFiles(a.output,project.rev)
  assert.ok(fs.existsSync(path.join(folder,'index.tsk')))
 })
 for(const f of fs.readdirSync(a.root,{recursive:true})){
  assert.ok(!f.includes('私有文件')&&!f.includes('我的机密'))
  const file=path.join(a.root,f)
  if(!fs.statSync(file).isFile())continue
  const bytes=fs.readFileSync(file)
  for(const term of [pass,recovery,'secret-first-user','我的机密','私有文件'])assert.equal(bytes.includes(term),false)
 }
 b.run(()=>{
  assert.equal(b.get('test'),undefined)
  assert.equal(vault(base,project).names.length,0)
  assert.throws(()=>releaseOutput(folder,base))
  assert.throws(()=>b.read(path.join(a.work,'test.json')))
  fs.copyFileSync(path.join(a.work,'test.json'),path.join(b.work,'test.json'))
  assert.throws(()=>b.get('test'))
 })
 const file=path.join(a.work,'test.json')
 const data=fs.readFileSync(file);data[data.length-1]^=1;fs.writeFileSync(file,data)
 assert.throws(()=>a.get('test'))
 await assert.rejects(resetAccount(base,'alice','f'.repeat(64),pass))
 const p2=pass+' changed'
 const newCode=await resetAccount(base,'alice',recovery,p2)
 assert.notEqual(recovery,newCode);assert.equal(a.valid(),false)
 await assert.rejects(resetAccount(base,'alice',recovery,pass))
 await assert.rejects(unlockAccount(base,'alice',pass))
 const restored=await unlockAccount(base,'Alice',p2)
 restored.run(()=>{
  assert.equal(vault(base,project).read('我的机密').body,'secret-first-user')
  const dir=releaseOutput(folder,path.join(base,'exported'))
  assert.ok(fs.existsSync(path.join(dir,'review.json')))
 })
 a.close();b.close();restored.close()
 assert.throws(()=>restored.get('profile'))
})
test('Windows DPAPI CurrentUser ticket: restart does not extend seven days, hard expiry blocks live sessions',async t=>{
 if(process.platform!=='win32')return t.skip('Windows only')
 const base=temp(t),start=Date.now()
 let now=start
 const g=()=>accountGate(base,()=>now)
 const first=g()
 const a=await first.auth('/auth/create',{id:'seven-days',password:pass,remember:true},'',app)
 assert.equal(a.remember,true)
 const disk=fs.readFileSync(path.join(base,'remember.bin'))
 assert.ok(!disk.includes(pass)&&!disk.includes('seven-days'))
 assert.ok((await protectWindows(disk,true)).includes('seven-days'))
 first.lock()
 now+=WEEK-1
 const second=g()
 const b=await second.auth('/auth/remember',{},'',app)
 assert.equal(b.until,start+WEEK)
 assert.ok(second.valid(b.session))
 now++
 second.expire()
 assert.equal(second.valid(b.session),false)
 await assert.rejects(g().auth('/auth/remember',{},'',app))
 assert.equal(fs.existsSync(path.join(base,'remember.bin')),false)
 assert.throws(()=>deadline(now,now-1))
 const login=await second.auth('/auth/login',{id:'seven-days',password:pass,remember:true},'',app)
 assert.equal(login.until,now+WEEK)
 await second.auth('/auth/lock',{},login.session,app)
 assert.equal(fs.existsSync(path.join(base,'remember.bin')),false)
 assert.equal(second.valid(login.session),false)
})
test('idle lock, login failure throttling and config-only password recovery',async t=>{
 const base=temp(t)
 let now=Date.now()
 const gate=accountGate(base,()=>now)
 const a=await gate.auth('/auth/create',{id:'U',password:pass},'',app)
 assert.ok(gate.valid(a.session))
 now+=15*60*1000;gate.expire()
 assert.equal(gate.valid(a.session),false)
 await assert.rejects(gate.auth('/auth/reset',{id:'U',recovery:a.recovery},'',app))
 for(let i=0;i<4;i++)await assert.rejects(gate.auth('/auth/login',{id:'U',password:'wrong'},'',app),/账户 ID/)
 await assert.rejects(gate.auth('/auth/login',{id:'U',password:pass},'',app),/频繁/)
 now+=2000
 const login=await gate.auth('/auth/login',{id:'U',password:pass},'',app)
 assert.notEqual(a.session,login.session)
 gate.lock()
})
test('no bundled model IDs, including preconfigured API keys and local endpoints',()=>{
 for(const [id,p] of Object.entries(providers)){
  assert.ok(!p.examples&&!/[^\x00-\x7f]/.test(p.name))
  assert.throws(()=>modelSpec(id,'','dummy'),/模型 ID/)
  for(const [k,c] of Object.entries(p.features)){
   assert.ok(!Object.hasOwn(c,'model'))
   if(k!=='chat'&&c.requiresModel)assert.throws(()=>serviceSpec(k,{provider:id,key:'demo'}),/模型 ID/)
  }
 }
 assert.equal(modelSpec('local','account/Studio_1.2:test','').params.model,'account/Studio_1.2:test')
})

test('backend login required for every workspace endpoint; sessions and saved settings are isolated by account',async t=>{
 const tmp=temp(t)
 const {spawn}=await import('node:child_process')
 const {createInterface}=await import('node:readline')
 const {once}=await import('node:events')
 const {fileURLToPath}=await import('node:url')
 const proc=spawn(process.env.TSUKURU_PYTHON||'python',['server.py','--demo','--no-open'],{
  cwd:fileURLToPath(new URL('..',import.meta.url)),
  env:{...process.env,LOCALAPPDATA:tmp,DEEPSEEK_API_KEY:'sample-unassigned-key',TSUKURU_ENV_ACCOUNT:''},stdio:['ignore','pipe','inherit']})
 t.after(async()=>{if(proc.exitCode===null){const done=once(proc,'exit');proc.kill();await done}})
 let url
 for await(const line of createInterface({input:proc.stdout}))if(line.includes('http://')){url=new URL(line.trim());break}
 const post=async(cmd,b={},session='')=>{
  const r=await fetch(url.origin+'/'+cmd,{method:'POST',headers:{'X-Tsukuru':url.hash.slice(1),'X-Tsukuru-Session':session},body:JSON.stringify(b)})
  return {code:r.status,...await r.json()}
 }
 for(const path of ['state','run','open','models','avatar','vault','live','release','deliveries','apply','follow','memory'])assert.equal((await post(path)).code,401)
 const a=await post('auth/create',{id:'Alice',password:pass})
 const state=await post('state',{},a.session)
 assert.equal(state.account.id,'Alice')
 assert.equal(state.hasKey,false)
 assert.equal((await post('models',{kind:'chat',keep:true,config:{model:'custom-A',provider:'openai',key:'owner-only-key'}},a.session)).code,200)
 assert.equal((await post('memory',{sid:state.sid,revision:'',text:'private-work'},a.session)).code,200)
 const b=await post('auth/create',{id:'Bob',password:pass})
 assert.equal((await post('state',{},a.session)).code,401)
 const bs=await post('state',{},b.session)
 assert.equal(bs.account.id,'Bob');assert.equal(bs.notes.text,'')
 assert.ok(!(await post('models',{},b.session)).chat)
 const forged=await post('release',{sid:bs.sid,folder:'../other-account'},b.session)
 assert.equal(forged.code,400)
 await post('auth/lock',{},b.session)
 assert.equal((await post('state',{},b.session)).code,401)
 const again=await post('auth/login',{id:'Alice',password:pass})
 assert.equal((await post('models',{},again.session)).chat.key,'owner-only-key')
 assert.equal((await post('state',{},again.session)).notes.text,'private-work')
 for(const f of fs.readdirSync(tmp,{recursive:true})){
  const file=path.join(tmp,f)
  if(fs.statSync(file).isFile())assert.ok(!fs.readFileSync(file).includes('owner-only-key'))
 }
})
test('provider-specific advanced options preserve zeroes, protocol envelopes and reserved request fields',async()=>{
 const {customize,parameters}=await import('../lib/parameters.mjs')
 const opts={temperature:0,topP:0.9,maxOutput:800}
 assert.deepEqual(customize({},'chat',opts),{temperature:0,top_p:0.9,max_tokens:800})
 assert.equal(customize({max_tokens:4096},'anthropic',opts).max_tokens,800)
 assert.equal(customize({},'responses',opts).max_output_tokens,800)
 const gem=customize({generationConfig:{responseModalities:['IMAGE']}},'gemini',{...opts,extra:{generationConfig:{seed:42}}})
 assert.deepEqual(gem.generationConfig,{responseModalities:['IMAGE'],temperature:0,topP:0.9,maxOutputTokens:800,seed:42})
 assert.deepEqual(customize({model:'x'},'chat',{}),{model:'x'})
 assert.equal(customize(new FormData(),'openai',{extra:{language:'en'}},'asr').get('language'),'en')
 for(const bad of [{maxOutput:0},{topP:1.1},{temperature:-1},{extra:{model:'x'}},{extra:{tools:[]}},{extra:{headers:{}}},{extra:{stream:true}},JSON.parse('{"extra":{"__proto__":{}}}'),{...opts,extra:{top_p:0.5}}])assert.throws(()=>parameters(bad))
})