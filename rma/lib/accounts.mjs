import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash,randomBytes,randomUUID,createCipheriv,createDecipheriv,scrypt,timingSafeEqual} from 'node:crypto'
import {AsyncLocalStorage} from 'node:async_hooks'
import {promisify} from 'node:util'
import {spawn} from 'node:child_process'

const derive=promisify(scrypt)
export const WEEK=7*24*60*60*1000
const IDLE=15*60*1000
const storage=new AsyncLocalStorage()
export const owner=()=>storage.getStore()
export const accountBase=path.join(process.env.LOCALAPPDATA||os.homedir(),'Tsukuru')
const sha=b=>createHash('sha256').update(b).digest('hex')
const assert=(ok,msg='本地账户数据异常。')=>{if(!ok)throw Error(msg)}
const token=()=>randomBytes(32).toString('base64url')
const header=Buffer.from('TSK1')
function seal(key,aad,value){
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv)
 c.setAAD(Buffer.from(aad))
 const enc=Buffer.concat([c.update(value),c.final()])
 return Buffer.concat([header,iv,c.getAuthTag(),enc])
}
function unseal(key,aad,bytes){
 assert(bytes.length>=32&&bytes.subarray(0,4).equals(header))
 const d=createDecipheriv('aes-256-gcm',key,bytes.subarray(4,16))
 d.setAAD(Buffer.from(aad));d.setAuthTag(bytes.subarray(16,32))
 return Buffer.concat([d.update(bytes.subarray(32)),d.final()])
}
export function atomic(file,data,create=false){
 fs.mkdirSync(path.dirname(file),{recursive:true})
 const tmp=file+'.'+randomUUID()+'.tmp'
 try{
  fs.writeFileSync(tmp,data,{flag:'wx',flush:true,mode:0o600})
  if(create)fs.linkSync(tmp,file)
  else fs.renameSync(tmp,file)
 }finally{fs.rmSync(tmp,{force:true})}
}
export function normalizeId(id){
 assert(typeof id==='string','请输入账户 ID。')
 id=id.trim().normalize('NFKC')
 assert(/^[\p{L}\p{N}_-]{1,40}$/u.test(id),'ID 限 1–40 个文字、数字、下划线或短横线。')
 return id
}
export function accountSecret(name){
 const store=owner()
 if(!store)return process.env[name]
 if(!process.env.TSUKURU_ENV_ACCOUNT)return ''
 const id=process.env.TSUKURU_ENV_ACCOUNT.trim().normalize('NFKC').toLowerCase()
 return sha(id)===store.uid?process.env[name]:''
}
export function validatePassword(password){
 assert(typeof password==='string'&&[...password].length>=15&&password.length<=512&&password.trim(),'密码需 15–512 个字符。')
}
function location(base,id){
 const uid=sha(normalizeId(id).toLowerCase())
 const root=path.join(base,'accounts',uid)
 return {uid,root,file:path.join(root,'account.json')}
}
const kdf=(password,salt)=>derive(password,salt,32,{N:131072,r:8,p:1,maxmem:192*1024*1024})
async function envelope(uid,password,dataKey){
 validatePassword(password)
 const salt=randomBytes(16),recovery=randomBytes(32),key=await kdf(password,salt)
 try{
  const meta={version:1,salt:salt.toString('base64'),
   password:seal(key,'password/'+uid,dataKey).toString('base64'),
   recovery:seal(recovery,'recovery/'+uid,dataKey).toString('base64')}
  return {meta,recovery:recovery.toString('hex').match(/.{8}/g).join('-')}
 }finally{key.fill(0);recovery.fill(0)}
}
function readMeta(file){
 const m=JSON.parse(fs.readFileSync(file,'utf8'))
 assert(m.version===1&&Buffer.from(m.salt,'base64').length===16)
 return m
}
function openStore(base,id,key,meta){
 const {root,uid,file}=location(base,id)
 const work=path.join(root,'work'),output=path.join(root,'output')
 let closed=false
 function relative(f){
  assert(!closed,'账户已锁定。')
  const rel=path.relative(root,path.resolve(f)).replaceAll('\\','/')
  assert(/^(work|output)\//.test(rel)&&!rel.includes('../'))
  return uid+'/'+rel
 }
 const api={uid,root,work,output,revision:sha(JSON.stringify(meta)),
  valid(){
   try{return !closed&&api.revision===sha(JSON.stringify(readMeta(file)))}catch{return false}
  },
  close(){closed=true;key.fill(0)},
  run(fn){return storage.run(api,fn)},
  read(f){return unseal(key,relative(f),fs.readFileSync(f))},
  write(f,b,create=false){atomic(f,seal(key,relative(f),b),create)},
  get(name,fallback){
   assert(/^[a-z0-9_-]+$/i.test(name))
   const f=path.join(work,name+'.json')
   return fs.existsSync(f)?JSON.parse(api.read(f).toString('utf8')):fallback
  },
  save(name,v){
   assert(/^[a-z0-9_-]+$/i.test(name))
   api.write(path.join(work,name+'.json'),JSON.stringify(v))
  },
  ticket(issued){return Buffer.from(JSON.stringify({id,revision:api.revision,issued,key:key.toString('base64')}))}
 }
 return api
}
export async function createAccount(base,id,password){
 id=normalizeId(id)
 const {root,uid,file}=location(base,id)
 assert(!fs.existsSync(root),'此 ID 已存在。')
 const key=randomBytes(32)
 try{
  const {meta,recovery}=await envelope(uid,password,key)
  fs.mkdirSync(path.dirname(root),{recursive:true})
  fs.mkdirSync(root,{mode:0o700})
  fs.mkdirSync(path.join(root,'work'))
  fs.mkdirSync(path.join(root,'output'))
  const store=openStore(base,id,key,meta)
  store.save('profile',{id})
  atomic(file,JSON.stringify(meta),true)
  return {store,recovery}
 }catch(e){key.fill(0);throw e}
}
export async function unlockAccount(base,id,password){
 const {uid,file}=location(base,id)
 assert(typeof password==='string'&&password.length<=512)
 const meta=fs.existsSync(file)?readMeta(file):null
 const key=await kdf(password,meta?Buffer.from(meta.salt,'base64'):randomBytes(16))
 try{
  assert(meta)
  const store=openStore(base,id,unseal(key,'password/'+uid,Buffer.from(meta.password,'base64')),meta)
  assert(store.valid()&&store.get('profile')?.id)
  return store
 }finally{key.fill(0)}
}
// Called only by config/reset.mjs. There is no password-reset HTTP route.
export async function resetAccount(base,id,code,password){
 const {uid,file}=location(base,id)
 const meta=readMeta(file),clean=String(code).replace(/[-\s]/g,'')
 assert(/^[0-9a-f]{64}$/i.test(clean),'恢复码格式错误。')
 const key=unseal(Buffer.from(clean,'hex'),'recovery/'+uid,Buffer.from(meta.recovery,'base64'))
 try{
  const next=await envelope(uid,password,key)
  assert(JSON.stringify(readMeta(file))===JSON.stringify(meta),'账户已变化。')
  atomic(file,JSON.stringify(next.meta))
  fs.rmSync(path.join(base,'remember.bin'),{force:true})
  return next.recovery
 }finally{key.fill(0)}
}
// CurrentUser DPAPI. No credentials in command-line arguments or environment variables.
export function protectWindows(data,unprotect=false){
 return new Promise((resolve,reject)=>{
  const script='$ErrorActionPreference="Stop";Add-Type -AssemblyName System.Security;$b=[Convert]::FromBase64String([Console]::In.ReadToEnd());$x=[Security.Cryptography.ProtectedData]::'+(unprotect?'Unprotect':'Protect')+'($b,[Text.Encoding]::UTF8.GetBytes("Tsukuru/local/v1"),[Security.Cryptography.DataProtectionScope]::CurrentUser);[Console]::Write([Convert]::ToBase64String($x))'
  const cmd=path.join(process.env.SystemRoot||'C:/Windows','System32/WindowsPowerShell/v1.0/powershell.exe')
  const child=spawn(cmd,['-NoProfile','-NonInteractive','-Command',script],{stdio:['pipe','pipe','ignore'],windowsHide:true,timeout:10000})
  let text=''
  const failed=()=>reject(Error('Windows 无法保护登录凭据。'))
  child.on('error',failed);child.stdin.on('error',failed)
  child.stdout.on('data',x=>text+=x)
  child.on('close',code=>code||!text.trim()?failed():resolve(Buffer.from(text.trim(),'base64')))
  child.stdin.end(data.toString('base64'))
 })
}
export function deadline(issued,now){
 assert(Number.isSafeInteger(issued)&&issued<=now&&now<issued+WEEK,'需要重新输入密码。')
 return issued+WEEK
}
export function accountGate(base=accountBase,clock=Date.now,protect=protectWindows,build){
 let current=null,busy=false,failures=0,next=0
 const ticket=path.join(base,'remember.bin')
 function revoke(){fs.rmSync(ticket,{force:true})}
 function lock(){
  if(!current)return
  const s=current;current=null
  s.app.abort()
  if(!s.open)s.store.close()
 }
 function expire(){
  if(!current)return
  const now=clock()
  if(now<current.issued||now>=current.until||!current.store.valid()||
     (!current.remember&&!current.app.busy()&&now-current.last>=IDLE))lock()
 }
 function matches(value){
  return !!(current&&typeof value==='string'&&/^[\w-]{43}$/.test(value)&&timingSafeEqual(Buffer.from(value),Buffer.from(current.sid)))
 }
 const status=()=>({registered:fs.existsSync(path.join(base,'accounts'))&&fs.readdirSync(path.join(base,'accounts')).some(f=>/^[a-f0-9]{64}$/.test(f)),remembered:fs.existsSync(ticket)})
 async function auth(route,body,session,start){
  expire()
  if(route==='/auth/status')return {...status(),active:matches(session)}
  if(route==='/auth/lock'){
   assert(matches(session),'账户已锁定。')
   lock();revoke();return {locked:true}
  }
  assert(['/auth/create','/auth/login','/auth/remember'].includes(route),'无效的账户操作。')
  assert(!busy&&!current?.app.busy(),'另一个请求正在处理。')
  assert(clock()>=next,'尝试过于频繁，请稍后再试。')
  busy=true
  let store,recovery,issued=clock(),remember=false
  try{
   if(route==='/auth/remember'){
    assert(!current&&fs.existsSync(ticket),'需要输入密码。')
    try{
     const data=await protect(fs.readFileSync(ticket),true)
     let v
     try{v=JSON.parse(data.toString())}finally{data.fill(0)}
     issued=v.issued;deadline(issued,clock())
     const meta=readMeta(location(base,v.id).file)
     store=openStore(base,v.id,Buffer.from(v.key,'base64'),meta)
     assert(store.revision===v.revision&&store.get('profile')?.id)
     remember=true
    }catch{revoke();throw Error('需要重新输入密码。')}
   }else{
    if(route==='/auth/create')({store,recovery}=await createAccount(base,body.id,body.password))
    else try{store=await unlockAccount(base,body.id,body.password)}
    catch{
     if(++failures>=4)next=clock()+Math.min(60000,1000*2**Math.min(failures-4,6))
     throw Error('账户 ID 或密码错误。')
    }
    revoke()
    if(body.remember===true){
     const data=store.ticket(issued)
     try{atomic(ticket,await protect(data));remember=true}catch{remember=false}finally{data.fill(0)}
    }
   }
   failures=0;next=0
   const until=deadline(issued,clock())
   assert(store.valid()&&!current?.app.busy())
   const app=store.run(()=>start(store))
   lock()
   current={store,app,issued,until,remember,sid:token(),last:clock(),open:0}
   return {session:current.sid,until,remember,recovery}
  }catch(e){store?.close();throw e}finally{busy=false}
 }
 async function handle(req,res,json,b){
  expire()
  const session=req.headers['x-tsukuru-session']
  if(req.url.startsWith('/auth/'))return json(await auth(req.url,b,session,build))
  if(!matches(session)){res.statusCode=401;return json({error:'账户已锁定。'})}
  const s=current
  if(req.url!=='/live'&&req.url!=='/ping')s.last=clock()
  if(req.url==='/ping'||req.url==='/activity')return json({until:s.until,remember:s.remember})
  s.open++
  try{return await s.store.run(()=>s.app.handle(req,res,obj=>{if(s===current)json(obj);else res.end()},b))}
  finally{if(!--s.open&&s!==current)s.store.close()}
 }
 return {handle,auth,expire,lock,valid:matches}
}
