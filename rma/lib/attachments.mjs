import {check} from './project.mjs'
export function attachments(input=[]){
 check(Array.isArray(input)&&input.length<=8,'最多 8 个附件。')
 let bytes=0
 return input.map(({name,text},i)=>{
  check(typeof name==='string'&&name.length<=180&&!/[\\/:<>"|?*\x00-\x1f]/.test(name)&&/\.(?:txt|md|markdown|json|js|mjs|ts|csv|tsv|yaml|yml|xml|ini|log|rb|css|html)$/i.test(name),'附件需为文本、表格、脚本或工程数据。')
  check(typeof text==='string'&&text.trim()&&!text.includes('\0'),'文本为空或编码不受支持。')
  const size=Buffer.byteLength(text)
  bytes+=size
  check(bytes<=524288,'附件总计最多 512 KiB。')
  return {id:i+1,name,size,text}
 })
}
export const fileTool={name:'read_attachment',description:'读取本任务的文本附件。id 从 1 开始，可传 query 定位或 offset 续读。',parameters:{
 type:'object',properties:{id:{type:'integer',minimum:1},offset:{type:'integer',minimum:0},query:{type:'string',maxLength:140}},required:['id'],additionalProperties:false
}}
export function readAttachment(files,{id,offset=0,query}){
 const file=files[id-1]
 check(file&&offset<=file.text.length,'附件编号或位置无效。')
 const {text,name}=file
 if(query){
  const i=text.indexOf(query,offset)
  if(i<0)return {id,name,found:false}
  offset=Math.max(offset,i-240)
 }
 const excerpt=text.slice(offset,offset+4800)
 return {id,name,offset,line:text.slice(0,offset).split('\n').length,excerpt,
  next:offset+excerpt.length<text.length?offset+excerpt.length:null,summary:name}
}
