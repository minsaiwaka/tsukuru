import {customize} from './parameters.mjs'
import {encodeRequest,normalizeReply} from './providers.mjs'
import {Worker} from 'node:worker_threads'
import {withDeadline,formatValidationPath} from '../vendor/bounds.mjs'
import {check} from './project.mjs'
import {streamReply} from './stream.mjs'
import {reading} from './meter.mjs'
import {setTimeout as sleep} from 'node:timers/promises'
export function validate(schema,v,path='',depth=0){
 const at=formatValidationPath(path)
 const fail=message=>{throw Error(at+' '+message)}
 if(depth>10)fail('嵌套太深。')
 if(schema.enum&&!schema.enum.includes(v))fail('应选择 '+schema.enum.join('、'))
 if(schema.type==='object'){
  if(!v||typeof v!=='object'||Array.isArray(v))fail('应为对象。')
  for(const key of schema.required||[])if(!Object.hasOwn(v,key))fail('缺少 '+key)
  for(const [k,x] of Object.entries(v)){
   if(['__proto__','constructor','prototype'].includes(k))fail('非法字段。')
   if(Object.hasOwn(schema.properties||{},k))validate(schema.properties[k],x,path+'/'+k,depth+1)
   else if(schema.additionalProperties===false)fail('未知字段 '+k)
  }
 }else if(schema.type==='array'){
  if(!Array.isArray(v)||v.length<(schema.minItems??0)||v.length>(schema.maxItems??2000))fail('数组长度或类型错误。')
  if(schema.items)v.forEach((x,i)=>validate(schema.items,x,path+'/'+i,depth+1))
 }else if(schema.type==='integer'||schema.type==='number'){
  if(!Number.isFinite(v)||schema.type==='integer'&&!Number.isSafeInteger(v)||v<(schema.minimum??-Infinity)||v>(schema.maximum??Infinity))fail('数值类型或范围错误。')
 }else if(schema.type&&typeof v!==schema.type)fail('需要 '+schema.type)
 else if(typeof v==='string'&&(v.length<(schema.minLength??0)||v.length>(schema.maxLength??16000)))fail('字符串长度错误。')
}
export async function extension(url,args,p,signal){
 signal?.throwIfAborted()
 const {common,system,version}=p
 const maps=new Map([...p.maps].map(([id,{data,...m}])=>[id,m]))
 const worker=new Worker(new URL('./worker.mjs',import.meta.url),{workerData:{url,args,state:{maps,common,system,version}},env:{},execArgv:[],stdout:true,stderr:true,resourceLimits:{maxOldGenerationSizeMb:128}})
 worker.stdout.resume();worker.stderr.resume()
 let cancel
 try{
  const task=new Promise((resolve,reject)=>{
   cancel=()=>reject(Error('取消执行。'))
   signal?.addEventListener('abort',cancel,{once:true})
   worker.once('message',v=>v.error?reject(Error(v.error)):resolve(v.result))
   worker.once('error',reject)
   worker.once('exit',()=>reject(Error('插件未返回结果。')))
  })
  return await withDeadline(task,8000,'插件执行超过 8 秒，已停止。')
 }finally{signal?.removeEventListener('abort',cancel);await worker.terminate()}
}
export async function request(url,token,body,signal,emit,protocol='chat',plain=false,advanced){
 const {headers,payload:encoded}=encodeRequest(protocol,token,body,plain)
 const payload=customize(encoded,protocol,advanced)
 for(let n=0;n<3;n++){
  signal?.throwIfAborted()
  emit({type:"requesting",model:body.model})
  let reported=false
  const report=data=>{
   if(reported)return
   reported=true
   emit({type:'usage',reading:reading(data?.usage,data?.model||body.model)})
  }
  try{
  const timer=AbortSignal.timeout(90000)
  let res
  try{
   res=await fetch(url,{method:'POST',redirect:'error',signal:signal?AbortSignal.any([timer,signal]):timer,headers,body:JSON.stringify(payload)})
  }catch(e){
   signal?.throwIfAborted()
   throw Object.assign(Error(timer.aborted?'模型请求超时。':'连接模型失败。请核对接口地址、本地服务及网络。'),{code:'PROVIDER_UNAVAILABLE',cause:e})
  }
  emit({type:'http',status:res.status,attempt:n+1})
  if(!res.ok&&n<2&&[429,502,503,504].includes(res.status)){
   const retry=res.headers.get('retry-after')?.trim()||''
   const wait=/^\d+(\.\d+)?$/.test(retry)?Number(retry)*1000:Date.parse(retry)-Date.now()
   if(wait>8000){
    await res.body?.cancel()
    throw Object.assign(Error('模型要求等待 '+Math.ceil(wait/1000)+' 秒后再试。'),{code:'PROVIDER_UNAVAILABLE'})
   }
   const delay=Math.max(400*2**n,wait||0)
   try{report(await res.json())}catch{report()}
   emit({type:'status',label:'模型返回 HTTP '+res.status+'，'+(delay/1000)+' 秒后重试 '+(n+1)+'/2'})
   await sleep(delay,undefined,{signal})
   continue
  }
  const sse=res.ok&&res.headers.get('content-type')?.includes('text/event-stream')
  let raw
  try{raw=sse?await streamReply(res,emit,report):await res.json().catch(()=>null)}
  catch(error){
   if(signal?.aborted)throw error
   if(sse)throw Object.assign(Error('模型流中断，未执行不完整的工具请求。'),{code:'PROVIDER_UNAVAILABLE'})
   throw error
  }
  if(res.ok&&!raw)throw Object.assign(Error('模型响应不完整。'),{code:'PROVIDER_UNAVAILABLE'})
  const data=res.ok?normalizeReply(protocol,raw):raw
  report(data)
  signal?.throwIfAborted()
  if([400,413,422].includes(res.status)&&/context_length_exceeded|maximum context|context window|input is too long|上下文.*(长度|超限)/i.test(JSON.stringify(data?.error||{}))){
   throw Object.assign(Error('上下文仍超出模型限制，请使用更大上下文或缩小任务。'),{code:'CONTEXT_LIMIT'})
  }
  if([429,502,503,504].includes(res.status))throw Object.assign(Error('模型返回 HTTP '+res.status+'，两次重试未成功。'),{code:'PROVIDER_UNAVAILABLE'})
  check(res.ok,'模型接口返回 '+res.status+'。'+({400:'请检查模型 ID 和工具调用支持。',401:'密钥未通过验证。',402:'API 余额不足。',429:'请求频率过高。'}[res.status]||'请检查服务配置。'))
  const choice=data?.choices?.[0]
  check(choice?.message?.role==='assistant','模型服务没有返回 assistant 消息。')
  check(!['length','content_filter','error'].includes(choice.finish_reason),'回复被截断或阻止，未执行本批工具。请缩小单次任务。')
  const calls=choice.message.tool_calls||[]
  check(Array.isArray(calls)&&calls.length<=24,'工具批次格式错误或数量过多。')
  check(!plain||!calls.length,'纯对话模式不执行工具。')
  for(const c of calls)check(c.id&&typeof c.id==='string'&&c.function?.name&&typeof c.function.arguments==='string','模型返回的工具调用格式不完整。')
  return choice.message
  }finally{report()}
 }
}
