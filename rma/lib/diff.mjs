import {check,testPlugin} from './project.mjs'
export function archivePreview(p,index){
 const row=p.edits[index]
 check(Number.isInteger(index)&&row,'改动已失效。')
 const {file,eventId}=row
 if(row.world)return {title:file,changes:[{line:row.name,after:row.summary}]}
 if(Number.isInteger(row.cell))return {title:file+' · L'+row.layer,changes:[{line:'('+row.x+','+row.y+')',before:String(row.before),after:String(row.after)}]}
 if(p.extra.has(file)){
  const data=p.extra.get(file),png=Buffer.isBuffer(data)&&file.endsWith('.png')
  if(row.files&&file.endsWith('.ogg'))return {title:row.name,audio:data.toString('base64'),changes:row.files.map(f=>({line:f,after:p.extra.get(f).length+' bytes'}))}
  return {title:file,walk:png&&file.startsWith('img/characters/$'),image:png?data.toString('base64'):undefined,changes:[{line:'新增文件',after:png?row.summary:data}]}
 }
 if(Number.isInteger(row.encounter)){
  const item=p.get(row.mapId).encounterList[row.encounter]
  return {title:file,changes:[{line:'encounterList['+row.encounter+']',after:JSON.stringify(item)}]}
 }
 if(row.table){
  const before=p.originalDb[row.table][row.recordId]||{},after=p.db[row.table][row.recordId]
  const changes=[]
  function compare(a,b,k){
   if(JSON.stringify(a)===JSON.stringify(b))return
   if(Array.isArray(a)&&Array.isArray(b))b.forEach((v,i)=>compare(a[i],v,k+'['+i+']'))
   else changes.push({line:k,before:JSON.stringify(a),after:JSON.stringify(b)})
  }
  for(const k of Object.keys(after))compare(before[k],after[k],k)
  return {title:file+' · #'+row.recordId,changes}
 }
 if(file==='js/plugins/TsukuruHUD.js')return {title:file,changes:[{line:'新增文件',after:testPlugin}]}
 const m=file.match(/^data\/Map(\d+)\.(?:json|rxdata|rvdata2)$/i)
 check(m,'不支持该文件。')
 const id=+m[1],from=p.base.get(id)?.events?.[eventId],to=p.get(id).events[eventId]
 check(to,'事件不存在。')
 const changes=[]
 if(!from)changes.push({line:'新事件',after:[to.name,'('+to.x+', '+to.y+')',to.pages.length+' 页'].join(' · ')})
 for(const [j,page] of to.pages.entries()){
  const old=from?.pages[j]
  if(old)for(const k of ['trigger','priorityType','through'])if(old[k]!==page[k])changes.push({line:'P'+(j+1)+' '+k,before:String(old[k]),after:String(page[k])})
  if(!old)changes.push({line:'P'+(j+1),after:'触发 '+page.trigger+' · 角色 '+(page.image.characterName||'无')+(page.conditions.variableValid?' · V['+page.conditions.variableId+'] ≥ '+page.conditions.variableValue:'')+(page.conditions.selfSwitchValid?' · 独立开关 '+page.conditions.selfSwitchCh:'')})
  for(const [i,c] of page.list.entries()){
   const key='P'+(j+1)+' L'+(i+1),prev=old?.list[i]
   if(JSON.stringify(prev)===JSON.stringify(c))continue
   const describe=cmd=>cmd?cmd.code+'  '+JSON.stringify(cmd.parameters):undefined
   changes.push({line:key,before:describe(prev),after:describe(c)})
  }
 }
 return {title:file+' · 事件 '+eventId,changes}
}
