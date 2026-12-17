import {accountSecret} from './accounts.mjs'
import {parameters} from './parameters.mjs'
import {check,hash} from './project.mjs'
import {endpoints} from './providers.mjs'
export const kinds=['vision','image','asr','tts','embedding']
const defaults={image:'images/generations',asr:'audio/transcriptions',tts:'audio/speech',embedding:'embeddings'}
const gem='https://generativelanguage.googleapis.com/v1beta/models/{model}:'
const dash='https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation'
// This registry describes the request adapters. Only the user supplies model IDs.
const rows={}
function add(id,name,supported=['vision'],overrides={},base=''){
 const [,chat,format]=endpoints[id]
 base=base||chat.replace(/\/chat\/completions$/,'')
 const features={chat:{endpoint:chat,format}}
 for(const kind of supported){
  const standard=kind==='vision'?chat:base+'/'+defaults[kind]
  const [endpoint,wire]=overrides[kind]||[standard,kind==='vision'?format:'openai']
  features[kind]={endpoint,format:wire,requiresModel:wire!=='deepseek'}
 }
 rows[id]={name,features}
}
add('deepseek','DeepSeek',['vision','asr','tts'],{
 asr:['https://api.deepseek.com/v1/tools/asr','deepseek'],tts:['https://api.deepseek.com/v1/tools/tts','deepseek']})
add('anthropic','Anthropic')
add('openai','OpenAI',kinds)
add('gemini','Google',['vision','image','embedding'],{
 image:[gem+'generateContent','gemini'],embedding:[gem+'embedContent','gemini']})
add('minimax','MiniMax',['vision','image','tts'],{
 image:['https://api.minimaxi.com/v1/image_generation','minimax'],tts:['https://api.minimaxi.com/v1/t2a_v2','minimax']})
add('glm','Zhipu AI',['vision','asr','tts','embedding'])
add('qwen','Alibaba Cloud',kinds,{image:[dash,'dash'],asr:[dash,'dash'],tts:[dash,'dash']})
add('kimi','Moonshot AI')
add('doubao','Volcengine',['vision','image','embedding'],{
 embedding:['https://ark.cn-beijing.volces.com/api/v3/embeddings/multimodal','ark']})
add('ernie','Baidu')
add('mimo','Xiaomi',['vision','asr','tts'],{
 asr:[endpoints.mimo[1],'mimo'],tts:[endpoints.mimo[1],'mimo']})
add('cowagent','CowAgent',kinds)
add('linkai','LinkAI',kinds)
for(const id of ['siliconflow','openrouter','mistral','groq'])add(id,id==='siliconflow'?'SiliconFlow':endpoints[id][0])
add('local','Local',kinds,{vision:['http://127.0.0.1:11434/v1/chat/completions','chat']},'http://127.0.0.1:11434/v1')
add('compatible','Custom',kinds,{vision:['','chat'],image:['','openai'],asr:['','openai'],tts:['','openai'],embedding:['','openai']})
add('responses','OpenAI')
export const providers=rows
export function serviceSpec(kind,c={}){
 const {provider,model='',voice='',key=''}=c
 const preset=Object.hasOwn(rows,provider)&&rows[provider].features[kind]
 check(kinds.includes(kind)&&preset,'此服务未适配该能力。')
 check([model,voice,key].every(s=>typeof s==='string'&&!/[\r\n]/.test(s))&&model.length<=180&&voice.length<=180,'模型或音色配置错误。')
 const id=preset.requiresModel?model.trim():''
 check(!preset.requiresModel||id,'请填写模型 ID。')
 const format=preset.format
 if(format==='gemini')check(/^[A-Za-z0-9_-][a-zA-Z0-9_.-]*$/.test(id),'请输入 Gemini 模型短名。')
 const address=(c.endpoint||preset.endpoint).trim()
 let url
 try{url=new URL(address.replace('{model}',id))}catch{throw Error('请填写完整的请求地址。')}
 const loopback=['127.0.0.1','localhost','[::1]'].includes(url.hostname)
 check((loopback&&url.protocol==='http:'||url.protocol==='https:')&&!url.hash&&!url.username&&!url.password&&!url.search,'请输入不含密钥、查询或片段的 HTTPS 接口地址。本机允许 HTTP。')
 check(provider!=='local'||loopback,'本机接口仅支持回环地址。')
 if(/\/v1\/?$/.test(url.pathname)&&['openai','chat'].includes(format))url.pathname=url.pathname.replace(/\/?$/,'/'+(defaults[kind]||'chat/completions'))
 const builtIn=provider==='deepseek'&&address===preset.endpoint
 const token=key.trim()||(builtIn?accountSecret('DEEPSEEK_API_KEY'):'')
 check(loopback||token,'请为该能力填写 API Key。')
 const speaker=kind==='tts'?voice.trim():''
 check(kind!=='tts'||speaker,'请填写配音音色。')
 const advanced=parameters(c.advanced,kind,format)
 return {kind,provider,model:id,voice:speaker,url,token,format,advanced,identity:hash(JSON.stringify([kind,provider,id,url.href,speaker,advanced]))}
}

