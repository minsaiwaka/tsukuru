import fs from 'node:fs'
import {win32 as path} from 'node:path'
import {execFile,execFileSync,spawn} from 'node:child_process'
import {promisify} from 'node:util'
const exec=promisify(execFile)

function steamDirectory(){
 try{
  const out=execFileSync('reg.exe',['query','HKCU\\Software\\Valve\\Steam','/v','SteamPath'],{windowsHide:true,timeout:1200})
  const txt=out.toString('utf8')
  return (txt.includes('�')?new TextDecoder('gb18030').decode(out):txt).match(/SteamPath\s+REG_SZ\s+([^\r\n]+)/i)?.[1].trim()
 }catch{return ''}
}
export function libraryPaths(vdf){
 const dirs=[]
 for(const [,value] of vdf.matchAll(/^\s*"(?:path|\d+)"\s+"([^"\r\n]+)"/gmi)){
  const dir=value.replaceAll('\\\\','\\')
  if(/^[a-z]:[\\/]/i.test(dir))dirs.push(path.normalize(dir))
 }
 return dirs
}
export function systemPaths(env=process.env,steam=steamDirectory(),read=f=>fs.readFileSync(f,'utf8'),exists=fs.existsSync){
 const join=path.join
 const candidates=[]
 if(env.RMA_MV_HOME)candidates.push(env.RMA_MV_HOME)
 else if(env.RMA_MV_EDITOR)candidates.push(path.dirname(env.RMA_MV_EDITOR))
 else{
  const sources=new Set([steam,join(env['ProgramFiles(x86)']||'C:/Program Files (x86)','Steam')].filter(Boolean).map(d=>path.normalize(d)))
  const roots=new Set(sources)
  for(const d of sources)try{
   for(const root of libraryPaths(read(join(d,'steamapps/libraryfolders.vdf'))))roots.add(root)
  }catch{}
  roots.add('D:/SteamLibrary')
  for(const root of roots)candidates.push(join(root,'steamapps/common/RPG Maker MV'))
 }
 // Keep the editor, stock files and test runtime from the same installation.
 const folder=candidates.find(p=>exists(join(p,'RPGMV.exe')))||candidates.find(p=>exists(join(p,'nwjs-win-test/game.exe')))||candidates[0]
 const editor=env.RMA_MV_EDITOR||join(folder,'RPGMV.exe')
 const runtime=['nwjs-win-test/game.exe','nwjs-win-test/nw.exe','nwjs-win/nw.exe'].map(n=>join(folder,n))
 return {editor,binary:env.RMA_MV_RUNTIME||runtime.find(exists)||runtime[0],stock:join(folder,'NewData')}
}
export const installed=systemPaths()
export function openBrowser(url){
 const child=spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true,detached:true,stdio:'ignore'})
 child.once('error',()=>console.log('Open the address above in your browser.'))
 child.unref()
}
export async function pickFolder(){
 const script='Add-Type -AssemblyName System.Windows.Forms; $d=New-Object System.Windows.Forms.OpenFileDialog; $d.Title="RPG Maker"; $d.Filter="RPG Maker|*.rpgproject;*.rmmzproject;*.rvproj2;*.rxproj"; if($d.ShowDialog() -eq "OK"){[Console]::OutputEncoding=[Text.Encoding]::UTF8;[Console]::Write([IO.Path]::GetDirectoryName($d.FileName))}'
 try{
  const {stdout}=await exec('powershell.exe',['-NoProfile','-STA','-Command',script],{windowsHide:true,timeout:120000})
  return stdout.trim()
 }catch{throw Error('请粘贴工程目录 · Paste the project folder path.')}
}

export function launchProject(argv,markers){
 const arg=argv.find(s=>s&&!s.startsWith('-'))
 if(!arg)return ''
 const dir=markers.some(ext=>arg.toLowerCase().endsWith(ext))?path.dirname(arg):arg
 return path.resolve(dir)
}
export function exportDirectory(base,folder){
 if(typeof folder==='string'&&path.dirname(folder)===base&&/^(DEMO|Patch)-[a-z0-9.-]+$/i.test(path.basename(folder))){
  try{
   const actual=fs.realpathSync(folder)
   if(path.dirname(actual)===fs.realpathSync(base)&&fs.statSync(actual).isDirectory()&&fs.statSync(path.join(actual,'review.json')).isFile())return actual
  }catch{}
 }
 throw Error('未找到导出文件夹。')
}
export function showExport(base,folder){
 const actual=exportDirectory(base,folder)
 const child=spawn('explorer.exe',[actual],{windowsHide:false,detached:true,stdio:'ignore'})
 return new Promise((resolve,reject)=>{
  child.once('spawn',()=>{child.unref();resolve()})
  child.once('error',()=>reject(Error('无法打开资源管理器。')))
 })
}