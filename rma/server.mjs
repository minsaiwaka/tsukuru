import {displayState,cellLabels} from './lib/demo-locale.mjs'
import {createLegacy,availableLegacy} from './lib/rgss-native.mjs'
import {newMV} from './lib/new-project.mjs'
import {production} from './lib/production.mjs'
import {accessControl,autoDeliver} from './lib/access.mjs'
import {accountGate,accountSecret,accountBase} from './lib/accounts.mjs'
import {binary64,imageType} from './lib/media-files.mjs'
import {providers,serviceSpec,kinds} from './lib/services.mjs'
import {endpoints,modelSpec} from './lib/providers.mjs'
import {vault} from './lib/vault.mjs'
import http from 'node:http'
import {randomBytes,randomUUID} from 'node:crypto'
import path from 'node:path'
import fs from 'node:fs'
import {openBrowser,pickFolder,launchProject,showExport} from './lib/platform.mjs'
import {createInterface} from 'node:readline'
import {Project,check,hash,releaseOutput} from './lib/project.mjs'
import {catalog,active,definitions,invoke,here} from './lib/agent.mjs'
import {detect,fileStamp} from './lib/live.mjs'
import {runtime,capabilities,engines} from './lib/engines.mjs'
import {archivePreview} from './lib/diff.mjs'
import {totals} from './lib/meter.mjs'
import {indexTasks} from './lib/tasks.mjs'
import {startJob,finishPair,recoveries,recoverable,historySearch,projectIdentity,clearCheckpoint} from './lib/job.mjs'
const desktop=process.env.TSUKURU_DESKTOP==='1'
const exportBase=path.join(desktop?accountBase:here,'exports')
if(process.argv[2]==='--mcp'){
 const p=new Project(process.argv[3]),items=active(catalog(),{})
 const emit=x=>process.stdout.write(JSON.stringify(x)+'\n')
 for await(const raw of createInterface({input:process.stdin})){
  let msg
  try{
   msg=JSON.parse(raw)
   if(msg.id===undefined)continue
   let result
   if(msg.method==='initialize')result={protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'tsukuru',version:'0.8.0'}}
   else if(msg.method==='ping')result={}
   else if(msg.method==='tools/list')result={tools:definitions(items,p).map(d=>({name:d.name,description:d.description,inputSchema:d.parameters}))}
   else if(msg.method==='tools/call'){
    try{
     const data=await invoke(p,items,msg.params.name,msg.params.arguments||{})
     result={content:[{type:'text',text:JSON.stringify(data).slice(0,35000)}]}
    }catch(e){result={isError:true,content:[{type:'text',text:e.message}]}}
   }else{emit({jsonrpc:'2.0',id:msg.id,error:{code:-32601,message:'Method not found'}});continue}
   emit({jsonrpc:'2.0',id:msg.id,result})
  }catch(e){emit({jsonrpc:'2.0',id:msg?.id??null,error:{code:-32603,message:e.message}})}
 }
}else start()


function workspace(store){
 const access=accessControl()
 const state=store.work,get=store.get,save=store.save
 const plans=production(get,save)
 const prefs=get('extensions',{})
 let cat=catalog()
 function selection(){return active(cat,prefs)}

 let project=new Project(),sid=randomUUID(),messages=[],threads=get('threads',[]),log=[],busy=null,notice=''
 const archive=new Map(),pending=recoveries(state,get)
 const noteKey=()=> 'notes-'+projectIdentity(project)
 const note=()=>get(noteKey(),{text:'',revision:''})
 const plan=()=>plans.view(project,sid)
 const recovery=()=>{
  const j=pending.get(sid)
  if(!j||busy)return null
  return {id:j.id,text:j.text,provider:j.provider,model:j.model,plain:j.plain,steps:j.trace.length,edits:j.append.reduce((n,e)=>n+(e.changes||1),0),plan:j.loop.plan,
   usage:totals(j.readings),reason:recoverable(j,project,log,selection(),note().text,plan().revision),cause:j.loop.interruption||''}
 }
 const drop=()=>{
  pending.delete(sid)
  try{clearCheckpoint(state,sid)}catch{notice='清理旧任务记录失败。'}
 }
 if(fs.existsSync(state))for(const f of fs.readdirSync(state)){
  if(!/^[a-f0-9-]{36}\.json$/.test(f))continue
  const id=f.slice(0,-5),r=get(id,null)
  if(!r?.messages)continue
  archive.set(id,indexTasks(id,r));plans.index(id,r)
 }
 function delivered(status){
  messages=messages.map(m=>m.owner===sid&&m.delivery==='草稿'?{...m,delivery:status}:m)
 }
 const native={...detect(),legacy:availableLegacy(),favorites:get('local-projects',[]).filter(f=>typeof f==='string'&&fs.existsSync(f))}
 let stamp='',pendingStamp='',pendingTime=0,lastProbe=0,conflict=false
 const sync=()=>{
  if(project.demo||busy||pending.has(sid)||Date.now()-lastProbe<850)return
  lastProbe=Date.now()
  try{
   const next=fileStamp(project)
   if(next===stamp){pendingStamp='';conflict=false;return}
   if(next!==pendingStamp){pendingStamp=next;pendingTime=Date.now();return}
   if(Date.now()-pendingTime<650)return
   if(conflict)return
   const p=new Project(project.root)
   if(log.length){
    for(const edit of project.edits)if(edit.file.toLowerCase().startsWith('data/')&&p.files.get(edit.file)!==project.files.get(edit.file)){conflict=true;return}
    for(const row of log)p.run(row.name,row.args)
   }
   if(p.maps.has(project.focus))p.focus=project.focus
   project=p;stamp=next;pendingStamp='';notice=''
   if(messages.length)record()
  }catch{conflict=true}
 }
 const fingerprint=p=>hash(JSON.stringify([...p.files]))
 const record=(p=project,history=messages,actions=log)=>{
  const next=[{sid,title:history.findLast(m=>m.role==='user')?.content.slice(0,48)||'新对话',project:p.title,root:p.root||''},...threads.filter(t=>t.sid!==sid)].slice(0,80)
  const row={root:p.root||'',title:p.title,messages:history,focus:p.focus,fingerprint:fingerprint(p),bases:Object.fromEntries(p.files),drafts:p.edits,log:actions}
  save(sid,row)
  archive.set(sid,indexTasks(sid,row));plans.index(sid,row)
  try{plans.reconcile(p,sid)}catch{notice='制作记录已保存，计划索引需重新加载。'}
  threads=next
  try{save('threads',threads)}catch{notice='会话已保存，最近对话索引写入失败。'}
 }
 const sessionReadings=()=>messages.filter(m=>m.owner===sid).flatMap(m=>m.readings||[])
 let language=get('language','en')
 const snapshot=()=>displayState({production:plan(),access:access.view(project),account:get('profile'),platform:process.platform,language,providers,sid,threads,notice,native,notes:note(),recovery:recovery(),
  paused:[...pending.values()].map(j=>({id:j.id,sid:j.sid,project:j.title,title:j.text.slice(0,64)})),
  active:busy?{task:busy.task,text:busy.job.text,model:busy.job.model,provider:busy.job.provider}:null,engine:capabilities(project),formats:engines.map(e=>e.marker),history:messages,usage:totals(sessionReadings()),tasks:[...archive.values()].flat().sort((a,b)=>b.started-a.started),root:project.root||'',info:project.overview(),view:project.view(project.focus),rev:project.rev,
  catalog:cat.items.map(({name,kind,title,description,key,defaultOn,body})=>({name,kind,title,description,key,on:prefs[key]??defaultOn,bundled:defaultOn,body})),errors:cat.errors,hasKey:!!accountSecret('DEEPSEEK_API_KEY')})
 function load(id,root){
  if(id)check(archive.has(id)||threads.some(t=>t.sid===id),'对话不存在。')
  const old=id?get(id,null):null
  check(!id||old,'记录无法读取。')
  let p=new Project(old?.root??root)
  let nextLog=old?.log||[],warning=''
  if(nextLog.length)try{
   if(old.fingerprint!==fingerprint(p)){
    check(old.bases&&old.drafts?.length&&old.drafts.every(e=>!e.file.toLowerCase().startsWith('data/')||p.files.get(e.file)===old.bases[e.file]),'源文件变化')
   }
   for(const row of nextLog)p.run(row.name,row.args)
  }catch{
   p=new Project(old.root)
   warning='旧草稿与当前工程冲突。已打开新会话，旧记录保留。'
   old.messages.push({role:'assistant',content:warning+'\n'+(old.drafts||[]).map(e=>e.file+' · '+e.name+' · '+e.summary).join('\n')})
   id=null;nextLog=[]
  }
  if(p.maps.has(old?.focus))p.focus=old.focus
  if(project.root!==p.root||nextLog.length)access.clear()
  project=p;log=nextLog;notice=warning;messages=old?.messages||[];sid=id||randomUUID()
  stamp=fileStamp(project);pendingStamp='';conflict=false
 }
 const pick=pickFolder
 const explicit=launchProject(process.argv.slice(2),engines.map(e=>e.marker))
 const initial=explicit||native.favorites[0]
 if(initial&&!process.argv.includes('--demo'))try{load(null,initial)}catch(e){if(explicit)notice='打开工程失败 · '+e.message}
 const interrupted=[...pending.values()].filter(j=>!explicit||j.root===(project.root||'')).sort((a,b)=>b.started-a.started)[0]
 if(interrupted&&(!process.argv.includes('--demo')||!interrupted.root))try{load(interrupted.sid)}catch{notice='上次任务的工程无法加载。'}
 return {busy:()=>!!busy,abort:()=>busy?.abort(),async handle(req,res,json,b){
   if(req.url==='/research-key'){
    if(b.value!==undefined){
     check(typeof b.value==='string'&&/^[\x21-\x7e]{0,300}$/.test(b.value),'无效的 Key。')
     save('research',b.value)
    }
    json({configured:!!get('research','')});return
   }
   if(req.url==='/models'){
    const slots=get('models',{})
    if(!b.kind){json(slots);return}
    check(['chat',...kinds].includes(b.kind),'无效的模型用途。')
    if(b.config){
     const c=b.config
     if(b.kind==='chat')modelSpec(c.provider,c.model,c.key,c.endpoint,c.plain,c.advanced)
     else serviceSpec(b.kind,c)
    }
    if(b.config&&b.keep===true)slots[b.kind]={...b.config,kind:b.kind,keep:true}
    else delete slots[b.kind]
    save('models',slots)
    json({ok:true});return
   }
   if(req.url==='/avatar'){
    const profile=get('profile')
    if(b.data){
     const buf=binary64(b.data,1024*1024)
     profile.avatar='data:'+imageType(buf)+';base64,'+buf.toString('base64')
    }else delete profile.avatar
    save('profile',profile)
    json(profile);return
   }
   if(req.url==='/steer'){
    check(b.sid===sid&&b.task&&b.task===busy?.task,'该任务已结束。')
    busy.steer(b.text);json({ok:true});return
   }
   if(req.url==='/pause'){
    check(b.sid===sid&&b.task&&b.task===busy?.task,'该任务已结束。')
    busy.pause();json({ok:true});return
   }
   if(req.url==='/stop'){check(b.sid===sid&&b.task&&b.task===busy?.task,'该任务已结束。');busy.abort();json({ok:true});return}
   if(req.url==='/live'){
    sync()
    const now=runtime(project,'status')
    json({sid,conflict,sync:!busy&&b.rev!==project.rev,live:now&&{scene:now.scene,trace:now.trace,cues:now.cues?.slice(-18),engineVersion:now.engineVersion,mapId:now.mapId,x:now.x,y:now.y,events:now.events?.length,copy:now.copy,stale:now.stale,error:now.error,switches:now.switches?.length}})
    return
   }
   if(req.url==='/state'){json(snapshot());return}
   if(req.url==='/follow'){
    check(b.sid===sid,'会话已切换，请刷新。')
    if(!busy){res.end(JSON.stringify({type:'done',state:snapshot()})+'\n');return}
    check(b.task===busy.task,'任务已变化，请刷新。')
    busy.attach(res);return
   }
   check(!busy,'当前任务尚未结束。')
   if(pending.has(sid)&&['/undo','/apply','/discard','/memory','/link','/production'].includes(req.url))throw Error('请先处理未结束的任务。')
   if(req.url!=='/state')check(b.sid===sid,'另一个窗口切换了会话，请刷新。')
   if(req.url==='/run'&&b.resume&&pending.has(sid)&&fileStamp(project)!==stamp){
    const old=sid
    load(old)
    check(sid===old,'原会话草稿已冲突，请在制作计划中查看。')
    b.rev=project.rev
   }
   if(['/run','/play','/editorPlay','/cell','/apply','/link','/export','/undo'].includes(req.url)){
    check(b.rev===project.rev,'工程版本已变化，请刷新后重试。')
    check(!conflict,'工程有外部修改，当前草稿仍保留。请在新对话中载入最新工程。')
    check(fileStamp(project)===stamp,'工程刚刚保存，等待自动同步后重试。')
   }
   switch(req.url){
    case '/production':{
     check(b.rev===project.rev&&b.root===(project.root||''),'请刷新当前工程。')
     check(![...pending.values()].some(j=>j.assignment&&j.root===(project.root||'')),'请先处理这个工程的暂停任务。')
     if(b.operation==='review')check(!conflict&&fileStamp(project)===stamp,'请先同步最新工程。')
     plans.change(project,sid,b)
     break
    }
    case '/access':{
     access.change(project,b)
     break
    }
    case '/language':{
     check(['zh-CN','en','ja','ko'].includes(b.language),'Unsupported language')
     save('language',b.language);language=b.language;break
    }
    case '/vault':{
     const v=vault(here,project)
     if(b.exportNotes===true){json({folder:v.exportNotes(exportBase)})}
     else if(b.mkdir){json({folder:v.mkdir(b.mkdir)})}
     else if(b.move){const name=v.move(b.move);json(vault(here,project).read(name))}
     else if(b.save){
      const name=v.save(b.save)
      json(vault(here,project).read(name))
     }else if(b.name)json(v.read(b.name))
     else json({...v.search(b.query,b.offset),dir:v.dir,folders:v.folders,names:b.query?[]:v.names})
     return
    }
    case '/memory':{
     const n=note()
     check(b.revision===n.revision,'工程约定已从别处修改，请重新打开。')
     check(typeof b.text==='string'&&b.text.length<=6000,'工程约定最多 6000 字。')
     save(noteKey(),{text:b.text.trim(),revision:randomUUID()});break
    }
    case '/abandon':{
     const j=pending.get(sid)
     check(j&&j.id===b.id,'任务已结束。')
     const history=messages.concat(finishPair(j,'已取消中断的任务，未合入本轮草稿。',true,true))
     record(project,history,log);messages=history;drop();break
    }
    case '/detect':json(detect());return
    case '/editor':json(await runtime(project,'openEditor'));return
    case '/cell':json(cellLabels(project,b.mapId,await invoke(project,[],'inspect_cell',{mapId:b.mapId,x:b.x,y:b.y}),language));return
    case '/newRGSS':
    case '/newMV':{
     check(typeof b.root==='string'&&b.root&&path.isAbsolute(b.root),'请填写新工程完整路径。')
     check(!path.resolve(b.root).toLowerCase().startsWith(path.resolve(accountBase).toLowerCase()+path.sep),'请在账户目录外创建工程。')
     if(req.url==='/newRGSS'){
      check(native.legacy.includes(b.version),'Missing RPG Maker installation')
      const made=await createLegacy(b.version,b.root)
      load(undefined,made.root)
     }else load(undefined,newMV(b.root,language))
     break
    }
    case '/editorPlay':{
     const r=await runtime(project,'start','editor')
     json({title:r.editor.title,pid:r.pid,summary:r.summary});return
    }
    case '/link':json({file:runtime(project,'link')});return
    case '/play':runtime(project,'play');json({ok:true});return
    case '/pick':json({root:await pick()});return
    case '/open':load(b.id,b.root||'');break
    case '/focus':project.get(b.mapId);project.focus=b.mapId;break
    case '/reload':cat=catalog();break
    case '/toggle':{
     const item=cat.items.find(i=>i.key===b.key);check(item,'扩展已变更。')
     check(!b.on||item.defaultOn||b.trust===true,'需要确认该扩展来源。')
     prefs[item.key]=!!b.on;save('extensions',prefs);break
    }
    case '/clear':load(null,project.root||'');break
    case '/diff':{
     check(b.rev===project.rev,'草稿版本已变更。')
     json(archivePreview(project,b.index));return
    }
    case '/undo':{
     const id=log.at(-1)?.taskId
     check(id,'没有可撤销的草稿。')
     const prior=log.filter(x=>x.taskId!==id)
     const p=new Project(project.root)
     for(const row of prior)p.run(row.name,row.args)
     if(p.maps.has(project.focus))p.focus=project.focus
     const history=messages.map(m=>m.taskId===id?{...m,delivery:'已撤销'}:m)
     history.push({role:'assistant',content:'已撤销上一批 '+(project.edits.length-p.edits.length)+' 项草稿。'})
     record(p,history,prior)
     project=p;messages=history;log=prior
     break
    }
    case '/discard':{
     check(b.rev===project.rev,'草稿发生变化。')
     const m=messages
     const oldId=sid;load(null,project.root||'')
     messages=m;sid=oldId;delivered('已放弃');messages.push({role:'assistant',content:'已放弃草稿，重新读取工程。'});record();break
    }
    case '/deliveries':{
     const rows=fs.readdirSync(store.output,{withFileTypes:true}).filter(f=>f.isDirectory()&&/^(?:DEMO|Patch)-[a-z0-9.-]+$/i.test(f.name)).map(f=>{
      const dir=path.join(store.output,f.name)
      if(!fs.existsSync(path.join(dir,'index.tsk')))return null
      try{
       const review=JSON.parse(store.read(path.join(dir,hash('review.json'))).toString())
       return {folder:path.join('output',f.name),title:review.title,edits:review.edits.length,time:fs.statSync(dir).mtimeMs}
      }catch{return null}
     }).filter(Boolean).sort((a,b)=>b.time-a.time)
     json(rows);return
    }
    case '/release':{
     check(typeof b.folder==='string'&&path.dirname(b.folder)==='output','无效的交付记录。')
     const dir=path.join(store.output,path.basename(b.folder))
     const folder=releaseOutput(dir,exportBase)
     json({folder});return
    }
    case '/reveal':{
     check(typeof b.folder==='string','未找到导出文件夹。')
     await showExport(exportBase,b.folder)
     json({ok:true});return
    }
    case '/export':{
     const folder=path.join('output',path.basename(project.exportFiles(store.output,b.rev)))
     messages.push({role:'assistant',content:'已保存到加密工作区，原工程未改动。',folder})
     record();break
    }
    case '/apply':{
     check(!conflict&&b.intent==='save-reviewed-draft','保存有冲突，请重载。')
     const folder=path.join('output',path.basename(project.apply(store.output,b.rev)))
     project=new Project(project.root);log=[];stamp=fileStamp(project);notice=''
     delivered('已写入')
     messages.push({role:'assistant',content:'改动已写入工程。备份在 before 目录。请在编辑器中重新打开工程。',folder})
     record();break
    }
    case '/run':{
     check(Object.hasOwn(endpoints,b.provider),'请先接入模型 API。')
     check(b.kind||b.provider!=='deepseek'||b.key||accountSecret('DEEPSEEK_API_KEY'),'请先填写 API Key。')
     check(typeof b.text==='string'&&b.text.trim(),'请输入任务。')
     check(typeof b.task==='string'&&b.task.length>0,'缺少任务标识。')
     check(b.focus===project.focus,'另一个窗口已切换地图，请刷新。')
     const previous=pending.get(sid)
     check(previous?previous.id===b.resume:!b.resume,'待恢复任务已变化，请刷新。')
     check(b.text.length<14000,'任务描述过长。')
     if(!archive.has(sid))record()
     const auto=access.begin(project,b)
     b.brave=get('research','')
     const context=previous||b.kind?null:plans.prepare(project,sid,b.text,b)
     if(context?.assignment){
      check(![...pending.values()].some(j=>j.root===(project.root||'')&&j.assignment),'请先继续暂停的阶段。')
      const title=context.assignment.step
      try{
       const v=vault(here,project)
       const names=v.names.map(name=>name.split('/').at(-1).replace(/\.md$/i,'')).filter(t=>t.length>=2&&(title+' '+b.text+' '+context.assignment.objective).includes(t))
       if(names.length)context.brief.notes=names.slice(0,3).map(n=>v.search(n).matches[0]).filter(Boolean)
      }catch{context.brief.noteError='笔记索引暂不可用'}
     }
     const current=startJob({body:b,language,previous,production:context,planRevision:plan().revision,project,log,sid,items:selection(),memory:note().text,save,history:messages,
      search:historySearch(project,archive,get),readings:sessionReadings()})
     busy=current
     pending.delete(sid)
     current.attach(res)
     const j=current.job
     j.timeline.push({type:'access',mode:auto?'full':'standard',at:Date.now()})
     let result
     try{
      const {reply,p,actions}=await current.run()
      check(fileStamp(p)===stamp,'执行期间工程已保存，本轮草稿未提交。请等同步完成再试。')
      const history=[...messages,...finishPair(j,reply)]
      notice='';record(p,history,actions)
      project=p;log=actions;messages=history
      if(auto&&j.steered&&j.append.length){
       history.at(-1).timeline.push({type:'delivery',mode:'full',result:'held',reason:'steered',at:Date.now()})
       record()
      }
      if(auto&&!j.steered&&j.append.length){
       const m=messages.at(-1)
       const ok=autoDeliver(project,store.output,m)
       if(!ok)access.clear()
       else if(!project.demo){
        log=[]
        try{
         const fresh=new Project(project.root)
         if(fresh.maps.has(project.focus))fresh.focus=project.focus
         project=fresh;stamp=fileStamp(project)
        }catch{conflict=true;access.clear();notice='写入已完成，请重新打开工程。'}
       }
       try{record()}catch{notice='交付结果 '+m.delivery+'，会话索引保存失败。'}
      }
      drop()
      result={type:'done'}
     }catch(e){
      current.time()
      const canceled=current.signal.aborted
      const error=canceled?'已停止。本轮草稿已撤回。':e.message
      if(!canceled&&(e.code==='CHECKPOINT_PAUSE'||e.code==='PROVIDER_UNAVAILABLE'&&j.loop.started&&!j.loop.effect)){
       j.loop.interruption=e.message
       try{save('pending-'+sid,j)}catch{notice='暂停状态记录失败，已保留上一个检查点。'}
       pending.set(sid,j)
       notice=e.code==='CHECKPOINT_PAUSE'?e.message:'模型暂不可用，已保存进度。'
       result={type:'paused',error}
      }else{
       const history=[...messages,...finishPair(j,error,true,canceled)]
       try{record(project,history);messages=history;drop()}
       catch{notice='会话保存失败。请检查磁盘。';pending.set(sid,j)}
       result={type:'fail',error}
      }
     }finally{busy=null}
     current.end({...result,state:snapshot()})
     return
    }
    default:throw Error('未定义请求。')
   }
   json(snapshot())
 }}
}

function start(){
 const secret=randomBytes(28).toString('hex')
 const gate=accountGate(undefined,Date.now,undefined,workspace)
 setInterval(gate.expire,5000).unref()
 let origin
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; media-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
  const json=obj=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(obj))}
  try{
   check('http://'+req.headers.host===origin,'Host 不匹配')
   if(req.method==='GET'){
    const file={'/':'index.html','/style.css':'style.css','/production.js':'production.js','/ui.js':'ui.js','/i18n.js':'i18n.js','/account.js':'account.js','/media.js':'media.js','/workspace.js':'workspace.js','/Tsukuru.svg':'Tsukuru.svg'}[req.url]
    if(!file||typeof file!=='string'){res.writeHead(404);res.end();return}
    res.setHeader('Content-Type',({'index.html':'text/html','style.css':'text/css','production.js':'text/javascript','ui.js':'text/javascript','i18n.js':'text/javascript','account.js':'text/javascript','media.js':'text/javascript','workspace.js':'text/javascript','Tsukuru.svg':'image/svg+xml'})[file]+'; charset=utf-8')
    res.end(fs.readFileSync(path.join(here,'web',file)));return
   }
   check(req.method==='POST'&&req.headers['x-tsukuru']===secret&&(!req.headers.origin||req.headers.origin===origin),'当前窗口已失效。请用启动器链接重新打开。')
   let body=''
   req.setEncoding('utf8')
   for await(const c of req){body+=c;check(body.length<(req.url==='/run'?17000000:req.url==='/avatar'?1450000:req.url==='/vault'?250000:50000),'输入过长。')}
   const b=JSON.parse(body||'{}')
   await gate.handle(req,res,json,b)
  }catch(e){if(!res.headersSent){res.statusCode=400;json({error:e.message})}else res.end()}
 })
 if(desktop){
  let stopping=false
  const stop=()=>{
   if(stopping)return
   stopping=true
   gate.lock()
   server.close(()=>process.exit(0))
   setTimeout(()=>process.exit(0),2500).unref()
  }
  process.stdin.once('end',stop)
  process.stdin.once('error',stop)
  process.stdin.resume()
 }
 server.listen(0,'127.0.0.1',()=>{
  origin='http://127.0.0.1:'+server.address().port
  const url=origin+'/#'+secret
  if(desktop){process.stdout.write(url+'\n');return}
  console.log('\n  Tsukuru / RPG Maker Agent\n  '+url+'\n  Ctrl+C to quit.\n')
  if(!process.argv.includes('--no-open'))openBrowser(url)
 })
}
