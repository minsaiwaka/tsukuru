import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {libraryPaths} from './platform.mjs'

export const profiles={
 XP:{exe:'RPGXP',marker:'Game.rxproj',ext:'.rxdata',dll:'RGSS104E.dll'},
 VXAce:{exe:'RPGVXAce',marker:'Game.rvproj2',ext:'.rvdata2',dll:'RGSS301.dll'}
}
export function installation(version){
 const profile=profiles[version]
 if(!profile||process.platform!=='win32')return
 const steam=path.join(process.env['ProgramFiles(x86)']||'C:/Program Files (x86)','Steam')
 const roots=[steam]
 try{roots.push(...libraryPaths(fs.readFileSync(path.join(steam,'steamapps/libraryfolders.vdf'),'utf8')))}catch{}
 const home=[process.env['TSUKURU_'+version.toUpperCase()+'_HOME'],...roots.map(r=>path.join(r,'steamapps/common',profile.exe))]
  .find(d=>d&&fs.existsSync(path.join(d,profile.exe+'.exe'))&&fs.existsSync(path.join(d,profile.dll)))
 if(home)return {...profile,home,editor:path.join(home,profile.exe+'.exe'),rtp:path.join(home,'rtp')}
}
export function availableLegacy(){return Object.keys(profiles).filter(v=>installation(v))}
export const unique=()=>randomBytes(10).toString('hex')
export function editorTask(version,root,op,{log='',nonce=unique(),title=path.basename(root),marker,record=()=>{}}={}){
 const cfg=installation(version)
 if(!cfg)throw Error('Missing RPG Maker '+version+' installation')
 if(!['create','test'].includes(op)||!path.isAbsolute(root)||!title||!/^[a-f0-9]{20}$/.test(nonce))throw Error('Invalid editor task')
 if(log)fs.mkdirSync(log,{recursive:true})
 const config={editor:cfg.editor,root,marker:marker||cfg.marker,op,title,log,nonce}
 const env={TSUKURU_RGSS:Buffer.from(JSON.stringify(config)).toString('base64')}
 for(const key of ['SystemRoot','WINDIR','TEMP','TMP','Path','ProgramFiles','ProgramFiles(x86)','ProgramData','LOCALAPPDATA','APPDATA','USERPROFILE','ComSpec','PSModulePath','SystemDrive','HOMEPATH','HOMEDRIVE'])if(process.env[key])env[key]=process.env[key]
 const ps=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe')
 return new Promise((resolve,reject)=>{
  const child=spawn(ps,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',fileURLToPath(new URL('rgss-editor.ps1',import.meta.url))],{windowsHide:true,env})
  let err='',pending=''
  const watchdog=setTimeout(()=>{err+=' Editor timeout';child.kill()},90000)
  watchdog.unref()
  const steps=[]
  child.stdout.setEncoding('utf8')
  child.stdout.on('data',part=>{
   const lines=(pending+part).split(/\r?\n/)
   pending=lines.pop()
   for(const row of lines){
    const [at,step,detail]=row.split('\t')
    const event={at,version,op,nonce,step,detail}
    steps.push(event)
    if(log)fs.appendFileSync(path.join(log,'editor.jsonl'),JSON.stringify(event)+'\n')
    record(event)
   }
  })
  child.stderr.setEncoding('utf8')
  child.stderr.on('data',s=>{err+=s})
  child.on('error',reject)
  child.on('close',code=>{
   clearTimeout(watchdog)
   if(!code&&steps.some(e=>e.step===(op==='test'?'map':'save')))resolve(steps)
   else {
    if(log)fs.appendFileSync(path.join(log,'editor.jsonl'),JSON.stringify({at:new Date().toISOString(),version,op,nonce,error:err.slice(0,700)})+'\n')
    reject(Error(err.trim().slice(0,700)||'No editor receipt'))
   }
  })
 })
}
export async function createLegacy(version,folder,options={}){
 const root=path.resolve(folder),title=path.basename(root)
 if(!path.isAbsolute(folder)||fs.existsSync(root)||!fs.statSync(path.dirname(root)).isDirectory()||!title||/[<>:"|?*\x00-\x1f]|[ .]$/.test(title)||root.length>180)throw Error('Choose a new project folder under an existing directory.')
 const steps=await editorTask(version,root,'create',{...options,title})
 for(const file of [profiles[version].marker,'Game.ini','Game.exe',...['Map001','MapInfos','Scripts','System'].map(s=>'Data/'+s+profiles[version].ext)]){
  if(!fs.statSync(path.join(root,file)).size)throw Error('Editor failed to create '+file)
 }
 return {root,steps}
}
