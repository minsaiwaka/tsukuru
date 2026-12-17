// User-supplied generation parameters are applied after the provider envelope is built.
const reserved=new Set(['model','messages','contents','instructions','system','systeminstruction','tools','toolchoice','functions','input','file','text','prompt','voice','voiceid','audio','stream','streamoptions','url','endpoint','headers','store','key','apikey','authorization','accesstoken','token','password','n','numimages','candidatecount','numberofimages','responsemodalities'])
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v)
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
function inspect(v,depth=0){
 check(depth<=10,'JSON 嵌套过深。')
 if(typeof v==='number')check(Number.isFinite(v),'参数必须是有限数值。')
 if(v&&typeof v==='object')for(const [k,x] of Object.entries(v)){
  const name=k.toLowerCase().replace(/[-_]/g,'')
  check(k&&k.length<=128&&!['__proto__','constructor','prototype'].includes(k)&&!reserved.has(name),'保留参数 · '+k.slice(0,80))
  inspect(x,depth+1)
 }
}
export function parameters(raw={},kind='chat',format='chat'){
 check(object(raw)&&Object.keys(raw).every(k=>['temperature','topP','maxOutput','extra'].includes(k)),'高级参数格式错误。')
 const out={},extra=raw.extra??{}
 check(object(extra)&&JSON.stringify(extra).length<=8000,'请填写 JSON 对象，最多 8000 字符。')
 inspect(extra)
 for(const [k,min,max] of [['temperature',0,2],['topP',0,1],['maxOutput',1,Number.MAX_SAFE_INTEGER]]){
  if(raw[k]===undefined)continue
  const v=raw[k]
  check(['chat','vision'].includes(kind)&&Number.isFinite(v)&&v>=min&&v<=max&&(k!=='maxOutput'||Number.isSafeInteger(v)),'参数超出范围 · '+k)
  out[k]=v
 }
 const opts=format==='gemini'?extra.generationConfig:extra
 if(opts!==undefined)check(object(opts),'generationConfig 需要 JSON 对象。')
 for(const [k,names] of [['temperature',['temperature']],['topP',['topP','top_p']],['maxOutput',['max_tokens','max_completion_tokens','max_output_tokens','maxOutputTokens']]]){
  if(out[k]!=null)check(!names.some(n=>Object.hasOwn(opts||{},n)),'重复参数 · '+k)
 }
 if(Object.keys(extra).length)out.extra=extra
 return out
}
function merge(a,b){
 const result={...a}
 for(const [k,v] of Object.entries(b))result[k]=object(a[k])&&object(v)?merge(a[k],v):v
 return result
}
export function customize(body,format,settings,kind='chat'){
 const {temperature,topP,maxOutput,extra={}}=parameters(settings,kind,format)
 if(body instanceof FormData){
  for(const [k,v] of Object.entries(extra)){
   check(['string','boolean','number'].includes(typeof v),'文件上传接口只允许简单参数。')
   body.set(k,String(v))
  }
  return body
 }
 const out=merge(body,extra)
 const gem=format==='gemini'
 if(gem&&(temperature!=null||topP!=null||maxOutput!=null))out.generationConfig={...out.generationConfig}
 const target=gem?out.generationConfig:out
 if(temperature!=null)target.temperature=temperature
 if(topP!=null)target[gem?'topP':'top_p']=topP
 if(maxOutput!=null)target[gem?'maxOutputTokens':format==='responses'?'max_output_tokens':'max_tokens']=maxOutput
 return out
}
