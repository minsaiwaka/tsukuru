import {check} from './project.mjs'
// Only visible assistant text is forwarded. Tool fragments are accumulated per index.
export async function streamReply(response,emit,report){
 const calls=new Map(),decoder=new TextDecoder()
 let reasoning='',pending='',reason='',content='',ended=false,usage,model,bytes=0
 function line(raw){
  const s=raw.trim()
  if(!s.startsWith('data:'))return
  const body=s.slice(5).trim()
  if(body==='[DONE]'){ended=true;return}
  if(!body)return
  check(!ended,'模型在结束后仍有数据。')
  let data
  try{data=JSON.parse(body)}catch{throw Error('模型流格式错误，未提交本轮草稿。')}
  check(!data.error,'模型流中断，本轮未提交。')
  if(data.model)model=data.model
  if(data.usage)usage=data.usage
  const c=data.choices?.[0]
  if(!c)return
  if(c.finish_reason)reason=c.finish_reason
  const d=c.delta||{}
  if(typeof d.reasoning_content==='string')reasoning+=d.reasoning_content
  if(typeof d.content==='string'&&d.content){
   content+=d.content
   emit({type:'delta',text:d.content})
  }
  for(const piece of d.tool_calls||[]){
   const i=piece.index??0
   check(Number.isInteger(i)&&i>=0&&i<24,'无效的工具序号。')
   const row=calls.get(i)||{id:'',type:'function',function:{name:'',arguments:''}}
   if(piece.id)row.id=piece.id
   if(piece.function?.name)row.function.name+=piece.function.name
   if(piece.function?.arguments)row.function.arguments+=piece.function.arguments
   calls.set(i,row)
  }
 }
 try{
  for await(const chunk of response.body){
   bytes+=chunk.length
   check(bytes<=4000000,'模型流超过 4 MB。')
   pending+=decoder.decode(chunk,{stream:true})
   const lines=pending.split('\n')
   pending=lines.pop()
   lines.forEach(line)
  }
  line(pending+decoder.decode())
 }finally{if(usage)report({model,usage})}
 check(reason&&['stop','tool_calls'].includes(reason),'模型流未完整结束，未执行本批工具。')
 const list=[...calls].sort(([a],[b])=>a-b).map(([,c])=>c)
 check(reason!=='tool_calls'||list.length>0,'缺少工具调用内容。')
 return {model,usage,choices:[{finish_reason:reason,message:{role:'assistant',content:content||null,...(list.length?{tool_calls:list,...(reasoning?{reasoning_content:reasoning}:{})}:{})}}]}
}
