import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {spawn} from 'node:child_process'
import {deflateSync} from 'node:zlib'
import {pack,unpack,value,string} from './marshal.mjs'
import {installation,editorTask,unique} from './rgss-native.mjs'
const bridge=fs.readFileSync(new URL('rgss-check.rb',import.meta.url),'utf8')
function copy(src,dst){
 const stat=fs.lstatSync(src)
 if(stat.isSymbolicLink())throw Error('RGSS test copy does not follow links.')
 if(stat.isFile()){fs.copyFileSync(src,dst,fs.constants.COPYFILE_EXCL);return}
 if(!stat.isDirectory())throw Error('Invalid project file.')
 fs.mkdirSync(dst)
 for(const f of fs.readdirSync(src))copy(path.join(src,f),path.join(dst,f))
}
export function markerOf(root,version){
 const cfg=installation(version)
 if(!cfg)throw Error('Missing RPG Maker '+version)
 const matches=fs.readdirSync(root).filter(f=>f.toLowerCase().endsWith(path.extname(cfg.marker)))
 if(matches.length!==1)throw Error('Expected a single native project file')
 return matches[0]
}
export function openEditor(p){
 const cfg=installation(p.version),marker=markerOf(p.root,p.version)
 const child=spawn(cfg.editor,[path.join(p.root,marker)],{cwd:cfg.home,detached:true,stdio:'ignore'})
 child.on('error',()=>{});child.unref()
 return {pid:child.pid,title:p.title}
}
export async function playtest(p,{log='',eventId=0,record}={}){
 const cfg=installation(p.version),xp=p.version==='XP'
 if(!cfg||!Number.isInteger(eventId)||eventId<0||eventId>999)throw Error('Invalid RGSS test')
 const nonce=unique(),title='Tsukuru-'+nonce.slice(0,10)
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'Tsukuru-RGSS-'))
 const root=path.join(tmp,title)
 fs.mkdirSync(root)
 const marker=markerOf(p.root,p.version)
 const data=name=>path.join(root,'Data',name+cfg.ext)
 try{
  for(const name of ['Data','Graphics','Fonts','Movies',marker,'Game.ini']){
   if(fs.existsSync(path.join(p.root,name)))copy(path.join(p.root,name),path.join(root,name))
  }
  fs.mkdirSync(path.join(root,'Audio'))
  for(const type of ['BGM','ME','BGS','SE'])fs.mkdirSync(path.join(root,'Audio',type))
  copy(path.join(cfg.home,xp?'System':'Projects','Game.exe'),path.join(root,'Game.exe'))
  if(!xp)fs.mkdirSync(path.join(root,'System'))
  const lib=(xp?'':'System\\')+cfg.dll
  copy(path.join(cfg.home,cfg.dll),path.join(root,lib))
  const ini=path.join(root,'Game.ini')
  const original=fs.readFileSync(ini,'latin1')
  if(!/^Scripts=Data[\\/]Scripts\.(rxdata|rvdata2)\s*$/im.test(original))throw Error('Unsupported RGSS Scripts path')
  fs.writeFileSync(ini,original.replace(/^Title=.*/im,'Title='+title).replace(/^Library=.*/im,'Library='+lib),'latin1')
  if(p.edits?.length){
   p.verify()
   for(const [rel,bytes] of p.outputs()){
    if(!/^Data\/Map\d{3}\.(rxdata|rvdata2)$/i.test(rel))throw Error('Unsupported test patch')
    fs.writeFileSync(path.join(root,rel),bytes)
   }
  }
  const sys=unpack(fs.readFileSync(data('System')))
  if(!xp)sys.fields['@game_title']=string(title)
  const bgm=sys.fields['@title_bgm']
  if(bgm)bgm.fields['@name']=string('',!xp)
  fs.writeFileSync(data('System'),pack(sys))
  const scripts=unpack(fs.readFileSync(data('Scripts')))
  const main=scripts.findLastIndex(row=>value(row[1])==='Main')
  if(main<0)throw Error('Main script not found')
  const code='module TsukuruPlay\n RUN_ID="'+nonce+'"\n XP='+xp+'\n EVENT_ID='+eventId+'\nend\n'+bridge
  scripts.splice(main,0,[Math.max(...scripts.map(s=>s[0]))+1,string('Tsukuru verification',!xp),string(deflateSync(code),false)])
  fs.writeFileSync(data('Scripts'),pack(scripts))
  const receipt=path.join(root,'Tsukuru-'+nonce+'.log')
  let steps
  try{steps=await editorTask(p.version,root,'test',{nonce,log,title,marker,record})}
  finally{if(fs.existsSync(receipt)&&log)fs.copyFileSync(receipt,path.join(log,'rgss-'+nonce+'.log'))}
  const trace=fs.readFileSync(receipt,'utf8').trim().split(/\r?\n/)
  const editor=steps.find(s=>s.step==='editor'),child=steps.find(s=>s.step==='child')
  const pid=parseInt(child.detail),parent=parseInt(editor.detail)
  const map=trace.find(s=>s.startsWith('MAP '))?.slice(4).split(',').map(Number)
  const walked=trace.filter(s=>s.startsWith('WALK ')).map(s=>s.slice(5).split(',').map(Number))
  const trigger=trace.find(s=>s.startsWith('TRIGGER '))?.slice(8).split(',').map(Number)
  const dialogue=trace.find(s=>s.startsWith('DIALOGUE '))?.slice(9)
  if(!trace.includes('READY '+nonce+' '+pid)||!trace.some(s=>s.startsWith('BOOT '+pid+',')&&s.endsWith(',true,'+nonce))||
     !trace.includes('TITLE new_game')||!map||!steps.some(s=>s.step==='F12')||!child.detail.includes('parent='+parent+' '))throw Error('Incomplete RGSS playtest receipt')
  const text=dialogue?Buffer.from(dialogue,'hex').toString('utf8'):''
  if(eventId&&(!text||!trace.some(s=>s.startsWith('TRIGGER '+eventId+','))))throw Error('Missing event evidence')
  return {editor:{title:steps.find(s=>s.step==='loaded').detail,pid:parent},pid,nonce,mapId:map[0],x:map[1],y:map[2],frame:map[3],walked,trigger,eventId,text,verified:true,summary:p.version+' F12 · Map '+map[0]+' ('+map[1]+', '+map[2]+') · PID '+pid}
 }finally{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3})}
}
export const start=p=>playtest(p)
