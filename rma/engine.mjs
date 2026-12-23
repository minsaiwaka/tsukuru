// Private stdio adapter. Only the Python host can dispatch these operations.
// The game model, encrypted store, extensions and editor handles stay in one process.
import fs from 'node:fs'
import path from 'node:path'
import {createInterface} from 'node:readline'
import {accountBase,accountGate,accountSecret} from './lib/accounts.mjs'
import {Project,check,hash,releaseOutput} from './lib/project.mjs'
import {catalog,active,definitions,invoke,here} from './lib/agent.mjs'
import {runtime,capabilities,engines} from './lib/engines.mjs'
import {detect,fileStamp} from './lib/live.mjs'
import {pickFolder,showExport} from './lib/platform.mjs'
import {availableLegacy,createLegacy} from './lib/rgss-native.mjs'
import {newMV} from './lib/new-project.mjs'
import {archivePreview} from './lib/diff.mjs'
import {providers,serviceSpec,kinds} from './lib/services.mjs'
import {endpoints,modelSpec,encodeRequest,normalizeReply} from './lib/providers.mjs'
import {customize} from './lib/parameters.mjs'
import {vault} from './lib/vault.mjs'
import {binary64,imageType} from './lib/media-files.mjs'
import {production} from './lib/production.mjs'
import {indexTasks} from './lib/tasks.mjs'
import {startJob,finishPair,recoveries,recoverable,clearCheckpoint} from './lib/job.mjs'
import {createTurn} from './lib/turn.mjs'
import {reading} from './lib/meter.mjs'
import {autoDeliver} from './lib/access.mjs'
import {displayState,cellLabels} from './lib/demo-locale.mjs'
import {selectPage,snapshot} from './lib/spatial.mjs'
import {validate} from './lib/bounds.mjs'

const exportsDir=path.join(process.env.TSUKURU_DESKTOP==='1'?accountBase:here,'exports')
const send=data=>process.stdout.write(JSON.stringify(data)+'\n')
const gate=accountGate()
setInterval(gate.expire,5000).unref()
function openLibrary(store){
 const plans=production(store.get,store.save), archive=new Map()
 for(const f of fs.readdirSync(store.work)){
  if(!/^[a-f0-9-]{36}\.json$/.test(f))continue
  const id=f.slice(0,-5),row=store.get(id,null)
  if(!row?.messages)continue
  archive.set(id,indexTasks(id,row))
  plans.index(id,row)
 }
 const pending=recoveries(store.work,store.get)
 const prefs=store.get('extensions',{})
 let cat=catalog(),project=new Project(),current,result,turn,options,resolveTurn,work
 const selection=()=>active(cat,prefs)
 const info=p=>({root:p.root||'',rev:p.rev,focus:p.focus,info:p.overview(),engine:capabilities(p)})
 const fingerprint=p=>hash(JSON.stringify([...p.files]))
 const load=({root,focus,log=[],prior})=>{
  const p=new Project(root)
  if(log.length&&prior?.fingerprint!==fingerprint(p)){
   check(prior?.bases&&prior.drafts?.length&&prior.drafts.every(e=>!e.file.toLowerCase().startsWith('data/')||p.files.get(e.file)===prior.bases[e.file]),'源文件变化')
  }
  for(const row of log)p.run(row.name,row.args)
  if(p.maps.has(focus))p.focus=focus
  const state={...info(p),stamp:fileStamp(p)}
  project=p
  return state
 }
 const bases=p=>({fingerprint:fingerprint(p),bases:Object.fromEntries(p.files),drafts:p.edits})
 const record=(p,{sid,messages,log})=>{
  const row={root:p.root||'',title:p.title,messages,log,focus:p.focus,...bases(p)}
  store.save(sid,row)
  const tasks=indexTasks(sid,row)
  archive.set(sid,tasks);plans.index(sid,row)
  let warning=''
  try{plans.reconcile(p,sid)}catch{warning='制作记录已保存，计划索引需重新加载。'}
  return {tasks,warning}
 }
 function pendingInfo(j,sid,log,memory,revision){
  return {id:j.id,sid:j.sid,root:j.root,project:j.title,title:j.text.slice(0,64),started:j.started,
   assignment:!!j.assignment,...(j.sid===sid?{text:j.text,provider:j.provider,model:j.model,plain:j.plain,
   steps:j.trace.length,edits:j.append.reduce((n,e)=>n+(e.changes||1),0),plan:j.loop.plan,readings:j.readings,
   reason:recoverable(j,project,log,selection(),memory,revision),cause:j.loop.interruption||''}:{})}
 }
 const operations={
  init:()=>({providers,formats:engines.map(e=>e.marker),accountBase,platform:process.platform,
   native:{...detect(),legacy:availableLegacy()},tasks:[...archive.values()].flat(),
   paused:[...pending.values()].map(j=>pendingInfo(j)),hasKey:!!accountSecret('DEEPSEEK_API_KEY')}),
  read:({key,fallback})=>store.get(key,fallback),
  save:({key,value})=>store.save(key,value),
  open:load,
  reload:({log})=>load({root:project.root,focus:project.focus,log,prior:bases(project)}),
  restore:({id})=>{
   const old=store.get(id,null)
   check(old?.messages,'记录无法读取。')
   const {root,focus,messages,log=[]}=old
   try{return {project:load({root,focus,log,prior:old}),messages,log}}
   catch(e){
    if(!log.length)throw e
    return {project:load({root}),messages,log:[],conflict:true,drafts:old.drafts}
   }
  },
  record:d=>record(project,d),
  focus:({mapId})=>{project.get(mapId);project.focus=mapId},
  stamp:()=>fileStamp(project),
  live:()=>{
   const r=runtime(project,'status')
   return r&&{scene:r.scene,trace:r.trace,cues:r.cues?.slice(-18),engineVersion:r.engineVersion,
    mapId:r.mapId,x:r.x,y:r.y,events:r.events?.length,copy:r.copy,stale:r.stale,error:r.error,switches:r.switches?.length}
  },
  snapshot:({sid,language,tasks,threads,log,memory})=>{
   const plan=plans.view(project,sid)
   const j=pending.get(sid)
   return displayState({...info(project),view:project.view(project.focus),language,tasks,threads,
    production:plan,account:store.get('profile'),recovery:j?pendingInfo(j,sid,log,memory,plan.revision):null,
    catalog:cat.items.map(({name,kind,title,description,key,defaultOn,body})=>({name,kind,title,description,key,on:prefs[key]??defaultOn,bundled:defaultOn,body})),errors:cat.errors})
  },
  production:({sid,body})=>plans.change(project,sid,body),
  models:({kind,config})=>{
   check(['chat',...kinds].includes(kind),'无效的模型用途。')
   if(!config)return
   if(kind==='chat')modelSpec(config.provider,config.model,config.key,config.endpoint,config.plain,config.advanced)
   else serviceSpec(kind,config)
  },
  avatar:({data})=>{
   const profile=store.get('profile')
   if(data){
    const buf=binary64(data,1024*1024)
    profile.avatar='data:'+imageType(buf)+';base64,'+buf.toString('base64')
   }else delete profile.avatar
   store.save('profile',profile)
   return profile
  },
  vault:b=>{
   const v=vault(here,project)
   if(b.exportNotes===true)return {folder:v.exportNotes(exportsDir)}
   if(b.mkdir)return {folder:v.mkdir(b.mkdir)}
   if(b.move||b.save){
    const name=b.move?v.move(b.move):v.save(b.save)
    return vault(here,project).read(name)
   }
   if(b.name)return v.read(b.name)
   return {...v.search(b.query,b.offset),dir:v.dir,folders:v.folders,names:b.query?[]:v.names}
  },
  pick:async()=>({root:await pickFolder()}),
  detect,
  create:async({version,root,language})=>version?(await createLegacy(version,root)).root:newMV(root,language),
  editor:()=>runtime(project,'openEditor'),
  editorPlay:async()=>{const r=await runtime(project,'start','editor');return {title:r.editor.title,pid:r.pid,summary:r.summary}},
  link:()=>({file:runtime(project,'link')}),
  play:()=>{runtime(project,'play');return {ok:true}},
  cell:async({mapId,x,y,language})=>cellLabels(project,mapId,await invoke(project,[],'inspect_cell',{mapId,x,y}),language),
  diff:({index})=>archivePreview(project,index),
  catalog:()=>{cat=catalog()},
  toggle:({key,on,trust})=>{
   const item=cat.items.find(i=>i.key===key)
   check(item,'扩展已变更。')
   check(!on||item.defaultOn||trust===true,'需要确认该扩展来源。')
   store.save('extensions',{...prefs,[key]:!!on});prefs[key]=!!on
  },
  deliveries:()=>fs.readdirSync(store.output,{withFileTypes:true}).filter(f=>f.isDirectory()&&/^(?:DEMO|Patch)-[a-z0-9.-]+$/i.test(f.name)).flatMap(f=>{
   const dir=path.join(store.output,f.name)
   if(!fs.existsSync(path.join(dir,'index.tsk')))return []
   try{
    const review=JSON.parse(store.read(path.join(dir,hash('review.json'))).toString())
    return [{folder:path.join('output',f.name),title:review.title,edits:review.edits.length,time:fs.statSync(dir).mtimeMs}]
   }catch{return []}
  }).sort((a,b)=>b.time-a.time),
  release:({folder})=>{
   check(typeof folder==='string'&&path.dirname(folder)==='output','无效的交付记录。')
   return {folder:releaseOutput(path.join(store.output,path.basename(folder)),exportsDir)}
  },
  reveal:async({folder})=>{await showExport(exportsDir,folder);return {ok:true}},
  export:({rev})=>path.join('output',path.basename(project.exportFiles(store.output,rev))),
  apply:({rev})=>path.join('output',path.basename(project.apply(store.output,rev))),
  inspect:({name,args})=>inspect(project,name,args),
  rows:()=>searchRows(project),
  design:({name,args})=>designData(project,name,args),
  abandon:({sid})=>finishPair(pending.get(sid),'已取消中断的任务，未合入本轮草稿。',true,true),
  clear:({sid})=>{pending.delete(sid);clearCheckpoint(store.work,sid)},
  start:async({body:b,sid,language,log,memory,history,readings,auto,extras})=>{
   check(Object.hasOwn(endpoints,b.provider),'请先接入模型 API。')
   check(b.kind||b.provider!=='deepseek'||b.key||accountSecret('DEEPSEEK_API_KEY'),'请先填写 API Key。')
   const previous=pending.get(sid)
   check(previous?previous.id===b.resume:!b.resume,'待恢复任务已变化，请刷新。')
   const context=previous||b.kind?null:plans.prepare(project,sid,b.text,b)
   const search=async query=>plans.retrieve(project,sid,query,false,(a,r)=>askPython('recall',a,r))
   if(context&&!b.plain){
    const continuing=!!context.assignment||/^(继续|接着|continue|resume|続き|계속)/iu.test(b.text.trim())
    const query=context.assignment?context.assignment.objective+' '+context.assignment.step:b.text
    const prior=await plans.retrieve(project,sid,query,continuing,(a,r)=>askPython('recall',a,r))
    if(prior.length)context.brief.priorWork=prior
    else delete context.brief.priorWork
   }
   if(context?.assignment){
    check(![...pending.values()].some(j=>j.root===(project.root||'')),'请先继续暂停的阶段。')
    try{
     const v=vault(here,project)
     const names=v.names.map(name=>name.split('/').at(-1).replace(/\.md$/i,'')).filter(t=>t.length>=2&&(context.assignment.step+' '+b.text+' '+context.assignment.objective).includes(t))
     if(names.length)context.brief.notes=names.slice(0,3).map(n=>v.search(n).matches[0]).filter(Boolean)
    }catch{context.brief.noteError='笔记索引暂不可用'}
   }
   b.brave=store.get('research','')
   current=startJob({rankNotes:(a,r)=>askPython('hybrid',a,r),onEvent:event=>send({event}),body:b,language,previous,production:context,
    planRevision:plans.view(project,sid).revision,project,log,sid,items:selection(),memory,
    save:store.save,history,search,readings})
   pending.delete(sid)
   current.job.timeline.push({type:'access',mode:auto?'full':'standard',at:Date.now()})
   current.extras=extras
   current.language=language
  },
  launch:async()=>{
   const ready=Promise.withResolvers()
   const complete=Promise.withResolvers()
   resolveTurn=complete.resolve
   const driver=opts=>{
    options=opts;turn=createTurn(opts)
    ready.resolve({model:opts.api.params.model,url:opts.api.url.href,protocol:opts.api.protocol,plain:opts.api.plain})
    return complete.promise
   }
   const extras=current.extras.map(definition=>({definition,run:args=>{
    validate(definition.parameters,args)
    const name=definition.name
    const data=name==='search_project'?searchRows(options.project):designData(options.project,name,{...args,language:current.language})
    return askPython(name,args,data)
   }}))
   work=current.run(driver,extras).then(r=>{result=r;ready.resolve(null)},e=>{ready.reject(e);throw e})
   work.catch(()=>{})
   return ready.promise
  },
  begin:async()=>{await turn.begin();return turn.state()},
  next:async()=>{await turn.nextTool();return turn.state()},
  prepare:()=>{
   const payload=turn.prepare()
   if(!payload)return null
   const {api}=options
   const wire=encodeRequest(api.protocol,api.token,payload,api.plain)
   return {headers:wire.headers,payload:customize(wire.payload,api.protocol,api.advanced)}
  },
  notify:event=>options.emit(event),
  usage:({usage,model})=>options.emit({type:'usage',reading:reading(usage,model||options.api.params.model)}),
  normalize:({raw})=>normalizeReply(options.api.protocol,raw),
  accept:({message})=>{turn.accept(message);return turn.state()},
  shrink:()=>turn.shrink(),
  steer:({text})=>current.steer(text),
  pause:()=>current.pause(),
  stop:()=>current.abort(),
  finish:async({stamp})=>{
   if(turn)resolveTurn(await turn.finish())
   await work
   check(fileStamp(result.p)===stamp,'执行期间工程已保存，本轮草稿未提交。请等同步完成再试。')
   const findings=[]
   if(result.p.edits.length>project.edits.length){
    const view=(p,mapId)=>({...designData(p,'review_layers',{mapId}),sizes:Object.fromEntries([...p.maps].map(([id,m])=>[id,[m.width,m.height]]))})
    for(const [id,m] of result.p.maps){
     if(project.maps.get(id)===m)continue
     const issues=await askPython('regressions',{},{
      before:project.maps.has(id)?view(project,id):null,after:view(result.p,id)
     })
     check(Array.isArray(issues),issues?.error||'地图复核失败。')
     findings.push(...issues)
     if(findings.length>=16)break
    }
   }
   check(fileStamp(result.p)===stamp,'复核期间工程已保存，请同步后重试。')
   return {pair:finishPair(current.job,result.reply),log:result.actions,steered:!!current.job.steered,findings}
  },
  commit:d=>{
   const saved=record(result.p,d)
   project=result.p
   return {...saved,project:info(project)}
  },
  deliver:({message})=>({ok:!!autoDeliver(project,store.output,message),message}),
  failure:({error,pause,canceled})=>{
   current.time()
   const j=current.job
   if(pause&&!canceled&&j.loop.started&&!j.loop.effect){
    j.loop.interruption=error
    store.save('pending-'+j.sid,j);pending.set(j.sid,j)
    return {paused:pendingInfo(j)}
   }
   return {pair:finishPair(j,error,true,canceled)}
  },
  end:()=>{
   current?.abort()
   resolveTurn?.('')
   current=null;turn=null;options=null;result=null;resolveTurn=null;work=null
  }
 }
 return {busy:()=>!!current,abort:()=>current?.abort(),operations}
}

const safe=new Set(['rm_guide','knowledge','audit','sprites','plugins','references','inspect_cell','trace_quest','inspect_map','journey','pathfind','verify','project','review_story','asset_catalog','music_audit'])
async function inspect(p,name,args){
 check(safe.has(name),'该工具不支持本地检查。')
 const copy=Object.assign(Object.create(Project.prototype),p)
 return invoke(copy,[],name,args)
}
function searchRows(p){
 const rows=[]
 function add(kind,text,location){
  if(typeof text==='string'&&text.trim())rows.push({kind,text,...location})
 }
 function events(list,loc){
  for(const [i,c] of list.entries()){
   if([401,405,108,408].includes(c.code))add([401,405].includes(c.code)?'text':'comment',c.parameters[0],{...loc,line:i+1})
   if(c.code===102)for(const option of c.parameters[0]||[])add('choice',option,{...loc,line:i+1})
  }
 }
 for(const [mapId,m] of p.maps){
  add('map',p.label(mapId),{mapId})
  for(const e of m.events.filter(Boolean)){
   const loc={mapId,eventId:e.id,x:e.x,y:e.y}
   add('event',e.name,loc)
   e.pages.forEach((page,i)=>events(page.list,{...loc,page:i+1}))
  }
 }
 for(const e of p.common.filter(Boolean)){
  add('common',e.name,{commonId:e.id})
  events(e.list,{commonId:e.id})
 }
 for(const [table,list] of Object.entries(p.db))if(Array.isArray(list)){
  for(const row of list.filter(Boolean))add(table,row.name,{recordId:row.id})
 }
 for(const kind of ['switches','variables'])p.system[kind]?.forEach((s,i)=>add(kind,s,{recordId:i}))
 return rows
}
const lookups=new Map()
let seq=0
function askPython(name,args,rows){
 const call=++seq
 const wait=Promise.withResolvers()
 lookups.set(call,wait)
 send({call,name,args,rows})
 return wait.promise.finally(()=>lookups.delete(call))
}
let standalone
async function dispatch({op,data,session,active}){
 if(process.argv.includes('--stdio')){
  if(op==='open'){standalone=new Project(data.root);return standalone.overview()}
  const items=activeItems()
  if(op==='tools')return definitions(items,standalone)
  if(op==='invoke')return invoke(standalone,items,data.name,data.args)
  if(op==='rows')return searchRows(standalone)
  if(op==='design')return designData(standalone,data.name,data.args)
  if(op==='inspect')return inspect(standalone,data.name,data.args)
  throw Error('Unknown tool operation')
 }
 if(op==='auth')return gate.auth(data.route,data.body,session,openLibrary)
 return gate.withSession(session,active,({app,until,remember})=>{
  if(op==='ping')return {until,remember}
  check(Object.hasOwn(app.operations,op),'未定义操作。')
  return app.operations[op](data)
 })
}
const activeItems=()=>active(catalog(),{})
const input=createInterface({input:process.stdin})
input.on('line',line=>{
 const msg=JSON.parse(line)
 if(msg.call){lookups.get(msg.call)?.resolve(msg.value);return}
 dispatch(msg).then(value=>send({id:msg.id,value}),e=>send({id:msg.id,error:e.message,code:e.code}))
})
input.on('close',()=>{gate.lock();process.exit(0)})


function designData(p,name,args){
 if(name==='game_plan')return {version:p.version,demo:p.demo,language:args.language}
 if(name==='growth_scenario'){
  const {Actors=[],Classes=[],Enemies=[]}=p.db
  return {actors:Actors.filter(Boolean).map(({id,classId})=>({id,classId})),
   classes:Classes.filter(Boolean).map(({id,name,params})=>({id,name,params})),
   enemies:Enemies.filter(Boolean).map(({id,name,params,exp,gold})=>({id,name,params,exp,gold}))}
 }
 check(['review_layers','review_events'].includes(name),'未知检查。')
 const {mapId}=args,m=p.get(mapId),s=snapshot(p)
 const events=m.events.filter(Boolean).map(e=>({
  id:e.id,name:e.name,x:e.x,y:e.y,active:selectPage(e,s,mapId),
  pages:e.pages.map(page=>({
   trigger:page.trigger,priorityType:page.priorityType,through:page.through,tileId:page.image?.tileId,
   conditions:page.conditions,length:page.list.length,
   canExit:page.list.some(c=>[117,121,122,123,126,129,201,214,353,354,355,356,357].includes(c.code)),
   canWait:page.list.some(c=>[101,102,103,104,117,201,230,301,355,356,357].includes(c.code)),
   transfers:page.list.flatMap((c,i)=>c.code===201&&c.parameters[0]===0?
    [{line:i+1,mapId:c.parameters[1],x:c.parameters[2],y:c.parameters[3]}]:[])
  }))
 }))
 const sizes=Object.fromEntries([...p.maps].map(([id,map])=>[id,[map.width,map.height]]))
 if(name==='review_events')return {mapId,sizes,events}
 return {mapId,events,width:m.width,height:m.height,version:p.version,scrollType:m.scrollType,
  data:m.data,flags:p.flags(m),start:p.overview().start}
}
