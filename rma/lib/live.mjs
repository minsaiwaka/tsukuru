import {editorWindow} from './native-mv.mjs'
import {setTimeout as wait} from 'node:timers/promises'
import {owner} from './accounts.mjs'
import os from 'node:os'
import {installed} from './platform.mjs'
import path from 'node:path'
import fs from 'node:fs'
import {spawn,execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import {check,hash,testPlugin} from './project.mjs'
const home=fileURLToPath(new URL('../',import.meta.url))
const config=()=>path.join(os.tmpdir(),'Tsukuru-play',owner()?.uid||'external')
const {binary,editor}=installed
export function detect(){
 let recent=''
 if(process.platform==='win32')try{
  const txt=execFileSync('reg.exe',['query','HKCU\\Software\\KADOKAWA\\RPGMV','/v','projectFileUrl'],{windowsHide:true,timeout:2500}).toString()
  const url=txt.match(/file:\/\/\/[^\r\n]+/)?.[0]
  if(url){const f=fileURLToPath(url.trim());if(fs.existsSync(f))recent=path.dirname(f)}
 }catch{}
 return {editor:fs.existsSync(editor),runtime:fs.existsSync(binary),recent}
}
export async function openEditor(p){
 check(!p.demo&&p.version==='MV'&&fs.existsSync(editor),'需要先打开真实 MV 工程，并设置正确的 MV 路径。')
 const mark=fs.readdirSync(p.root).find(s=>s.toLowerCase().endsWith('.rpgproject'))
 check(mark,'未找到 MV 工程入口。')
 const proc=spawn(editor,[path.join(p.root,mark)],{cwd:path.dirname(editor),windowsHide:false,stdio:'ignore',detached:true})
 await new Promise((resolve,reject)=>{
  proc.once('error',()=>reject(Error('无法启动 RPGMV.exe，请检查编辑器路径。')))
  proc.once('spawn',resolve)
 })
 proc.unref()
 return editorWindow(proc,p.title,'open')
}
export function fileStamp(p,excludeMaps=false){
 if(!p.root)return ''
 const parts=[]
 for(const d of p.legacy?['Data','Graphics/Characters','.']:['data','js','js/plugins','img/characters','img/pictures','img/faces','img/system','img/tilesets','img/parallaxes','img/animations','movies','img/battlebacks1','img/battlebacks2','img/titles1','img/titles2','img/enemies','img/sv_enemies','img/sv_actors','audio/bgm','audio/bgs','audio/me','audio/se']){
  const base=path.join(p.root,d)
  if(!fs.existsSync(base))continue
  for(const f of fs.readdirSync(base,{withFileTypes:true})){
   if(excludeMaps&&d.toLowerCase()==='data'&&/^Map\d+\.(?:json|rvdata2|rxdata)$/i.test(f.name))continue
   if(!f.isFile()||!/\.(json|png|js|ogg|m4a|rvdata2|rxdata|ini|rxproj|rvproj2)$/i.test(f.name))continue
   const stat=fs.statSync(path.join(base,f.name))
   parts.push(d,f.name,stat.size,stat.mtimeMs)
  }
 }
 return hash(JSON.stringify(parts))
}
function copyFiles(from,to){
 const stat=fs.lstatSync(from)
 check(!stat.isSymbolicLink(),'试玩副本不跟随链接。')
 if(stat.isFile()){fs.copyFileSync(from,to,fs.constants.COPYFILE_EXCL);return}
 if(!stat.isDirectory())return
 fs.mkdirSync(to,{recursive:true})
 for(const f of fs.readdirSync(from))copyFiles(path.join(from,f),path.join(to,f))
}
const bridge=fs.readFileSync(new URL('bridge.txt',import.meta.url),'utf8')
 .replace('__PRESENTATION__',()=>fs.readFileSync(new URL('presentation.txt',import.meta.url),'utf8'))
function script(dir,copy,rev){
 return bridge.replace('__LIVE_DIR__',()=>JSON.stringify(dir)).replace('__LIVE_COPY__',String(copy)).replace('__REV__',()=>JSON.stringify(rev))
}
function manual(p){return path.join(config(),'f5',hash(p.root).slice(0,20))}
export function link(p){
 check(!p.demo&&p.version==='MV','仅支持本机 MV 工程。')
 const dest=path.join(p.root,'js/plugins','TsukuruLink.js')
 const base=manual(p)
 fs.mkdirSync(base,{recursive:true})
 check(fs.realpathSync(path.dirname(dest))===path.dirname(dest),'插件目录异常。')
 const code=script(base,false,'F5')
 if(fs.existsSync(dest))check(fs.readFileSync(dest,'utf8')===code,'已有其他同名文件，请先核实版本或位置。')
 else fs.writeFileSync(dest,code,{flag:'wx'})
 return dest
}
function readLive(dir){
 if(!dir)return null
 try{
  const f=path.join(dir,'state.json')
  if(fs.statSync(f).size>400000)return null
  const data=JSON.parse(fs.readFileSync(f,'utf8'))
  return Math.abs(Date.now()-data.timestamp)<3600?data:null
 }catch{return null}
}
const runs=new Map()
export function status(p){
 if(p.demo||p.version!=='MV')return null
 const job=runs.get(p.root)
 if(job&&job.owner!==owner()?.uid)return null
 const data=job?readLive(job.dir):readLive(manual(p))
 if(data)return {...data,editor:job?.window,stale:!!(data.copy&&data.revision!==p.rev)}
 if(job)return {scene:Date.now()-job.started>20000?'等待引擎回传':'正在启动',copy:true}
 return null
}
export function play(p,{hidden=false,editorMode=false}={}){
 check(!p.demo&&p.version==='MV','请选择本机 MV 工程。')
 check(!runs.has(p.root),'该工程的试玩副本正在运行，请先关闭试玩窗口。')
 check(fs.existsSync(binary),'找不到 MV 运行时。请设置 RMA_MV_HOME 或 RMA_MV_RUNTIME。')
 const base=path.join(config(),'runs')
 fs.mkdirSync(base,{recursive:true})
 const dir=fs.mkdtempSync(path.join(base,'mv-')),game=path.join(dir,'project')
 check(!dir.startsWith(p.root+path.sep),'请把助手放在工程外部。')
 fs.mkdirSync(game)
 const clean=(attempt=0)=>{
  if(path.dirname(dir)!==base||!path.basename(dir).startsWith('mv-'))return
  fs.rm(dir,{recursive:true,force:true,maxRetries:1,retryDelay:180},err=>{
   if(!err)return
   if(attempt<9)setTimeout(()=>clean(attempt+1),Math.min(4000,400*2**attempt)).unref()
   else console.warn('Temporary session still in use:',dir)
  })
 }
 try{
  for(const item of ['data','js','img','audio','fonts','icon','movies','css','effects','index.html','package.json']){
   const src=path.join(p.root,item)
   if(fs.existsSync(src))copyFiles(src,path.join(game,item))
  }
  for(const [rel,digest] of p.files)check(hash(fs.readFileSync(path.join(game,rel)))===digest,'工程已更新，请先同步。')
  const f5=path.join(game,'js','plugins','TsukuruLink.js')
  if(fs.existsSync(f5)&&fs.readFileSync(f5,'utf8').includes('@plugindesc Tsukuru • MV playtest telemetry'))fs.writeFileSync(f5,'// Separate playtest bridge active.')
  for(const [rel,body] of p.outputs())if(rel.startsWith('data/')||rel.startsWith('img/')||rel.startsWith('audio/se/')){
   const dest=path.join(game,rel)
   fs.mkdirSync(path.dirname(dest),{recursive:true})
   fs.writeFileSync(dest,body)
  }
  const idx=path.join(game,'index.html')
  const original=fs.readFileSync(idx,'utf8')
  check(/<\/body>/i.test(original),'工程缺少标准 index.html。')
  const pkgfile=path.join(game,'package.json')
  const orig=JSON.parse(fs.readFileSync(pkgfile,'utf8').replace(/^\uFEFF/,''))
  fs.writeFileSync(pkgfile,JSON.stringify({name:'TsukuruPlaytest',main:'index.html?test',window:{width:orig.window?.width||816,height:orig.window?.height||624,title:'Tsukuru / MV',toolbar:false,show:!hidden}}))
  fs.writeFileSync(path.join(game,'tsukuru-bridge.js'),script(dir,true,p.rev)+(p.hud?'\n'+testPlugin:'')+(hidden?'\nAudioManager.playBgm=AudioManager.playBgs=AudioManager.playMe=AudioManager.playSe=function(){};':''))
  fs.writeFileSync(idx,original.replace(/<\/body>/i,'<script src="tsukuru-bridge.js"></script></body>'))
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/SECRET|TOKEN|KEY|PASS|COOKIE|CRED|NODE_OPTIONS/i.test(k)))
  if(editorMode){
   check(fs.existsSync(editor),'未找到本机 RPGMV.exe。')
   const marker=fs.readdirSync(p.root).find(f=>f.toLowerCase().endsWith('.rpgproject'))
   const target=path.join(game,'Game.rpgproject')
   fs.copyFileSync(path.join(p.root,marker),target)
   const child=spawn(editor,[target],{cwd:path.dirname(editor),stdio:'ignore',env,windowsHide:false})
   const local={dir,child,editorMode,owner:owner()?.uid,started:Date.now(),title:p.title}
   runs.set(p.root,local)
   const release=()=>{if(runs.get(p.root)===local)runs.delete(p.root);setTimeout(()=>clean(),1500).unref()}
   child.once('exit',release);child.once('error',release)
   return child
  }
  const child=spawn(binary,['--user-data-dir='+path.join(dir,'profile'),'--disable-background-timer-throttling',...(hidden?['--mute-audio']:[]),game,'test'],{cwd:game,stdio:'ignore',windowsHide:hidden,env})
  const finish=()=>{if(runs.get(p.root)?.dir===dir)runs.delete(p.root);clean()}
  runs.set(p.root,{dir,child,owner:owner()?.uid,started:Date.now()});child.once('exit',finish);child.once('error',finish)
  return child
 }catch(e){clean();throw e}
}
export async function walk(p,moves,signal,progress){
 check(Array.isArray(moves)&&moves.length&&moves.length<=32&&moves.every(d=>[2,4,6,8].includes(d)),'移动需为至多 32 个方向编号。')
 const st=status(p),job=runs.get(p.root)
 check(st?.copy&&job&&st.scene==='Scene_Map'&&!st.stale,'需要先由用户启动与草稿一致的独立试玩，并进入地图。')
 check(st.status!=='moving','当前正在走动。')
 const id=randomUUID(),target=path.join(job.dir,'request.json')
 const send=v=>{fs.writeFileSync(target+'.tmp',JSON.stringify(v));fs.renameSync(target+'.tmp',target)}
 send({id,moves,at:Date.now()})
 let count=-1
 for(let i=0;i<165;i++){
  await new Promise(r=>setTimeout(r,110))
  if(signal?.aborted){send({id:randomUUID(),moves:[],at:Date.now()});signal.throwIfAborted()}
  const r=status(p)
  if(r?.request===id&&r.steps?.length!==count){
   count=r.steps.length
   progress?.('实走指令 '+count+'/'+moves.length+' · 地图 '+r.mapId+' ('+r.x+', '+r.y+')')
  }
  if(r?.request===id&&r.status!=='moving'&&!r.moving)return r
 }
 throw Error('试玩未在时限内返回，检查事件等待或窗口是否还在运行。')
}


export async function start(p,mode,signal){
 if(runs.has(p.root))throw Error('当前工程已有试玩窗口，请先读取 live_state。')
 signal?.throwIfAborted()
 const editorMode=mode==='editor'
 const child=play(p,{editorMode})
 const job=runs.get(p.root)
 if(editorMode)job.window=await editorWindow(child,p.title,'play')
 for(let n=0;n<120;n++){
  await wait(150,undefined,{signal})
  const st=status(p)
  if(st?.copy&&st.scene&&st.scene.startsWith('Scene_')&&!['Scene_Boot','Scene_Base'].includes(st.scene)&&st.controls){
   return {...st,summary:(editorMode?'RPGMV.exe → ':'')+'Game.exe · '+st.engineVersion+' · '+st.scene}
  }
  if(child.exitCode!==null||!runs.has(p.root))throw Error('试玩进程退出，未收到引擎数据。')
 }
 throw Error('尚未收到游戏场景。请查看编辑器或游戏加载提示。')
}
export async function input(p,args,signal,progress){
 const job=runs.get(p.root)
 const st=status(p)
 check(job&&job.owner===owner()?.uid,'当前账户没有这个工程的受控副本。')
 if(args.action==='close'&&!st?.controls&&job.editorMode){
  await editorWindow(job.child,job.title,'close')
  return {summary:'已发送关闭编辑器副本请求。',status:'closing'}
 }
 check(st?.controls&&st.copy&&(!st.stale||args.action==='close'),'请先启动本版试玩副本，确认工程没有外部修改。')
 check(!['moving','acting'].includes(st.status),'前一个输入尚未结束。')
 if(args.action==='select')check(args.index!==undefined||args.symbol,'需指定窗口指令 symbol 或从 0 开始的 index。')
 if(args.action==='probe')check(Number.isInteger(args.x)&&Number.isInteger(args.y),'需要探测格坐标。')
 const id=randomUUID(),target=path.join(job.dir,'request.json')
 const send=(data)=>{fs.writeFileSync(target+'.tmp',JSON.stringify(data));fs.renameSync(target+'.tmp',target)}
 signal?.throwIfAborted()
 send({id,control:args,at:Date.now()})
 let last=''
 for(let i=0;i<260;i++){
  await wait(110)
  if(signal?.aborted){send({id:randomUUID(),moves:[],at:Date.now()});signal.throwIfAborted()}
  const r=status(p)
  if(r?.request!==id)continue
  if(last!==r.scene){progress?.('MV · '+r.scene);last=r.scene}
  if(r.status==='acting')continue
  if(args.action==='close'&&r.status==='finished'){
   await wait(460)
   if(job.editorMode&&job.child.exitCode===null)await editorWindow(job.child,job.title,'close')
   for(let j=0;j<35&&job.child.exitCode===null;j++)await wait(100)
   check(job.child.exitCode!==null,'窗口仍在运行，请核对编辑器是否在询问保存。')
   return {summary:'试玩副本已关闭。',status:'closed'}
  }
  return {...r,summary:[r.scene,r.status,r.window?.name,r.note].filter(Boolean).join(' · ')}
 }
 const sample=status(p)
 throw Error('MV 未确认输入 '+args.action+' · '+[sample?.scene,sample?.status,sample?.window?.name,sample?.error].filter(Boolean).join(' · '))
}
