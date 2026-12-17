export function normalizeCheckpoints(raw,limit=10,width=200){
 if(typeof raw==='string')raw=raw.split(/\r?\n/)
 const seen=new Set(),result=[]
 for(const item of raw||[]){
  const text=String(item||'').trim().replace(/\s+/gu,' ').slice(0,width)
  if(text&&!seen.has(text)){seen.add(text);result.push(text)}
 }
 return result.slice(0,limit)
}
export function originContext(messages,limit=1200){
 const lines=[]
 for(const msg of messages.slice(-12).reverse()){
  const raw=Array.isArray(msg.content)?msg.content.filter(x=>x?.type==='text').map(x=>x.text).join(' '):msg.content
  const text=String(raw||'').trim().replace(/\s+/gu,' ')
  if(!text||!['user','assistant'].includes(msg.role))continue
  lines.push((msg.role==='user'?'用户':'助手')+' · '+text.slice(0,400))
  if(lines.reduce((n,v)=>n+v.length,0)>limit)break
 }
 return lines.reverse().join('\n').slice(-limit)
}
export function withLinesAddedSince(read,current,rewritten){
 if(current===read)return rewritten
 const before=new Set(read.split(/\r?\n/)),known=new Set(rewritten.split(/\r?\n/))
 const added=current.split(/\r?\n/).filter(line=>line.trim()&&!before.has(line)&&!known.has(line))
 return added.length?rewritten.replace(/\n+$/,'')+'\n'+added.join('\n'):rewritten
}
