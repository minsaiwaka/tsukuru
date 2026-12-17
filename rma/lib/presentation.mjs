import {randomUUID} from 'node:crypto'
import {cmd,validateCommandList} from '../vendor/reuse.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {obj,pos,uint} from './journey.mjs'
const word={type:'string',minLength:1,maxLength:128}
const events=['event','map','control','audio','audio_stop','show','motion','motion_end','erase','animation','movie','movie_end','black','lit','face','dialogue']
const expected=obj({type:{type:'string',enum:events},mapId:pos,eventId:uint,page:pos,name:word,id:pos,
 channel:{type:'string',enum:['bgm','bgs','me']},portrait:word,face:word,absent:word,once:{type:'boolean'},minFrames:uint},['type'])
export const sceneTool={name:'review_scene',description:'检查地图或事件页的开场、过场、图片槽、头像、音轨、淡出恢复、消息立绘和资源。portrait 是预期对白期间显示的图片文件名（无后缀）。静态检查。',parameters:obj({mapId:pos,eventId:pos,page:pos,portrait:word,face:word},['mapId'])}
export const cuesTool={name:'live_cues',description:'读取本版实机最近 120 条演出观测。minFrames 是距上一观测的最短间隔，首项从引擎帧 0 计算。按顺序断言 event/black/lit/show/motion/motion_end/dialogue/erase/animation/audio/audio_stop/movie/movie_end/control。dialogue 可断言 portrait 或 face，control 可指定 absent。audio 核验播放缓冲与音量。',parameters:obj({after:uint,expect:{type:'array',items:expected,minItems:1,maxItems:30}},[])}
const audio={241:'bgm',245:'bgs',249:'me',250:'se'}
export function reviewScene(p,{mapId,eventId,page,portrait,face}){
 const m=p.get(mapId),issues=[],timeline=[],files=new Map()
 let errors=0,dialogs=0,examined=0,unknown=0
 function report(level,site,problem){
  if(level==='error')errors++
  if(level==='manual')unknown++
  if(issues.length<48)issues.push({level,site,problem})
 }
 function asset(folder,name,at){
  if(!name)return
  if(!p.root){report('manual',at,'需要在真实工程核对 '+name);return}
  const key=folder+'/'+name
  if(!files.has(key)){
   const suffix=folder.startsWith('img/')?['.png']:folder==='movies'?['.webm','.mp4']:['.ogg']
   const dir=path.join(p.root,folder)
   const list=fs.existsSync(dir)?fs.readdirSync(dir):[]
   const found=suffix.map(ext=>key+ext).find((full,i)=>p.extra.has(full)||list.includes(name+suffix[i]))
   files.set(key,found||false)
  }
  if(!files.get(key))report(p.system.hasEncryptedImages||p.system.hasEncryptedAudio?'manual':'error',at,'没有找到 '+key)
 }
 for(const kind of ['bgm','bgs'])if(m['autoplay'+kind[0].toUpperCase()+kind.slice(1)])asset('audio/'+kind,m[kind]?.name,'Map '+mapId)
 if(mapId===p.system.startMapId)asset('audio/bgm',p.system.titleBgm?.name,'Title')
 for(const e of m.events){
  if(!e||eventId&&e.id!==eventId)continue
  for(const [j,pg] of e.pages.entries()){
   if(page&&j+1!==page)continue
   const prefix='E'+e.id+' P'+(j+1),pics=new Map()
   let dark=false,hidden=false,branches=false,exit=false
   examined++
   for(const [k,c] of pg.list.entries()){
    const code=c.code,x=c.parameters,at=prefix+' L'+(k+1)
    if([111,102,301,117,355,356,357,119].includes(code))branches=true
    if([123,121,122,201,214].includes(code))exit=true
    if([101,201,205,211,212,221,222,223,224,225,230,231,232,235,241,242,245,246,249,250,261].includes(code)&&timeline.length<72)timeline.push({at,code,depth:c.indent,slot:[231,232,235].includes(code)?x[0]:undefined})
    if(audio[code]){
     asset('audio/'+audio[code],x[0]?.name,at)
     if(x[0]?.name&&x[0]?.volume===0)report('warn',at,'音量为 0')
    }
    if(code===261)asset('movies',x[0],at)
    if(code===212){
     const anim=p.db.Animations?.[x[1]]
     if(!anim)report('error',at,'动画 #'+x[1]+' 不存在')
     else{
      for(const n of [anim.animation1Name,anim.animation2Name])asset('img/animations',n,at)
      for(const t of anim.timings||[])asset('audio/se',t.se?.name,at)
     }
    }
    if(code===205&&x[1]?.repeat&&x[1]?.wait)report('error',at,'重复移动路线等待结束，可能永远不返回')
    if(code===211)hidden=x[0]===0
    if(code===221||code===222)dark=code===221
    if(code===231||code===232){
     if(x[0]<1||x[0]>100)report('warn',at,'图片编号超出默认范围')
     const old=pics.get(x[0])
     if(code===231)asset('img/pictures',x[1],at)
     if(code===232&&!old)report('manual',at,'移动的图片在本页尚未显示 #'+x[0])
     if(code===231&&old&&old.name!==x[1])report('warn',at,'覆盖图片 #'+x[0]+' '+old.name)
     pics.set(x[0],{name:code===231?x[1]:old?.name,opacity:x[8],scale:[x[6],x[7]],pending:code===232&&!x[11]&&x[10]>0})
    }
    if(code===235)pics.delete(x[0])
    if(code===101){
     dialogs++
     if(dark)report('warn',at,'黑屏中显示对话，请核实演出意图')
     if(x[0]){
      asset('img/faces',x[0],at)
      if(x[1]<0||x[1]>7)report('error',at,'头像索引超出 0–7')
     }
     if(face&&face!==x[0])report('error',at,'头像不符 '+face)
     if(portrait){
      const hit=[...pics.values()].find(t=>t.name===portrait)
      if(!hit||!hit.opacity||hit.scale.includes(0))report(branches?'manual':'error',at,'未确认可见立绘 '+portrait)
      else if(hit.pending)report('warn',at,'图片移动没有等待，核对对白时机')
     }
    }
   }
   if(dark||hidden)report(branches?'manual':'warn',prefix,dark?'结束时仍为黑屏':'结束时玩家仍透明')
   if(pics.size)report(branches?'manual':'warn',prefix,'结束时图片仍占槽 '+[...pics.keys()].join(','))
   if(pg.trigger===3&&!exit)report('warn',prefix,'没有找到结束自动执行的状态变化')
   if(branches&&(portrait||face))report('manual',prefix,'逐分支用 live_cues 核验')
  }
 }
 if(!examined)throw Error('找不到要检查的事件页。')
 if((portrait||face)&&!dialogs)report('error','map','没有对白')
 return {summary:examined+' 页 · '+dialogs+' 处对白 · '+errors+' 个错误 · '+unknown+' 项需实测',errors,unknown,issues,timeline,resources:files.size,dialogs,limit:'逐页静态检查。运行时插件、跨页延续、动态加载和实际绘制需实测。'}
}
export function verifyCues(st,{after=0,expect=[]}={}){
 if(!st||st.stale||!Array.isArray(st.cues))throw Error('没有当前版本的 MV 演出记录。')
 const rows=st.cues.filter(c=>c.seq>after),truncated=(rows[0]?.seq??0)>after+1
 function matches(c,e){
  for(const k of ['type','mapId','eventId','page','name','id','channel','face'])if(e[k]!==undefined&&c[k]!==e[k])return false
  if(e.type==='control'&&(c.brightness!==255||c.transparent))return false
  if(e.type==='audio'&&(!c.playing||!(c.volume>0)))return false
  if(e.portrait&&(c.type!=='dialogue'||c.brightness<=0||!c.pictures?.some(pic=>pic.name===e.portrait&&pic.visible&&pic.exposed>0)))return false
  if(e.absent&&(!c.pictures||c.pictures.some(t=>t.name===e.absent)))return false
  return true
 }
 let cursor=0,prior
 const checks=[]
 for(const e of expect){
  const match=rows.find((c,i)=>i>=cursor&&matches(c,e)&&(!e.minFrames||c.frame-(prior?.frame??0)>=e.minFrames))
  const count=rows.filter(c=>matches(c,e)).length
  const passed=!!match&&(!e.once||count===1&&!truncated)
  checks.push({expected:e,passed,count,observed:match})
  if(!passed)break
  cursor=rows.indexOf(match)+1;prior=match
 }
 const met=checks.filter(c=>c.passed).length
 const complete=!!expect.length&&met===expect.length&&!st.error
 return {complete,met,total:expect.length,checks,truncated,last:rows.at(-1)?.seq??after,engine:st.engineVersion,error:st.error||undefined,
  summary:expect.length?'实机演出 '+met+'/'+expect.length:rows.length+' 条演出观测',recent:expect.length?undefined:rows.slice(-25),
  limit:'图片按屏内采样扣除消息窗。插件遮挡、角色内容和扬声器实际声音需另核。'}
}

export const stageTool={name:'stage_portrait',description:'在原事件页从指定 101 行起连续的对话框前后加入立绘入场、等待和清图，沿用换页和分支。给定工程 pictures 已有文件名，不含后缀。拒绝覆盖本页已占用的图片槽。',parameters:obj({
 mapId:pos,eventId:pos,page:pos,line:pos,name:word,slot:{...pos,maximum:100},x:uint,y:uint,frames:{...uint,maximum:180}
})}
export function stagePortrait(p,a){
 const m=p.get(a.mapId),e=structuredClone(m.events[a.eventId]),page=e?.pages[a.page-1]
 const list=page?.list,start=a.line-1
 if(!list||list[start]?.code!==101)throw Error('请指定消息头 101 的行号。')
 if(!a.name||/[\\/:*?"<>|]/.test(a.name)||a.name.includes('..'))throw Error('无效图片名。')
 const rel='img/pictures/'+a.name+'.png'
 if(!p.extra.has(rel)&&(!p.root||!fs.existsSync(path.join(p.root,rel))))throw Error('缺少立绘 '+rel)
 if(list.some(c=>[231,232,233,234,235].includes(c.code)&&c.parameters[0]===a.slot))throw Error('本页已经使用图片槽。')
 const indent=list[start].indent
 let end=start,boxes=0
 while(list[end]?.code===101&&list[end].indent===indent){
  boxes++;end++
  while(list[end]?.code===401)end++
 }
 if([102,103,104].includes(list[end]?.code))throw Error('下接输入的消息请在各分支统一处理立绘。')
 const cue=(code,...args)=>cmd(code,indent,...args)
 const intro=[cue(231,a.slot,a.name,0,0,a.x+(a.frames?28:0),a.y,100,100,a.frames?0:255,0)]
 if(a.frames){
  const move=cue(232,a.slot,0,0,0,a.x,a.y,100,100,255,0,a.frames,true)
  if(p.version==='MZ')move.parameters.push(0)
  intro.push(move)
 }
 list.splice(end,0,cue(235,a.slot))
 list.splice(start,0,...intro)
 if(validateCommandList(list).length)throw Error('立绘编排后指令未闭合。')
 const events=m.events.slice();events[e.id]=e
 p.maps.set(a.mapId,{...m,events});p.rev=randomUUID();p.focus=a.mapId
 const edit={file:'data/Map'+String(a.mapId).padStart(3,'0')+'.json',eventId:e.id,name:e.name,modified:true,x:e.x,y:e.y,summary:'P'+a.page+' · '+a.name+' · '+boxes+' 框 · 图片 #'+a.slot+' · ('+intro[0].parameters[4]+','+a.y+') → ('+a.x+','+a.y+') · '+a.frames+' 帧 · 对话后清除'}
 p.edits.push(edit)
 return edit
}
