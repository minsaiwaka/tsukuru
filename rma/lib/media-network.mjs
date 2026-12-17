import {customize} from './parameters.mjs'
import https from 'node:https'
import {resolve4} from 'node:dns/promises'
import {check} from './project.mjs'
import {reading} from './meter.mjs'
import {normalizeReply} from './providers.mjs'
import {binary64,imageType} from './media-files.mjs'

const limit=36*1024*1024
async function bytes(stream,cap=limit){
 const chunks=[]
 let n=0
 for await(const chunk of stream){
  n+=chunk.length
  check(n<=cap,'响应文件超过上限。')
  chunks.push(chunk)
 }
 check(n,'服务未返回内容。')
 return Buffer.concat(chunks)
}
// Provider storage links are fetched without API headers. Resolve once and pin the public address.
async function download(link,signal){
 const u=new URL(link)
 check(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hostname.startsWith('['),'不支持该素材链接。')
 const ips=await resolve4(u.hostname)
 const address=ips.find(a=>!/^(?:0|10|127|169\.254|172\.(?:1[6-9]|2\d|3[01])|192\.(?:0|168)|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])|198\.(?:1[89]|51)|203\.0|22[4-9]|2[3-5]\d)\./.test(a))
 check(address,'素材链接未解析到公网地址。')
 return new Promise((resolve,reject)=>{
  const r=https.get(u,{agent:false,family:4,signal,lookup:(_host,_options,cb)=>cb(null,address,4)},res=>{
   if(res.statusCode!==200){res.destroy();reject(Error('获取素材失败 HTTP '+res.statusCode));return}
   bytes(res,24*1024*1024).then(resolve,reject)
  })
  r.on('error',()=>reject(Error('下载结果文件失败。')))
 })
}
export function mediaPayload(spec,{text,data,inputs}){
 const {model,format,kind,voice}=spec
 if(kind==='vision'){
  const mimeType=imageType(data),encoded=data.toString('base64'),url='data:'+mimeType+';base64,'+encoded
  if(format==='gemini')return {contents:[{role:'user',parts:[{text},{inlineData:{mimeType,data:encoded}}]}]}
  if(format==='responses')return {model,store:false,input:[{role:'user',content:[{type:'input_text',text},{type:'input_image',image_url:url}]}]}
  if(format==='anthropic')return {model,max_tokens:3000,messages:[{role:'user',content:[{type:'image',source:{type:'base64',media_type:mimeType,data:encoded}},{type:'text',text}]}]}
  return {model,stream:false,messages:[{role:'user',content:[{type:'text',text},{type:'image_url',image_url:{url}}]}]}
 }
 if(kind==='image'){
  if(format==='gemini')return {contents:[{parts:[{text}]}],generationConfig:{responseModalities:['TEXT','IMAGE']}}
  if(format==='dash')return {model,input:{messages:[{role:'user',content:[{text}]}]},parameters:{n:1}}
  if(format==='minimax')return {model,prompt:text,response_format:'base64',n:1}
  return {model,prompt:text,n:1,...(spec.provider==='doubao'?{response_format:'b64_json',size:'2K'}:{})}
 }
 if(kind==='asr'){
  if(format==='dash'||format==='mimo'){
   const audio='data:audio/wav;base64,'+data.toString('base64')
   const content=[{type:'input_audio',input_audio:{data:audio}}]
   if(format==='dash')return {model,input:{messages:[{role:'user',content:model.startsWith('qwen3-')?[{audio}]:content}]},parameters:{result_format:'message',asr_options:{enable_lid:true}}}
   return {model,messages:[{role:'user',content}],asr_options:{language:'auto'}}
  }
  const form=new FormData()
  form.append('file',new Blob([data],{type:'audio/wav'}),'dialogue.wav')
  if(format!=='deepseek')form.append('model',model)
  return form
 }
 if(kind==='tts'){
  if(format==='deepseek')return {text,voice_id:voice,format:'wav'}
  if(format==='minimax')return {model,text,stream:false,output_format:'hex',voice_setting:{voice_id:voice},audio_setting:{format:'mp3'}}
  if(format==='mimo')return {model,messages:[{role:'assistant',content:text}],audio:{format:'wav',voice}}
  if(format==='dash')return {model,input:{text,voice,language_type:'Auto'}}
  return {model,input:text,voice,...(spec.provider==='openai'?{response_format:'wav'}:{})}
 }
 if(kind==='embedding'){
  if(format==='gemini')return {model:'models/'+model,content:{parts:[{text:inputs[0]}]}}
  if(format==='ark')return {model,input:[{type:'text',text:inputs[0]}],encoding_format:'float'}
  return {model,input:inputs}
 }
 throw Error('Unknown capability')
}
function usage(spec,raw){
 if(spec.format==='gemini'&&raw?.usageMetadata)return normalizeReply('gemini',raw).usage
 if(spec.format==='anthropic'&&raw?.usage)return normalizeReply('anthropic',raw).usage
 const u=raw?.usage
 if(spec.kind==='embedding'&&u?.total_tokens!=null)return {...u,prompt_tokens:u.prompt_tokens??u.total_tokens}
 return u
}
export function decodeMedia(spec,raw){
 const {kind,format}=spec
 check(raw&&!raw.error&&(!raw.base_resp||!raw.base_resp.status_code),'服务未完成请求，请检查模型、权限和输入格式。')
 const choice=raw.choices?.[0]
 const parts=raw.candidates?.[0]?.content?.parts||[]
 const dash=raw.output?.choices?.[0]?.message?.content
 if(kind==='vision'||kind==='asr'){
  let result
  if(kind==='vision'){
   const c=normalizeReply(format,raw)?.choices?.[0]
   check(!['length','error','content_filter'].includes(c?.finish_reason),'画面分析结果被截断或阻止。')
   result=c?.message?.content
  }else result=raw.text??raw.output?.text??dash??choice?.message?.content
  if(Array.isArray(result))result=result.map(p=>p.text||'').join('\n')
  check(typeof result==='string'&&result.trim(),'未返回可读取的文字。')
  return result.trim()
 }
 if(kind==='embedding'){
  if(format==='gemini')return [raw.embedding?.values]
  if(format==='ark'&&raw.data?.embedding)return [raw.data.embedding]
  check(Array.isArray(raw.data),'向量响应异常。')
  const ordered=[]
  raw.data.forEach((row,i)=>{
   const index=row.index??i
   check(Number.isInteger(index)&&index>=0&&index<raw.data.length&&!Object.hasOwn(ordered,index)&&Array.isArray(row.embedding),'向量索引无效。')
   ordered[index]=row.embedding
  })
  return ordered
 }
 if(Buffer.isBuffer(raw))return raw
 if(kind==='image'){
  const part=parts.find(p=>p.inlineData||p.inline_data)
  const data=part?.inlineData?.data||part?.inline_data?.data||raw.data?.[0]?.b64_json||raw.data?.image_base64?.[0]||raw.b64_json
  if(data)return binary64(data)
  const link=raw.data?.[0]?.url||raw.data?.image_urls?.[0]||dash?.[0]?.image||raw.output?.results?.[0]?.url
  if(typeof link==='string')return link.startsWith('data:')?binary64(link):{link}
 }else{
  if(format==='minimax'&&typeof raw.data?.audio==='string'&&raw.data.audio.length%2===0&&/^[0-9a-f]+$/i.test(raw.data.audio))return Buffer.from(raw.data.audio,'hex')
  const out=raw.output?.audio
  const encoded=choice?.message?.audio?.data||out?.data||raw.audio?.data||raw.data?.b64_json
  if(encoded)return binary64(encoded)
  if(out?.url||raw.data?.url)return {link:out?.url||raw.data.url}
 }
 throw Error('没有取得素材，请核对模型和响应格式。')
}
export async function requestService(spec,args,signal,emit){
 const {format,token,kind,model,url}=spec
 const payload=customize(mediaPayload(spec,args),format,spec.advanced,kind)
 const form=payload instanceof FormData
 const headers=form?{}:{'Content-Type':'application/json'}
 if(format==='anthropic')headers['anthropic-version']='2023-06-01'
 if(token){
  if(format==='gemini')headers['x-goog-api-key']=token
  else if(format==='anthropic')headers['x-api-key']=token
  else headers.Authorization='Bearer '+token
 }
 const deadline=AbortSignal.timeout(kind==='image'?180000:90000)
 const cancel=signal?AbortSignal.any([signal,deadline]):deadline
 let raw
 cancel.throwIfAborted()
 emit({type:'requesting',model,kind,provider:spec.provider})
 try{
  const response=await fetch(url,{method:'POST',redirect:'error',signal:cancel,headers,body:form?payload:JSON.stringify(payload)})
  emit({type:'http',kind,provider:spec.provider,status:response.status,attempt:1})
  if(!response.ok){
   await response.body?.cancel()
   throw Error([spec.provider,model].filter(Boolean).join(' · ')+' · HTTP '+response.status)
  }
  const buf=await bytes(response.body)
  if(['tts','image'].includes(kind)&&!response.headers.get('content-type')?.includes('json')&&buf[0]!==123)raw=buf
  else try{raw=JSON.parse(buf.toString('utf8'))}catch{throw Error('模型响应不是有效的 JSON。')}
  const result=decodeMedia(spec,raw)
  return typeof result?.link==='string'?await download(result.link,cancel):result
 }catch(e){
  signal?.throwIfAborted()
  if(deadline.aborted)throw Error('模型请求超时。')
  if(e instanceof TypeError)throw Error('服务连接或响应格式错误，请检查接口配置。')
  throw e
 }finally{
  emit({type:'usage',reading:{...reading(usage(spec,raw),raw?.model||model),kind,provider:spec.provider}})
 }
}

