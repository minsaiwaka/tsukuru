import {check} from './project.mjs'
import {validateCommandList} from '../vendor/reuse.mjs'
import {randomUUID} from 'node:crypto'

const escaped=/(?<!\\)\\n(?!\[)/g
const literal=/(?<!\\)\\n(?!\[)/
const tokens=/\\(?:[VNPIC]\[\d+\]|G|[.!|^><{}$])/gi
const controls=t=>(t.match(tokens)||[]).sort().join()
export function splitLines(text){
 return text.replace(/\r\n?/g,'\n').replace(escaped,'\n').split('\n')
}
function units(t){
 return [...t.replace(tokens,v=>/^\\[VNP]/i.test(v)?'名字':/^\\I/i.test(v)?'图':'')].reduce((n,c)=>n+(/[\u0000-\u00ff]/.test(c)?.55:1),0)
}
export function speech(page){
 const out=[]
 for(let i=0;i<page.list.length;i++){
  const cmd=page.list[i]
  if(cmd.code!==101)continue
  const lines=[],start=i+1
  while(page.list[i+1]?.code===401)lines.push(page.list[++i].parameters[0])
  out.push({line:start,header:cmd,lines})
 }
 return out
}
export function pageText(p,a){
 const page=p.maps.get(a.mapId)?.events[a.eventId]?.pages[a.page-1]
 return page?speech(page).map(b=>b.lines.join('\n')).join('\n'):null
}
export function reviewStory(p,{mapId,eventId,page,checks=[],columns=26}){
 const found=[],errors=[],flags=[]
 let scanned=0,boxes=0
 const maps=mapId?[[mapId,p.get(mapId)]]:[...p.maps]
 check(!eventId||mapId,'查事件时需要指定地图。')
 for(const [id,m] of maps){
  if(eventId)check(m.events[eventId],'事件不存在。')
  for(const e of m.events){
   if(!e||eventId&&e.id!==eventId)continue
   for(const [j,r] of e.pages.entries()){
    if(page&&j+1!==page)continue
    scanned++
    for(const block of speech(r)){
     boxes++
     const loc={mapId:id,eventId:e.id,page:j+1,line:block.line}
     if(block.lines.length>4)errors.push({...loc,reason:'同一对话框超过四行'})
     if(!block.lines.join('').trim())flags.push({...loc,reason:'空对话框'})
     const available=columns-(block.header.parameters[0]?6:0)
     for(const [k,t] of block.lines.entries()){
      const pos={...loc,line:block.line+k+1}
      if(literal.test(t)||/[\r\n]/.test(t))errors.push({...pos,reason:'换行未拆成 401 指令'})
      if(units(t)>available)flags.push({...pos,reason:'可能超宽，核对字体和控制符'})
     }
     if(found.length<40)found.push({...loc,text:block.lines.join('\n')})
    }
   }
  }
 }
 check(scanned||!eventId,'页码无效。')
 for(const item of checks){
  const text=pageText(p,item)
  if(text===null||text.includes(item.phrase)!==item.present)errors.push({...item,reason:'剧情约定不符'})
 }
 return {summary:boxes+' 个对话框 · '+errors.length+' 个问题 · '+flags.length+' 个提醒',scanned,boxes,
  errors:errors.length,issues:errors.slice(0,48),warnings:flags.slice(0,32),samples:found,
  limit:'仅对照指定字词和版式。人物身份、因果和语气仍需结合剧情核对。'}
}
export function reviseDialogue(p,a){
 const m=p.get(a.mapId),e=structuredClone(m.events[a.eventId]),page=e?.pages[a.page-1]
 check(page,'目标页不存在。')
 const block=speech(page).find(b=>b.line===a.line)
 check(block&&block.lines.join('\n')===a.oldText,'原始对话框或起始行已变化。')
 check(a.text.trim()&&a.text!==a.oldText&&controls(a.text)===controls(a.oldText),'请提供有效的新对白并保留控制符。')
 const changes=[],lines=splitLines(a.text.trim())
 for(let j=0;j<lines.length;j+=4){
  changes.push(structuredClone(block.header))
  for(const line of lines.slice(j,j+4))changes.push({code:401,indent:block.header.indent,parameters:[line]})
 }
 page.list.splice(a.line-1,block.lines.length+1,...changes)
 check(!validateCommandList(page.list).length,'事件指令结构异常。')
 const next={...m,events:m.events.slice()}
 next.events[e.id]=e
 p.maps.set(a.mapId,next)
 p.focus=a.mapId;p.rev=randomUUID()
 const edit={file:'data/Map'+String(a.mapId).padStart(3,'0')+'.json',eventId:e.id,name:e.name,x:e.x,y:e.y,modified:true,
  summary:'P'+a.page+' L'+a.line+' · 对话框改为 '+lines.length+' 行'}
 p.edits.push(edit)
 return edit
}
