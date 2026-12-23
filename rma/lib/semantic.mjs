import {owner} from './accounts.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {check,hash} from './project.mjs'
import {vault} from './vault.mjs'
import {requestService} from './media-network.mjs'

function split(doc){
 const chunks=[]
 let text='',line=1
 const flush=()=>{if(text.trim())chunks.push({name:doc.name,line,text:text.trim()});text=''}
 for(const [i,s] of doc.body.split(/\r?\n/).entries()){
  if(/^#{1,6}\s/.test(s)||text.length+s.length>950)flush()
  for(let k=0;k<Math.max(1,s.length);k+=940){
   if(!text)line=i+1
   text+=s.slice(k,k+940)+'\n'
   if(text.length>=940)flush()
  }
 }
 flush()
 return chunks
}
function unit(v){
 check(Array.isArray(v)&&v.length>=1&&v.length<=32768&&v.every(Number.isFinite),'向量格式或维数不正确。')
 const n=Math.sqrt(v.reduce((a,x)=>a+x*x,0))
 check(n>0&&Number.isFinite(n),'无效的零向量。')
 return v.map(x=>x/n)
}
export async function semanticSearch(home,project,spec,query,signal,emit,folder=''){
 const v=vault(home,project)
 const pages=v.names.filter(n=>!folder||n.startsWith(folder+'/'))
 const chunks=pages.flatMap(n=>split(v.read(n)))
 check(chunks.length,'此目录没有可检索的笔记。')
 const cache=path.join(owner().work,'vectors',hash(project.root||'demo'),spec.identity)
 const items=new Map()
 for(const c of chunks){
  const body=c.name+'\n'+c.text
  c.id=hash(body)
  if(items.has(c.id))continue
  const file=path.join(cache,c.id+'.json')
  let vector
  if(fs.existsSync(file))try{vector=unit(JSON.parse(owner().read(file).toString()))}catch{}
  items.set(c.id,{body,file,vector})
 }
 const missing=[...items.values()].filter(c=>!c.vector)
 const cap=['gemini','ark'].includes(spec.format)?1:8
 const maxBatches=Number(process.env.TSUKURU_EMBED_BATCHES)||64
 check(Math.ceil(missing.length/cap)<=maxBatches,'首次索引需要 '+Math.ceil(missing.length/cap)+' 批，请缩小到子目录或调高 TSUKURU_EMBED_BATCHES。')
 fs.mkdirSync(cache,{recursive:true})
 for(let i=0;i<missing.length;i+=cap){
  const batch=missing.slice(i,i+cap)
  emit({type:'status',label:'Embedding · '+i+' / '+missing.length})
  const vectors=await requestService(spec,{inputs:batch.map(x=>x.body)},signal,emit)
  check(vectors.length===batch.length,'向量返回数量不完整。')
  batch.forEach((x,j)=>{
   x.vector=unit(vectors[j])
   owner().write(x.file,JSON.stringify(x.vector))
  })
 }
 emit({type:'status',label:'Embedding · '+missing.length+' / '+missing.length})
 const q=unit((await requestService(spec,{inputs:[query]},signal,emit))[0])
 const matches=chunks.map(c=>{
  const x=items.get(c.id).vector
  check(x.length===q.length,'同一模型的向量维度发生变化。请清除该模型的向量缓存。')
  const score=x.reduce((s,k,j)=>s+k*q[j],0)
  return {name:c.name,line:c.line,score:+score.toFixed(4),text:c.text}
 })
 const ranked=project.rankNotes?await project.rankNotes({query},{chunks:matches}):
  matches.sort((a,b)=>b.score-a.score).slice(0,6).map(({text,...row})=>({...row,excerpt:text.slice(0,390)}))
 return {rows:ranked,passages:chunks.length,indexed:missing.length,cached:items.size-missing.length,skipped:v.search().skipped}
}

