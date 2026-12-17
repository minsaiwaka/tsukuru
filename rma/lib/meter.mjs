// Only normalize fields reported by the model endpoint. A missing field is not zero.
const count=n=>Number.isSafeInteger(n)&&n>=0?n:null
export function reading(raw={},model=''){
 const u=raw||{}
 const input=count(u.prompt_tokens??u.input_tokens),output=count(u.completion_tokens??u.output_tokens)
 const total=count(u.total_tokens)??(input!=null&&output!=null?input+output:null)
 const cache=count(u.prompt_cache_hit_tokens??u.prompt_tokens_details?.cached_tokens??u.input_tokens_details?.cached_tokens)
 const reasoning=count(u.completion_tokens_details?.reasoning_tokens??u.output_tokens_details?.reasoning_tokens)
 return {model:String(model).slice(0,120),input,output,total,cache,reasoning}
}
export function totals(rows){
 const sum=k=>rows.length===0?0:rows.every(r=>r[k]!=null)?rows.reduce((n,r)=>n+r[k],0):null
 return {requests:rows.length,input:sum('input'),output:sum('output'),cache:sum('cache'),reasoning:sum('reasoning'),total:sum('total'),known:rows.reduce((n,r)=>n+(r.total??0),0),missing:rows.filter(r=>r.total==null).length}
}
