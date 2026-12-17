import {accountSecret} from './accounts.mjs'
import {parameters} from './parameters.mjs'
import {randomUUID} from 'node:crypto'
import {check} from './project.mjs'

// The endpoint owns its credentials. No provider fallback or redirects.
export const endpoints={
 deepseek:['DeepSeek','https://api.deepseek.com/chat/completions','chat'],
 openai:['OpenAI','https://api.openai.com/v1/chat/completions','chat'],
 minimax:['MiniMax','https://api.minimaxi.com/v1/chat/completions','chat'],
 ernie:['ERNIE','https://qianfan.baidubce.com/v2/chat/completions','chat'],
 mimo:['MiMo','https://api.xiaomimimo.com/v1/chat/completions','chat'],
 cowagent:['CowAgent','https://api.cowagent.cn/v1/chat/completions','chat'],
 linkai:['LinkAI','https://api.link-ai.tech/v1/chat/completions','chat'],
 local:['本机 · OpenAI 兼容','','chat'],
 qwen:['通义千问 · 百炼','https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions','chat'],
 doubao:['豆包 · 火山方舟','https://ark.cn-beijing.volces.com/api/v3/chat/completions','chat'],
 glm:['智谱 GLM','https://open.bigmodel.cn/api/paas/v4/chat/completions','chat'],
 kimi:['Kimi · 月之暗面','https://api.moonshot.cn/v1/chat/completions','chat'],
 siliconflow:['硅基流动','https://api.siliconflow.cn/v1/chat/completions','chat'],
 openrouter:['OpenRouter','https://openrouter.ai/api/v1/chat/completions','chat'],
 mistral:['Mistral','https://api.mistral.ai/v1/chat/completions','chat'],
 groq:['Groq','https://api.groq.com/openai/v1/chat/completions','chat'],
 compatible:['自定义 · Chat Completions','','chat'],
 responses:['OpenAI · Responses','https://api.openai.com/v1/responses','responses'],
 anthropic:['Anthropic · Claude','https://api.anthropic.com/v1/messages','anthropic'],
 gemini:['Google · Gemini','https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent','gemini']
}
export function modelSpec(provider,model,key,endpoint,plain=false,advanced){
 check(Object.hasOwn(endpoints,provider),'请先接入模型 API。')
 const [label,base,protocol]=endpoints[provider]
 model=typeof model==='string'?model.trim():''
 check(model.length>0&&model.length<=180&&!/[\r\n]/.test(model),'请填写模型 ID。')
 const local=provider==='local',cloud=provider==='deepseek'
 const token=cloud?(key||accountSecret('DEEPSEEK_API_KEY')):local?(key||accountSecret('RMA_LOCAL_KEY')):key
 const localUrl=process.env.RMA_LOCAL_URL||'http://127.0.0.1:11434/v1/chat/completions'
 let address=cloud?base:(endpoint||base||(local?localUrl:'')).trim()
 check(address,'请填写请求地址。')
 if(protocol==='gemini'){
  check(/^[a-z0-9_.-]+$/i.test(model)&&!['.','..'].includes(model),'请输入 Gemini 模型短名。')
  address=address.replace('{model}',model)
 }
 let url
 try{url=new URL(address)}catch{throw Error('请填写完整的模型请求地址。')}
 const loopback=['127.0.0.1','localhost','[::1]'].includes(url.hostname)
 check(!url.username&&!url.password&&!url.hash&&![...url.searchParams.keys()].some(k=>/token|key|secret/i.test(k)),'密钥请填入独立的 API Key 栏。')
 check(!local||loopback,'本机 API 仅支持回环地址。')
 check(url.protocol==='https:'||loopback&&url.protocol==='http:','远程 API 需要 HTTPS。')
 check(loopback||token,'请在模型设置里填写 API Key。')
 if(protocol==='chat'&&/\/v1\/?$/.test(url.pathname))url.pathname=url.pathname.replace(/\/?$/,'/chat/completions')
 check(!plain||protocol==='chat','文本模式仅适用于 Chat Completions。')
 const stream=!plain&&(cloud||local)&&process.env.RMA_STREAM!=='0'
 return {label,url,token,protocol,advanced:parameters(advanced,'chat',protocol),plain:!!plain,params:{model,stream,...(stream?{stream_options:{include_usage:true}}:{})}}
}
function append(rows,role,key,parts){
 if(rows.at(-1)?.role===role)rows.at(-1)[key].push(...parts)
 else rows.push({role,[key]:parts})
}
export function encodeRequest(protocol,token,body,plain=false){
 const headers={'Content-Type':'application/json'}
 if(token){
  if(protocol==='anthropic')headers['x-api-key']=token
  else if(protocol==='gemini')headers['x-goog-api-key']=token
  else headers.Authorization='Bearer '+token
 }
 const {model,tools,messages}=body
 if(protocol==='chat'){
  if(plain){
   const {tools,...rest}=body
   return {headers,payload:rest}
  }
  return {headers,payload:body}
 }
 const system=messages.filter(m=>m.role==='system').map(m=>m.content).join('\n')
 const turns=messages.filter(m=>m.role!=='system')
 const defs=tools.map(x=>x.function)
 if(protocol==='responses'){
  const input=[]
  for(const m of turns){
   if(m.role==='tool')input.push({type:'function_call_output',call_id:m.tool_call_id,output:m.content})
   else if(m.wire)input.push(...m.wire)
   else input.push({role:m.role,content:m.content})
  }
  return {headers,payload:{model,store:false,include:['reasoning.encrypted_content'],instructions:system,input,tools:defs.map(d=>({type:'function',...d,strict:false}))}}
 }
 if(protocol==='anthropic'){
  headers['anthropic-version']='2023-06-01'
  const list=[]
  for(const m of turns){
   if(m.role==='tool')append(list,'user','content',[{type:'tool_result',tool_use_id:m.tool_call_id,content:m.content}])
   else append(list,m.role,'content',m.wire||[{type:'text',text:m.content}])
  }
  return {headers,payload:{model,system,max_tokens:4096,messages:list,tools:defs.map(d=>({name:d.name,description:d.description,input_schema:d.parameters}))}}
 }
 const contents=[],byCall=new Map()
 for(const m of turns){
  if(m.role==='tool'){
   const {name,id}=byCall.get(m.tool_call_id)
   append(contents,'user','parts',[{functionResponse:{name,...(id?{id}:{}),response:{output:m.content}}}])
  }else{
   if(m.wire){
    const ids=m.wire.filter(x=>x.functionCall)
    m.tool_calls.forEach((c,i)=>byCall.set(c.id,ids[i].functionCall))
   }
   append(contents,m.role==='assistant'?'model':'user','parts',m.wire||[{text:m.content}])
  }
 }
 return {headers,payload:{systemInstruction:{parts:[{text:system}]},contents,tools:[{functionDeclarations:defs.map(d=>({name:d.name,description:d.description,parametersJsonSchema:d.parameters}))}]}}
}
export function normalizeReply(protocol,data){
 if(!data||data.error||protocol==='chat')return data
 let usage=data.usage,model=data.model,wire=[],text='',calls=[],invalid=false
 const add=(id,name,args)=>calls.push({id,type:'function',function:{name,arguments:args}})
 if(protocol==='responses'){
  invalid=data.status!=='completed'
  for(const item of data.output||[]){
   if(item.type==='message')text+=(item.content||[]).filter(c=>c.type==='output_text').map(c=>c.text).join('')
   if(item.type==='reasoning'&&item.encrypted_content)wire.push({type:'reasoning',summary:[],encrypted_content:item.encrypted_content})
   if(item.type==='function_call'){
    if(item.status&&item.status!=='completed')invalid=true
    add(item.call_id,item.name,item.arguments)
    wire.push({type:'function_call',name:item.name,call_id:item.call_id,arguments:item.arguments})
   }
  }
 }else if(protocol==='anthropic'){
  invalid=!['end_turn','stop_sequence','tool_use'].includes(data.stop_reason)
  for(const block of data.content||[]){
   if(block.type==='text'){text+=block.text;wire.push({type:'text',text:block.text})}
   if(block.type==='tool_use'){
    add(block.id,block.name,JSON.stringify(block.input))
    wire.push({type:block.type,id:block.id,name:block.name,input:block.input})
   }
  }
  if(usage)usage={...usage,input_tokens:usage.input_tokens==null?null:usage.input_tokens+(usage.cache_creation_input_tokens||0)+(usage.cache_read_input_tokens||0),prompt_cache_hit_tokens:usage.cache_read_input_tokens}
 }else{
  const c=data.candidates?.[0],u=data.usageMetadata
  model=data.modelVersion
  invalid=c?.finishReason!=='STOP'
  for(const part of c?.content?.parts||[]){
   if(part.thought)continue
   if(part.text)text+=part.text
   if(part.functionCall){
    const f=part.functionCall
    add(f.id||randomUUID(),f.name,JSON.stringify(f.args||{}))
   }
   if(part.text||part.functionCall)wire.push(part)
  }
  if(u)usage={input_tokens:u.promptTokenCount,output_tokens:u.candidatesTokenCount==null?null:u.candidatesTokenCount+(u.thoughtsTokenCount||0),total_tokens:u.totalTokenCount,prompt_cache_hit_tokens:u.cachedContentTokenCount,output_tokens_details:{reasoning_tokens:u.thoughtsTokenCount}}
 }
 return {usage,model,choices:[{finish_reason:invalid?'error':calls.length?'tool_calls':'stop',message:{role:'assistant',content:text||null,...(calls.length?{tool_calls:calls,wire}:{})}}]}
}
