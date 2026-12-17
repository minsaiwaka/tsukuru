import {buildMap,snapshot} from './spatial.mjs'
export function layoutReview(p){
 const maps=[],images=[],bgs=new Set()
 let effects=0
 const state=snapshot(p)
 for(const [id,m] of p.maps){
  const g=buildMap(p,id,state),size=m.width*m.height
  let solid=0,detail=0
  for(let k=0;k<size;k++){
   if(g.mask(k%m.width,Math.floor(k/m.width))===15)solid++
   if(m.data[k+size]||m.data[k+2*size]||m.data[k+3*size])detail++
  }
  if(m.autoplayBgs&&m.bgs?.name)bgs.add(m.bgs.name)
  const events=[]
  for(const ev of m.events){
   if(!ev)continue
   events.push([ev.id,ev.name,ev.x,ev.y,ev.pages.length])
   for(const [i,page] of ev.pages.entries())for(const [j,c] of page.list.entries()){
    const t=c.parameters
    if(c.code===245&&t[0]?.name&&t[0].volume>0)bgs.add(t[0].name)
    if([205,212,213,221,222,223,224,225,232].includes(c.code))effects++
    if(c.code!==231)continue
    const bytes=p.extra.get('img/pictures/'+t[1]+'.png')
    const pixel=Buffer.isBuffer(bytes)&&bytes.length>=24?[Math.round(bytes.readUInt32BE(16)*t[6]/100),Math.round(bytes.readUInt32BE(20)*t[7]/100)]:null
    images.push({map:id,event:ev.id,page:i+1,line:j+1,name:t[1],position:t.slice(4,6),pixel})
   }
  }
  maps.push({id,name:p.label(id),width:m.width,height:m.height,tileset:m.tilesetId,solid,detail,events:events.slice(0,24)})
 }
 return {maps,images:images.slice(0,12),effects,bgs:[...bgs],party:p.system.partyMembers?.map(id=>p.db.Actors?.[id]?.name)}
}
export function trackPlay(s,p,a,r){
 if((!p.newWorld&&!s.productionReview)||!r.started)return
 const receipt={mode:a.mode,steps:a.steps.map(t=>[t.mapId,t.eventId,t.outcome]),actions:a.steps,expect:a.expect,skills:a.skills,complete:r.complete,revision:p.edits.length,summary:r.summary}
 const prior=s.sessions??=[]
 prior.push(receipt)
 if(prior.length>20)prior.shift()
}
export function productionReview(p,s,text){
 if(!p.newWorld&&!s.productionReview)return
 if(s.cachedLayout?.revision!==p.rev)s.cachedLayout={revision:p.rev,value:layoutReview(p)}
 const layout=s.cachedLayout.value
 const gaps=[]
 const play=/实测|试玩|验证|playtest|テスト|검증/i.test(text)
 const battle=/战斗|打怪|boss|battle|戦闘|전투/i.test(text)
 const audible=/环境声|背景音|环境音|BGS|ambience|環境音|환경음/i.test(text)
 const portrait=/立绘|portrait|立ち絵|초상화/i.test(text)
 const staging=/过场|动画|cutscene|演出|연출/i.test(text)
 const runs=(s.sessions||[]).filter(t=>t.revision===p.edits.length&&t.complete)
 for(const m of layout.maps){
  if(!m.solid&&!m.detail)gaps.push('#'+m.id+' 仅铺设了地面，无实体边界和上层物件')
 }
 if(audible&&!layout.bgs.length)gaps.push('未配置环境声')
 if(staging&&!layout.effects)gaps.push('缺少过场动作')
 if(portrait&&!layout.images.length)gaps.push('没有立绘指令')
 if(play){
  if(!runs.length)gaps.push('最新版本未实测')
  if(battle&&!runs.some(t=>t.steps.some(r=>r[2]==='win')))gaps.push('最新版本未实测战斗胜利')
  if(audible&&!runs.some(t=>t.expect?.some(r=>r.type==='audio'&&r.channel==='bgs')))gaps.push('最新版本未实测 BGS')
  if(portrait&&!runs.some(t=>t.expect?.some(r=>r.type==='dialogue'&&r.portrait)))gaps.push('最新版本未实测立绘')
 }
 const missing=Object.entries(s.playStatus||{}).filter(([,v])=>v).map(([k,result])=>({route:JSON.parse(k),result,required:s.playChecks[k].map(t=>JSON.parse(t))}))
 const notes=layout.images.filter(t=>t.pixel&&t.pixel[1]<100).map(t=>t.name+' 的画面高度仅 '+t.pixel[1]+' px，请核对原尺寸可读性。')
 return {layout,gaps,notes,missing,revision:p.edits.length,verified:runs.map(t=>t.summary),previous:s.sessions?.filter(t=>t.complete).at(-1)}
}
