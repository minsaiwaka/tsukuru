import fs from 'node:fs'
import path from 'node:path'
import {spawn,execFile} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {check,hash} from './project.mjs'

import {owner} from './accounts.mjs'
const portable=fileURLToPath(new URL('../runtime/ffmpeg.exe',import.meta.url))
const executable=()=>process.env.TSUKURU_FFMPEG||(fs.existsSync(portable)?portable:'ffmpeg.exe')
let ready
export async function preflight(kind){
 if(!['asr','image','tts'].includes(kind))return
 const bin=executable()
 if(ready?.bin!==bin){
  const encoders=await new Promise((resolve,reject)=>{
   execFile(bin,['-hide_banner','-encoders'],{windowsHide:true,timeout:5000},(err,out)=>{
    if(err)reject(Error('找不到 FFmpeg，请安装或设置 TSUKURU_FFMPEG。'))
    else resolve(new Set(out.split(/\r?\n/).map(line=>line.trim().split(/\s+/)[1])))
   })
  })
  ready={bin,encoders}
 }
 for(const codec of {asr:['pcm_s16le'],image:['png'],tts:['libvorbis','aac']}[kind]){
  check(ready.encoders.has(codec),'FFmpeg 缺少编码器 '+codec)
 }
}
const max=24*1024*1024
export function binary64(s,limit=max){
 check(typeof s==='string'&&s.length>0&&s.length<=Math.ceil(limit*4/3)+128,'无效或过大的文件。')
 const b64=s.replace(/^data:[^,]{1,80};base64,/,'')
 check(/^[A-Za-z0-9+/]+={0,2}$/.test(b64),'需要 Base64 文件数据。')
 const data=Buffer.from(b64,'base64')
 check(data.length>0&&data.length<=limit,'文件大小超限。')
 return data
}
export function imageType(data){
 if(data.toString('hex',0,8)==='89504e470d0a1a0a')return 'image/png'
 if(data.toString('hex',0,3)==='ffd8ff')return 'image/jpeg'
 if(data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP')return 'image/webp'
 throw Error('请选择 PNG、JPEG 或 WebP 图片。')
}
function audioType(data){
 const start=data.toString('ascii',0,4)
 if(start==='RIFF'&&data.toString('ascii',8,12)==='WAVE')return 'wav'
 if(start==='OggS')return 'ogg'
 if(start==='fLaC')return 'flac'
 if(data.toString('ascii',4,8)==='ftyp')return 'mov'
 if(data.toString('hex',0,4)==='1a45dfa3')return 'matroska'
 if(start.startsWith('ID3')||data[0]===255&&(data[1]&224)===224)return 'mp3'
 throw Error('语音格式无法识别。')
}
// Pipe only. Never give a remote URL, provider options or game path to the converter.
export function convert(data,type,signal){
 signal?.throwIfAborted()
 const png=type==='png'
 const input=png?({'image/png':'png_pipe','image/jpeg':'jpeg_pipe','image/webp':'webp_pipe'})[imageType(data)]:audioType(data)
 const opts=png?['-an','-frames:v','1','-pix_fmt','rgba','-c:v','png','-f','image2pipe']:
  ['-vn','-ac','1','-ar',type==='wav'?'16000':'44100',...({
    wav:['-acodec','pcm_s16le','-f','wav'],ogg:['-acodec','libvorbis','-q:a','4','-f','ogg'],
    m4a:['-acodec','aac','-b:a','96k','-movflags','frag_keyframe+empty_moov','-f','mp4']
  })[type]]
 return new Promise((resolve,reject)=>{
  const args=['-nostdin','-loglevel','error','-max_alloc','134217728','-protocol_whitelist','pipe','-threads','1','-f',input,'-i','pipe:0','-map_metadata','-1','-threads','1',...opts,'pipe:1']
  const cp=spawn(executable(),args,{windowsHide:true,stdio:['pipe','pipe','pipe'],timeout:45000,signal})
  const chunks=[]
  let size=0
  cp.on('error',e=>reject(e.name==='AbortError'?e:Error('找不到 FFmpeg，请安装或设置 TSUKURU_FFMPEG。')))
  cp.stderr.resume()
  cp.stdout.on('data',b=>{size+=b.length;if(size>max)cp.kill();else chunks.push(b)})
  cp.stdin.on('error',()=>{})
  cp.on('close',code=>{
   if(code||code===null||!size||size>max)return reject(Error('媒体转换失败，请检查文件格式、长度及 FFmpeg 编码器。'))
   const out=Buffer.concat(chunks)
   if(type==='wav'){
    const i=out.indexOf('data',12)
    if(i<0||i+8>=size)return reject(Error('语音为空。'))
    out.writeUInt32LE(size-8,4);out.writeUInt32LE(size-i-8,i+4)
   }
   resolve(out)
  })
  cp.stdin.end(data)
 })
}
function rel(kind,name){
 check(typeof name==='string'&&/^[\p{L}\p{M}\p{N}_-]{1,64}$/u.test(name)&&!/^(?:con|nul|prn|aux|com\d|lpt\d)$/i.test(name),'素材名请用文字、数字、下划线或横线，省略后缀。')
 check(kind==='image'||kind==='tts','未知的素材种类。')
 return (kind==='image'?['png']:['ogg','m4a']).map(ext=>(kind==='image'?'img/pictures/':'audio/se/')+name+'.'+ext)
}
export function checkName(p,kind,name){
 const files=rel(kind,name)
 for(const f of files)check(![...p.extra.keys()].some(x=>x.toLowerCase()===f.toLowerCase())&&(!p.root||!fs.existsSync(path.join(p.root,f))),'同名素材已存在，请换名称。')
 return files
}
export function storeBinary(buf){
 const id=hash(buf)
 const file=path.join(owner().work,'assets',id)
 if(!fs.existsSync(file))owner().write(file,buf,true)
 return id
}
// Journal entries contain only content hashes. Replaying a draft never calls a provider.
export function restoreAsset(p,{kind,name,ids}){
 const files=checkName(p,kind,name)
 check(files.length===ids.length,'草稿文件数量错误。')
 const buffers=ids.map(id=>{
  check(/^[a-f0-9]{64}$/.test(id),'无效的素材索引。')
  const data=owner().read(path.join(owner().work,'assets',id))
  check(data.length<=max&&hash(data)===id,'素材文件已变动。')
  return data
 })
 const png=kind==='image'
 const summary=png?buffers[0].readUInt32BE(16)+' × '+buffers[0].readUInt32BE(20)+' PNG':'OGG + M4A · SE'
 files.forEach((f,i)=>p.extra.set(f,buffers[i]))
 const item={name,file:files[0],files,summary}
 p.edits.push(item);p.rev=randomUUID()
 return item
}

