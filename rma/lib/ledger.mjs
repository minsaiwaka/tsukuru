import fs from 'node:fs'
import path from 'node:path'
import {hash} from './project.mjs'
import {canonicalize} from '../vendor/reuse.mjs'
import {originContext} from '../vendor/cow-continuity.mjs'
import {recall,clip} from './context.mjs'

function digest(p,ref){
 if(Number.isInteger(ref.cell)){
  const m=p.maps.get(ref.mapId)
  return m&&ref.cell<m.data.length?hash(JSON.stringify([m.width,m.height,m.tilesetId,m.data[ref.cell]])):null
 }
 if(Number.isInteger(ref.encounter)){
  const row=p.maps.get(ref.mapId)?.encounterList?.[ref.encounter]
  return row?hash(canonicalize(row)):null
 }
 if(ref.eventId){
  const event=p.maps.get(ref.mapId)?.events[ref.eventId]
  return event?hash(canonicalize(event)):null
 }
 if(ref.recordId){
  const row=p.db[ref.table]?.[ref.recordId]
  return row?hash(canonicalize(row)):null
 }
 if(p.extra.has(ref.file))return hash(p.extra.get(ref.file))
 if(p.hud&&ref.file==='js/plugins/TsukuruHUD.js')return hash(p.outputs().get(ref.file))
 if(!p.root||!ref.file||path.isAbsolute(ref.file)||ref.file.includes('..'))return null
 try{
  const file=path.resolve(p.root,ref.file)
  if(!file.startsWith(p.root+path.sep)||fs.realpathSync(file)!==file)return null
  const st=fs.lstatSync(file)
  if(!st.isFile()||st.size>64*1024*1024)return null
  return hash(fs.readFileSync(file))
 }catch{return null}
}
// Hash individual records, not a whole map that may have hundreds of unrelated edits.
export function captureProof(p,start){
 const found=new Map()
 for(const row of p.edits.slice(start))for(const file of row.files||[row.file]){
  const mapId=Number(file.match(/^data\/Map(\d+)\.(?:json|rxdata|rvdata2)$/i)?.[1])
  const ref=Number.isInteger(row.cell)?{file,mapId,cell:row.cell}:Number.isInteger(row.encounter)?{file,mapId,encounter:row.encounter}:mapId&&row.eventId?{file,mapId,eventId:row.eventId}:row.recordId?{file,table:row.table,recordId:row.recordId}:{file}
  found.set(JSON.stringify(ref),{...ref,digest:digest(p,ref)})
 }
 return Array.from(found.values())
}
export function refreshProof(p,proof){
 return proof.map(r=>({...r,digest:digest(p,r)}))
}
export function drift(p,proof){
 return proof.filter(r=>!r.digest||r.digest!==digest(p,r)).map(r=>r.file+(r.eventId?' #'+r.eventId:r.recordId?' ['+r.recordId+']':''))
}
export function toEntries(sid,record){
 const entries=[]
 for(const [i,m] of record.messages.entries()){
  if(!m.taskId||m.owner!==sid||m.failed||m.state!=='已完成')continue
  if(['已放弃','已撤销'].includes(m.delivery))continue
  const request=record.messages[i-1]?.content||m.title
  const summary=(m.artifacts||[]).slice(0,10).map(a=>[a.file,a.eventId?'#'+a.eventId:'',clip(a.summary,120)].filter(Boolean).join(' ')).join(' · ')
  const excerpt=originContext([{role:'user',content:request},{role:'assistant',content:summary||m.content}],540)
  entries.push({sid,root:record.root||'',id:m.taskId,at:m.finished||m.started,title:m.title,delivery:m.delivery||'',changes:m.changes||0,
   stage:m.stage,proof:m.proof||[],excerpt,artifacts:summary,checks:m.goals?.met})
 }
 return entries
}
export function memoryView(entries,p,sid,query,continuing=false){
 const eligible=entries.filter(e=>e.sid!==sid&&e.root===(p.root||'')&&(!e.changes||e.delivery==='已写入'))
 const index=new Map(eligible.map(e=>[e.id,e]))
 const matches=recall(eligible.map(e=>({ref:e.id,content:e.title+' '+e.artifacts+' '+e.excerpt})),query,5).map(m=>index.get(m.ref))
 if(continuing)matches.unshift(...eligible.slice(0,2))
 return [...new Set(matches)].slice(0,4).map(e=>{
  const changed=drift(p,e.proof)
  return {task:e.id,at:e.at,delivery:e.delivery||'参考',changed,
   note:changed.length?'对象已经变化，请重新读取。'+e.title:clip(e.excerpt,480)}
 })
}
