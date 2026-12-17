import fs from 'node:fs'
import path from 'node:path'
import {runAgent} from './lib/agent.mjs'
import {newTurn} from './lib/turn.mjs'
import {creationTask} from './lib/rgss-tools.mjs'
import {Project} from './lib/project.mjs'
import {playtest} from './lib/rgss-play.mjs'
import {createLegacy} from './lib/rgss-native.mjs'

const [op,version,destination,dir,...args]=process.argv.slice(2)
if(!['create','test','agent','agent-check'].includes(op)||!['XP','VXAce'].includes(version)||!destination||!dir)
 throw Error('node rgss.mjs create|test|agent|agent-check XP|VXAce <project> <new log folder> [event ID or agent instruction]')
const root=path.resolve(destination),log=path.resolve(dir)
if(log===root||log.startsWith(root+path.sep)||fs.existsSync(log))throw Error('Use a new log folder outside the project')
fs.mkdirSync(log,{recursive:true})
function record(event){
 const row=JSON.stringify({time:new Date().toISOString(),...event})
 fs.appendFileSync(path.join(log,'run.jsonl'),row+'\n')
 console.log(row.slice(0,230))
}
let count=0
try{
 if(op==='create')await createLegacy(version,root,{log,record})
 if(op==='test'){
  const p=new Project(root)
  if(p.version!==version)throw Error('Version mismatch')
  record(await playtest(p,{log,record,eventId:Number(args[0]||0)}))
 }
 if(op==='agent'||op==='agent-check'){
  const text=args.join(' '),key=process.env.DEEPSEEK_API_KEY,model='deepseek-flash'
  const limit=Number(process.env.TSUKURU_RUN_LIMIT||12)
  if(!text||!key||!Number.isInteger(limit)||limit<1||limit>36)throw Error('Missing instruction, DEEPSEEK_API_KEY or valid request limit')
  const project=op==='agent'?creationTask(version,root,log,record):new Project(root)
  if(project.version!==version)throw Error('Version mismatch')
  if(op==='agent-check')project.legacyReview={log,record}
  const state=newTurn()
  state.modelCallsLeft=limit
  const original=globalThis.fetch
  globalThis.fetch=async(url,options)=>{
   const u=new URL(url),body=JSON.parse(options.body)
   if(count>=limit||u.origin!=='https://api.deepseek.com'||u.pathname!=='/chat/completions'||body.model!==model)throw Error('Request outside task budget or model scope.')
   record({type:'request',number:++count,model})
   state.modelCallsLeft=limit-count
   return original(url,{...options,redirect:'error'})
  }
  record({type:'task',version,text,limit})
  const emit=event=>{
   if(['start','step','status','usage','plan','http','skip','redirect','projection'].includes(event.type))record(event)
  }
  try{
   const answer=await runAgent({project,items:[],state,text,provider:'deepseek',model,key,emit,language:'zh-CN',signal:AbortSignal.timeout(480000)})
   record({type:'answer',answer})
  }finally{
   globalThis.fetch=original
   const t=project.legacyTask||project.legacyReview
   record({type:'end',count,created:!!t.created,saved:!!t.saved,pending:project.edits.length,receipt:t.receipt})
  }
  if(!(project.legacyTask||project.legacyReview).receipt?.onDisk||project.edits.length)throw Error('Missing playtest of saved project.')
 }
}catch(e){record({type:'error',message:e.message});process.exitCode=1}
