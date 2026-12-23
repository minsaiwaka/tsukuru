'use strict'
const $=id=>document.getElementById(id)
const token=launchSecret(),draftCache=new Map()
const paths={plus:'M12 5v14M5 12h14',folder:'M3 6q0-2 2-2h5l2 3h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2zM3 10h18',box:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M8 5l9 5',book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',settings:'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11M8 4h4v4H8zm6 6h4v4h-4zM6 16h4v4H6z',panel:'M3 5h18v14H3zM15 5v14',menu:'M3 6h18M3 12h18M3 18h18',arrow:'M12 20V4M5 11l7-7 7 7'}
paths.route='M4 6a2 2 0 1 1 4 0 2 2 0 1 1-4 0M8 6h8a3 3 0 0 1 0 6H8a3 3 0 0 0 0 6h10m-3-3 3 3-3 3'
paths.shield='M12 2 3.5 5v6q0 6 8.5 11 8.5-5 8.5-11V5zM8 12l3 3 5-6'
paths.globe='M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2Q3.5 12 12 22Q20.5 12 12 2Z'
paths.search='M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0M16 16l5 5'
paths.thread='M5 18H3V4h18v14H11l-6 4z'
paths.lock='M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3'
paths.play='M6.5 4v16L20 12z'
paths.down='M6 9l6 6 6-6'
paths.chip='M6 4h12q2 0 2 2v12q0 2-2 2H6q-2 0-2-2V6q0-2 2-2M9 9h6v6H9zM9 2v2m6-2v2M9 20v2m6-2v2M2 9h2m-2 6h2M20 9h2m-2 6h2'
paths.bolt='M14 2 4 14h7l-1 8 10-12h-7z'
paths.copy='M9 9h11v12H9zM15 6V3H4v12h2'
paths.edit='M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4'
paths.terminal='M6 3h12l3 3v12l-3 3H6l-3-3V6zM7 9l3 3-3 3m6 0h4'
paths.chevron='M9 5l7 7-7 7'
paths.archive='M4 8h16v12H4zM3 4h18v4H3zM9 12h6'
paths.meter='M4 19V9m5 10V4m5 15v-8m5 8V6'
paths.saveLog='M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4'
paths.nodes='M12 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm-7 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm14 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM10.5 8l-4 7m7-7 4 7M8 18h8'
paths.media='M3 5h18v14H3zM3 16l5-5 5 5 3-3 5 5M15 9a1 1 0 1 1 2 0a1 1 0 1 1-2 0'
paths.live='M2 12h4l4-8 4 16 4-8h4'
paths.audit='M20 5l-11 12-5-5M3 20h18'
const icon=name=>'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[name]+'"/></svg>'
document.querySelectorAll('[data-i]').forEach(e=>e.innerHTML=icon(e.dataset.i))
const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
let advanced={},keepChat=false
let S,busy=false,provider='',key='',model='',endpoint='',plain=false,timer
const prompt=$('prompt'),modal=$('modal')
// When a side panel becomes a drawer, keep the conversation in view.
const drawerQuery=matchMedia('(max-width:735px)')
let restoreInspector=false
drawerQuery.addEventListener('change',e=>{
 if(e.matches){
  restoreInspector=!document.body.classList.contains('hideRight')
  document.body.classList.add('hideRight')
 }else{
  if(restoreInspector&&S&&!document.body.classList.contains('locked'))document.body.classList.remove('hideRight')
  restoreInspector=false
 }
})
matchMedia('(max-width:940px)').addEventListener('change',()=>document.body.classList.remove('showLeft'))
function toast(s){clearTimeout(timer);$('toast').textContent=s;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,4000)}
async function post(cmd,b={}){
 const r=await fetch('/'+cmd,{method:'POST',headers:{'X-Tsukuru':token,'X-Tsukuru-Session':accountSession,'Content-Type':'application/json'},body:JSON.stringify({sid:S?.sid,rev:S?.rev,focus:S?.view.id,...b})})
 if(r.status===401){exitAccount();throw Error('账户已锁定。')}
 if((cmd==='run'||cmd==='follow')&&r.ok)return r
 const data=await r.json()
 if(!r.ok)throw Error(data.error)
 return data
}
async function update(cmd,b,scroll=true){
 try{
  if(busy)throw Error(uiText('请等当前任务完成或点击停止。'))
  S=await post(cmd,b)
  render(scroll)
  return true
 }catch(e){toast(e.message);return false}
}
function popup(body){
 $('dialogBody').innerHTML=body;document.body.classList.remove('showLeft');if(!modal.open)modal.showModal()
}
modal.querySelector('.close').onclick=()=>modal.close()
const action=(id,fn)=>$(id).onclick=fn
function insert(s){prompt.value+=s;prompt.focus();fit();remember()}
function fit(){prompt.style.height='auto';prompt.style.height=Math.min(146,prompt.scrollHeight)+'px'}
function scrollEnd(){$('stream').scrollTop=$('stream').scrollHeight}
const entry=chatEntry
action('archive',book)
action('meter',meter)
let uploads=[],useWeb=false
let draftSession=''
function remember(){
 if(S?.sid)draftCache.set(S.sid,prompt.value)
}
$('language').onchange=async()=>{
 const value=$('language').value
 if(!await update('language',{language:value},false))applyLanguage(S.language)
}
function render(scroll=true){
 if(S.language!==uiLanguage)applyLanguage(S.language)
 $('myAvatar').src=S.account.avatar||'/Tsukuru.svg'
 $('myName').textContent=S.account.id
 const full=S.access?.mode==='full'
 $('access').classList.toggle('full',full)
 $('access').title=$('accessText').textContent=accessName(full)
 $('mediaBtn').title=$('mediaLabel').textContent=tr4('制作','Studio','制作','제작')
 $('mediaBtn').setAttribute('aria-label',$('mediaLabel').textContent)
 $('access').setAttribute('aria-label',$('access').title)
 if(draftSession!==S.sid){
  if(innerWidth>=960&&S.info.pending.length)document.body.classList.remove('hideRight')
  draftSession=S.sid
  clearUploads()
  prompt.value=draftCache.get(S.sid)||''
  fit()
 }
 chatView()
 if(live?.root!==S.root)live=null
 $('playbox').hidden=S.info.demo
 $('pending').textContent=S.info.pending.length
 $('pending').hidden=!S.info.pending.length
 $('startplay').hidden=!S.engine.actions.includes('play')
 $('apply').hidden=S.info.demo
 $('connect').hidden=!S.engine.actions.length
 if(!live){$('actual').textContent='';$('traces').hidden=true}
 $('watch').textContent=uiText('● 已同步')
 $('crumb').textContent=S.info.title
 $('topic').textContent=S.history.findLast(m=>m.role==='user')?.content||uiText('新任务')
 $('inspector').title=S.root||uiText('演示工程')
 $('edition').textContent=S.info.version+(S.info.demo?' · DEMO':'')
 $('count').textContent=S.catalog.filter(x=>x.on).length
 $('crumb').title=S.root||uiText('演示工程')
 $('eventCount').textContent=S.view.events.length
 $('drafts').hidden=!S.info.pending.length
 $('recentTitle').hidden=!S.threads.length
 $('recent').classList.toggle('empty',!S.threads.length)
 document.body.classList.toggle('home',!S.history.length)
 $('maps').innerHTML=S.info.maps.map(m=>'<option value="'+m.id+'" '+(S.view.id===m.id?'selected':'')+'>#'+String(m.id).padStart(3,'0')+'　'+esc(m.name)+'</option>').join('')
 $('messages').innerHTML=(S.notice?'<p class="muted">'+esc(S.notice)+'</p>':'')+(S.history.length?S.history.map(entry).join(''):welcome())
 $('total').textContent=S.info.pending.length;$('changes').hidden=!S.info.pending.length
 $('diff').innerHTML=S.info.pending.map((i,n)=>uiText('<button class="edit" title="查看差异" data-diff="')+n+'"><small>'+(i.modified?'~ ':'+ ')+esc(i.file)+'</small><b>'+esc(i.name)+(i.eventId?' · #'+i.eventId+' ('+i.x+', '+i.y+')':'')+'</b><div>'+esc(i.summary)+'</div></button>').join('')
 $('eventList').innerHTML=S.view.events.map(e=>'<button data-ev="'+Number(e.id)+'"><code>'+(e.added?'+':'#')+String(e.id).padStart(2,'0')+'</code>'+esc(e.name)+'<span>'+Number(e.x)+', '+Number(e.y)+'</span></button>').join('')
 workspace()
 $('checkLabel').textContent=tr4('工程检查','Project checks','プロジェクト点検','프로젝트 검사')
 productionNav()
 showRecovery()
 paint()
 if(S.active&&!busy)queueMicrotask(()=>send(S.active.text,{follow:S.active}))
 if(scroll&&!S.history.length)$('stream').scrollTop=0;else if(scroll)scrollEnd()
}
function paint(){
 $('cellMode').textContent=tr4('查格','Inspect','マス詳細','셀 검사')
 const {grid,events,id,route}=S.view,w=grid[0].length,h=grid.length,c=$('grid')
 const k=Math.max(1,Math.min(22,Math.floor(2000/Math.max(w,h))))
 c.width=w*k;c.height=h*k
 const x=c.getContext('2d')
 $('size').textContent=w+' × '+h;$('mapid').textContent=String(id).padStart(3,'0')+''
 $('scope').textContent=live?.mapId===id?'LIVE':route.length?'PATH '+(route.length-1)+'':'STATIC'
 $('cursor').textContent='X --　Y --'
 function dot(i,j,s,col){x.fillStyle=col;x.fillRect((i+.5-s/2)*k,(j+.5-s/2)*k,s*k,s*k)}
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  let val=grid[j][i]
  if(val==='X')dot(i,j,.96,'#59382d')
  else if(val==='#'){dot(i,j,.94,'#424755');dot(i,j,.45,'#343945')}
  else if(val==='.')dot(i,j,.12,'#54596a')
  else if(val==='+')dot(i,j,.53,'#778087')
  else {dot(i,j,.9,'#31333a');x.fillStyle='#9eb1a2';x.font=k*.68+'px monospace';x.fillText('?',(i+.3)*k,(j+.72)*k)}
 }
 for(const [i,j] of route)dot(i,j,.45,'#a2e989')
 for(const e of events){
  x.save();x.translate((e.x+.5)*k,(e.y+.5)*k)
  x.fillStyle=!e.page?'#727785':e.added?'#c2ff97':'#ffb366'
  if(e.added){x.fillRect(-.08*k,-.42*k,.16*k,.84*k);x.fillRect(-.42*k,-.08*k,.84*k,.16*k)}
  else{x.rotate(Math.PI/4);x.fillRect(-k*.27,-k*.27,.54*k,.54*k)}
  x.restore()
 }
 const [mid,sx,sy]=S.info.start
 if(id===mid)dot(sx,sy,.58,'#cce4ff')
 if(live?.mapId===id){dot(live.x,live.y,.97,'#f4fc9d');dot(live.x,live.y,.48,'#102922')}
}
function point(ev){
 const c=$('grid'),r=c.getBoundingClientRect(),w=S.view.grid[0].length,h=S.view.grid.length,k=Math.min(r.width/w,r.height/h)
 const x=Math.floor((ev.clientX-r.left-(r.width-w*k)/2)/k),y=Math.floor((ev.clientY-r.top-(r.height-h*k)/2)/k)
 return x<0||x>=w||y<0||y>=h?null:[x,y]
}
$('grid').onmousemove=e=>{const p=point(e);if(p)$('cursor').textContent='X '+p[0]+'　Y '+p[1]}
action('cellMode',e=>{
 const button=e.currentTarget
 button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed')!=='true'))
})
action('grid',async e=>{
 const p=point(e)
 if(!p)return
 const mapId=S.view.id,coord=uiText('地图')+mapId+' ('+p.join(',')+') '
 if($('cellMode').getAttribute('aria-pressed')!=='true'){insert(coord);return}
 try{
  const r=await post('cell',{mapId,x:p[0],y:p[1]})
  const table=(names,rows)=>'<table class="cellTable"><thead><tr>'+names.split('|').map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(line=>'<tr>'+line.map(x=>'<td>'+esc(String(x??'—'))+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
  const direction={2:'↓',4:'←',6:'→',8:'↑'},yes=b=>b==null?'—':b?'✓':'×'
  const dirs=table(tr4('方向|出|入|移动|确认','Dir|Out|In|Move|OK','方向|出|入|移動|決定','방향|출|입|이동|확인'),r.directions.map(d=>[direction[d.d],yes(d.exit),yes(d.enter),yes(d.pass)+' '+d.started.map(n=>'E'+n).join(' '),d.buttons.map(n=>'E'+n).join(' ')||'—']))
  const layers=table(tr4('层|图块|标志','Layer|Tile|Flags','層|タイル|フラグ','레이어|타일|플래그'),r.stack.map(t=>[t.eventId?'E'+t.eventId:'L'+t.layer,t.tileId,t.flag==null?'?':(t.flag&16?'☆ ':'')+'0x'+t.flag.toString(16)]))
  const events=r.events.length?table(tr4('事件|页|触发|高度','Event|Page|Trigger|Z','イベント|ページ|起動|高さ','이벤트|페이지|실행|높이'),r.events.map(t=>['E'+t.eventId+' '+t.name,t.page||'—',t.trigger,t.z])):''
  popup('<h2>'+esc(coord)+'</h2><p>'+tr4('初始状态','Initial state','初期状態','초기 상태')+(S.info.version==='XP'?'':' · L4 '+r.shadow+' · L5 '+r.region)+'</p>'+dirs+events+layers+'<div class="buttons"><button id="insertCell">'+tr4('插入坐标','Insert coordinates','座標を挿入','좌표 삽입')+'</button></div>')
  action('insertCell',()=>{modal.close();insert(coord)})
 }catch(error){toast(error.message)}
})
function openProject(){
 popup(uiText('<h2>打开工程</h2><input id="rootIn" placeholder="D:\\Games\\MyProject" value="')+esc(S.root)+uiText('"><div class="buttons"><button id="demo">演示工程</button><button id="pick">浏览…</button><button class="primary" id="load">载入</button></div><p id="openError" class="fail"></p>'))
  $('dialogBody').insertAdjacentHTML('beforeend','<div class="formats"><b>RPG Maker XP · VX Ace · MV · MZ</b><details><summary>'+tr4('兼容范围','Compatibility','対応範囲','호환 범위')+'</summary><p>'+tr4('适配计划','Planned','対応予定','지원 예정')+'　RPG Maker VX / 2003 / 2000</p><p>'+tr4('不适用','Unsupported','対象外','지원 대상 아님')+'　ACTION GAME MAKER · RPG MAKER U2U · Pixel Game Maker MV / アクションゲームツクールMV</p></details></div>')
 async function go(root){
  if(!root&&root!=='')return
  try{S=await post('open',{root});modal.close();render();prompt.value=''}catch(e){$('openError').textContent=e.message}
 }
 for(const f of S.native.favorites){
  const b=document.createElement('button');b.className='link';b.textContent='↳ '+f.split(/[\\/]/).slice(-2).join(' / ');b.onclick=()=>go(f)
  $('dialogBody').append(b)
 }
 if(S.native.legacy?.length){
  for(const version of S.native.legacy){
   const button=document.createElement('button')
   button.textContent=tr4('新建 ','New ','新規 ','새 ')+(version==='VXAce'?'VX Ace':'XP')
   button.onclick=async()=>{
    const root=$('rootIn').value.trim().replace(/^"|"$/g,'')
    if(!root||root===S.root){$('rootIn').focus();$('rootIn').select();$('openError').textContent=tr4('输入新文件夹的完整路径','Enter a new folder path','新規フォルダのフルパスを入力','새 폴더 경로를 입력하세요');return}
    button.disabled=true
    try{S=await post('newRGSS',{root,version});modal.close();render();prompt.value=''}
    catch(e){if($('openError'))$('openError').textContent=e.message}finally{button.disabled=false}
   }
   $('demo').after(button)
  }
 }
 if(S.native.editor){
  $('demo').insertAdjacentHTML('afterend','<button id="newMV">'+tr4('新建 MV','New MV','MV 新規','새 MV')+'</button>')
  action('newMV',async()=>{
   const root=$('rootIn').value.trim().replace(/^"|"$/g,'')
   if(!root||root===S.root){$('rootIn').focus();$('rootIn').select();$('openError').textContent=tr4('输入新文件夹的完整路径','Enter a new folder path','新規フォルダのフルパスを入力','새 폴더 경로를 입력하세요');return}
   $('newMV').disabled=true
   try{S=await post('newMV',{root});modal.close();render();prompt.value=''}
   catch(e){$('openError').textContent=e.message}finally{if($('newMV'))$('newMV').disabled=false}
  })
 }
 action('demo',()=>go(''))
 action('load',()=>{const value=$('rootIn').value.trim().replace(/^"|"$/g,'').replace(/[\\/][^\\/]+\.(?:rpgproject|rmmzproject|rxproj|rvproj2)$/i,'');if(value)go(value);else $('openError').textContent=uiText('请先选取一个工程。')})
 action('pick',async()=>{try{const v=await post('pick');if(v.root)go(v.root)}catch(e){$('openError').textContent=e.message}})
}
function settings(){modelSettings('chat')}
function extensions(){
 popup(uiText('<h2>技能与插件</h2>')+['skills','extensions'].map(k=>'<h3>'+(k==='skills'?uiText('SKILLS / 工作流'):uiText('PLUGINS / 工具'))+'</h3>'+S.catalog.filter(i=>i.kind===k).map(i=>'<div class="item"><div><b>'+esc(i.title)+'</b> <button class="tiny" data-use="'+esc(i.name)+'" '+(i.on?'':'disabled')+uiText('>插入 ↗</button><p>')+esc(i.description)+'</p>'+(i.body?uiText('<details><summary>展开步骤</summary><p>')+esc(i.body)+'</p></details>':'<code>'+esc(i.name)+'</code>')+'</div><input type="checkbox" aria-label="'+esc(i.title)+'" data-toggle="'+esc(i.key)+'" '+(i.on?'checked':'')+'></div>').join('')).join('')+'<p class="fail">'+esc(S.errors.join(' · '))+uiText('</p><div class="buttons"><button id="sync">重载扩展</button></div>'))
 action('sync',async()=>{if(await update('reload'))extensions()})
 $('dialogBody').onchange=async e=>{
  const k=e.target.dataset.toggle;if(!k)return
  const i=S.catalog.find(i=>i.key===k)
  if(!i.bundled&&e.target.checked&&!confirm(uiText('该插件会执行本地 JavaScript，拥有当前账户的文件和网络访问权。仅启用你信任的代码。'))){e.target.checked=false;return}
  await update('toggle',{key:k,on:e.target.checked,trust:true},false);extensions()
 }
}
function library(){
 popup(uiText('<h2>引擎资料库</h2><input id="word" value="Game_Map.prototype.checkPassage"><div class="buttons"><button id="lookup" class="primary">查资料</button></div>')+['事件页','传送','独立开关','存档','PluginManager','mz-schema'].map(x=>'<button class="link" data-lookup="'+x+'">↳　'+uiText(x)+'</button>').join(''))
 const topics=['project','maps','test','actors','inventory','skills','battle','events','automation','assets','plugin','opening','ending','release','composition','layers','spritesheet','portrait','staging','triggers','sound','onboarding']
 const labels=tr4('工程规划|地图通路|试玩回归|人物职业|道具装备|技能习得|战斗遇敌|剧情事件|自动执行|素材界面|插件兼容|开场|结局|发布检查|场景构图|图层通行|行走动作|对话立绘|过场|触发分支|环境声|新手引导','Project|Maps|Testing|Actors|Items|Skills|Battle|Events|Autorun|Assets|Plugins|Opening|Ending|Release|Composition|Layers|Walk cycles|Portraits|Cutscenes|Triggers|Ambience|Onboarding','計画|マップ|テスト|アクター|アイテム|スキル|戦闘|イベント|自動実行|素材|プラグイン|導入|結末|配布|構図|レイヤー|歩行|立ち絵|演出|トリガー|環境音|導入指導','기획|지도|테스트|캐릭터|아이템|스킬|전투|이벤트|자동 실행|소재|플러그인|오프닝|엔딩|배포|구도|레이어|걷기|초상화|연출|트리거|환경음|튜토리얼').split('|')
 const panel=document.createElement('div')
 panel.className='guideTopics'
 panel.innerHTML=topics.map((k,i)=>'<button data-guide="'+k+'">'+esc(labels[i])+'</button>').join('')
 panel.onclick=async e=>{
  const topic=e.target.dataset.guide
  if(!topic)return
  try{
   const data=await post('local',{action:'guide',topic})
   const sources=data.sources.map(([label,url])=>'<p><a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a></p>').join('')
   popup('<div class="lesson"><small>RPG Maker '+esc(S.info.version)+'</small><h2>'+esc(labels[topics.indexOf(topic)])+'</h2><ol>'+data.steps.concat(data.examples||[]).map(s=>'<li>'+esc(s)+'</li>').join('')+'</ol>'+sources+
   '<div class="buttons"><button id="guideBack">'+tr4('目录','Index','目次','목차')+'</button><button id="guideAsk" class="primary">'+tr4('结合工程分析','Ask about this project','この作品で確認','프로젝트 분석')+'</button></div></div>')
   action('guideBack',library)
   action('guideAsk',()=>{
    modal.close()
    insert(tr4('用 rm_guide 查询 ','Use rm_guide for ','rm_guide で確認 ','rm_guide 확인 ')+topic+tr4('，结合当前工程给出制作步骤和验收方法，仅查看。',' and explain practical steps and checks for this project. Read only.','。現在のプロジェクトの手順と確認点を説明。読み取りのみ。',' 현재 프로젝트의 작업 순서와 확인 방법을 설명해 주세요. 읽기 전용.'))
   })
  }catch(err){toast(err.message)}
 }
 $('dialogBody').append(panel)
 action('lookup',()=>{const word=$('word').value.trim();if(word){modal.close();send(uiText('查知识 ')+word)}})
}
action('memory',()=>{
 const n=S.notes
 popup(uiText('<h2>工程约定</h2><p>')+esc(S.info.title)+uiText(' · 仅此工程，跨会话生效，调用模型时随上下文发送。</p><textarea id="note" maxlength="6000" rows="10" placeholder="角色称谓、保留的开关编号、UI 规范…"></textarea><div class="buttons"><button id="saveNote" class="primary">保存</button></div>'))
 $('note').value=n.text
 action('saveNote',async()=>{if(await update('memory',{text:$('note').value,revision:n.revision},false)){modal.close();toast(uiText('工程约定已保存。'))}})
})
function showRecovery(){
 const n=S.recovery,box=$('recover')
 box.hidden=!n
 if(!n)return
 box.innerHTML=uiText('<b>上次任务中断</b> · ')+esc(n.model)+'<p>'+esc(n.cause||'')+' '+esc(n.text.slice(0,130))+'</p><small>'+n.steps+uiText(' 次工具调用 · ')+n.edits+uiText(' 项未提交草稿 · ')+usageText(n.usage)+' tokens</small>'+planView(n.plan)+(n.reason?'<p class="fail">'+esc(n.reason)+'</p>':'')+uiText('<div class="buttons"><button id="forget">结束任务</button><button id="resume" class="primary" ')+(n.reason?'disabled':'')+uiText('>继续执行</button></div>')
 action('forget',()=>update('abandon',{id:n.id}))
 action('resume',()=>{
  if(provider!==n.provider||model!==n.model||!!n.plain!==plain){
   settings();$('mode').value=n.provider==='responses'?'openai':n.provider;$('mode').onchange(n.provider);$('modelId').value=n.model;$('plain').checked=!!n.plain
   $('modelHint').textContent=uiText('请先接回原模型，再点继续执行。');return
  }
  send(n.text,{resume:n.id})
 })
}
let amending=false
async function steerTask(){
 const text=prompt.value.trim(),task=activeTask
 if(!text){prompt.focus();return}
 if(!busy||amending)return
 if(uploads.length){toast(tr4('补充指令仅支持文字','Text only','テキストのみ','텍스트만 가능'));return}
 amending=true
 try{
  await post('steer',{task,text})
  if(task===activeTask&&text===prompt.value.trim()){prompt.value='';fit();remember()}
  toast(tr4('已收到补充指令','Instruction received','指示を追加しました','지시가 추가되었습니다'))
 }catch(e){toast(e.message)}
 finally{amending=false}
}
async function send(text,{follow,resume,media,reference,requestLimit,continueStage=false}={}){
 if(busy||!text.trim()||!S)return
 if(archiving)render()
 if(S.recovery&&!resume&&!follow){toast(uiText('请先继续或结束上一次任务。'));return}
 if(!provider&&!follow&&!media){prompt.value=text;fit();remember();settings();return}
 $('recover').hidden=true
 activeTask=follow?.task||crypto.randomUUID()
 const files=media||resume||follow?[]:uploads
 const online=useWeb&&!plain&&!media&&!resume&&!follow
 const was=prompt.value;busy=true
 $('topic').textContent=text
 $('prompt').removeAttribute('aria-invalid')
 document.querySelector('main').append($('bottom'))
 document.body.classList.remove('home')
 $('messages').querySelector('.starts')?.remove()
 $('dock')?.remove()
 document.querySelector('.nextStep')?.remove()
 if(!follow&&!resume&&!media){prompt.value='';fit();remember();clearUploads()}
 $('messages').querySelector('.welcome')?.remove()
 $('messages').insertAdjacentHTML('beforeend',entry({role:'user',content:text})+'<div class="agentName"><img src="/Tsukuru.svg" width="19" height="19" alt="">Tsukuru</div><div id="live"></div>')
 scrollEnd();$('send').innerHTML='■';$('send').setAttribute('aria-label',uiText('停止'))
 const progress=progressView()
 if(!media){
  const button=document.createElement('button')
  button.id='pauseTask'
  button.textContent=tr4('暂停','Pause','一時停止','일시 중지')
  button.onclick=async()=>{
   try{await post('pause',{task:activeTask});button.textContent=tr4('正在保存','Saving','保存中','저장 중');button.disabled=true}
   catch(e){toast(e.message)}
  }
  const steer=document.createElement('button')
  steer.id='steerTask'
  steer.textContent=tr4('补充指令','Steer','追加指示','추가 지시')
  steer.onclick=steerTask
  $('currentPlan').before(button,steer)
 }
 const mainCall=media||{provider,model,endpoint}
 const services=media||plain?{}:activeSlots()
 try{
  const r=follow?await post('follow',{task:activeTask}):await post('run',media?{...media,text,task:activeTask,grant:S.access?.id}:{text,requestLimit,continueStage,planRevision:S.production?.revision,grant:S.access?.id,provider,model,key,endpoint,plain,advanced,task:activeTask,resume,services,online,files,reference})
  const reader=r.body.pipeThrough(new TextDecoderStream()).getReader()
  let buf='',doneOK=false,completed=false
  for(;;){
   const {value,done}=await reader.read()
   if(done)break
   buf+=value;let i
   while((i=buf.indexOf('\n'))>=0){
    const v=JSON.parse(buf.slice(0,i));buf=buf.slice(i+1)
    if(v.state){
     if(v.type==='done'&&!follow){
      recordSuccess(mainCall)
      const trace=v.state.history.at(-1)?.trace||[]
      for(const t of trace)if(!t.error){
       const kind={generate_picture:'image',voice_line:'tts',semantic_notes:'embedding',inspect_picture:'vision'}[t.tool]
       if(services[kind])recordSuccess(services[kind])
      }
     }
     if(v.state.info.pending.length>S.info.pending.length&&innerWidth>=960)document.body.classList.remove('hideRight')
     S=v.state;doneOK=true;completed=v.type==='done';render()
     if(v.type==='fail'&&!media&&!prompt.value){prompt.value=was||text;uploads=files;useWeb=online;drawUploads();fit()}
    }else if(v.type==='fail')throw Error(v.error)
    else progress.event(v)
   }
  }
  if(!doneOK)throw Error(uiText('连接中断，请重新载入对话。'))
  return completed
 }catch(e){$('messages').insertAdjacentHTML('beforeend','<div class="msg fail">'+esc(e.message)+'</div>');scrollEnd();if(!media&&!prompt.value){prompt.value=was||text;uploads=files;useWeb=online;drawUploads()};uploads=files;useWeb=online;drawUploads();fit()}
 finally{busy=false;remember();showRecovery();progress.stop();$('send').innerHTML=icon('arrow');$('send').setAttribute('aria-label',uiText('发送'))}
}
document.addEventListener('click',async ev=>{
 if(!ev.target.closest('#left,#menu'))document.body.classList.remove('showLeft')
 if(innerWidth<736&&!ev.target.closest('#right,#panel,#startplay'))document.body.classList.add('hideRight')
 const b=ev.target.closest('button');if(!b)return
 const d=b.dataset
 if(d.diff!==undefined){
  try{
   const diff=await post('diff',{index:Number(d.diff)})
   popup('<h2>'+esc(diff.title)+'</h2>'+(diff.image?uiText('<img class="pixelPreview" alt="像素预览" src="data:image/png;base64,')+diff.image+'">':'')+(diff.audio?'<audio controls preload="metadata" src="data:audio/ogg;base64,'+diff.audio+'"></audio>':'')+diff.changes.map(r=>'<div class="delta"><small>'+esc(r.line)+'</small>'+(r.before?'<pre class="removed">− '+esc(r.before)+'</pre>':'')+'<pre class="added">+ '+esc(r.after)+'</pre></div>').join(''))
   if(diff.walk){
    const strip=document.createElement('div')
    strip.className='walkPreview'
    const img=document.querySelector('.pixelPreview')
    const draw=()=>{
     const w=img.naturalWidth/3,h=img.naturalHeight/4,scale=Math.min(2,82/w,110/h)
     for(let i=0;i<4;i++){
      const cell=document.createElement('div')
      cell.style.cssText='width:'+w*scale+'px;aspect-ratio:'+w+' / '+h+';background-image:url("'+img.src+'");background-size:300% 400%;background-position-y:'+(i*100/3)+'%'
      strip.append(cell)
     }
     img.before(strip)
    }
    if(img.complete)draw();else img.onload=draw
   }
  }catch(e){toast(e.message)}
 }
 if(d.folder)releaseCopy(d.folder)
 if(d.open)openProject()
 if(d.book)book()
 if(d.review)showReview(S.history.find(m=>m.taskId===d.review))
 if(d.log){
  const i=S.history.findIndex(m=>m.taskId===d.log)
  if(i<0)return
  const m=S.history[i]
  const report={version:1,project:S.info.title,engine:S.info.version,taskId:m.taskId,request:S.history[i-1]?.content,
   state:m.state,delivery:m.delivery,started:m.started,finished:m.finished,activeMs:m.ms,resumes:m.resumes,provider:m.provider,
   usage:m.usage,stage:m.stage,proof:m.proof,readings:m.readings,plan:m.plan,skills:m.skills,artifacts:m.artifacts,sources:m.sources,attachments:m.attachments,rounds:m.rounds,evidence:m.evidence,goals:m.goals,timeline:[...(m.timeline||[]),...(m.trace||[])].sort((a,b)=>a.at-b.at),reply:m.content}
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}))
  const a=document.createElement('a');a.href=url;a.download='Tsukuru-'+d.log+'.json';a.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
 }
 if(d.pin)openVault(S.history.find(m=>m.taskId===d.pin)?.content||'')
 if(d.task)resumeTask(d.task)
 if(d.quick)checks(d.quick)
 if(d.text){if(provider){prompt.value=d.text;fit();remember();prompt.focus()}else send(d.text)}
 if(d.lookup){modal.close();send(uiText('查知识 ')+d.lookup)}
 if(d.ev)checks('route',{eventId:Number(d.ev)})
 if(d.sid&&(archiving||d.sid!==S.sid)){document.body.classList.remove('showLeft');await update('open',{id:d.sid})}
 if(d.copy)navigator.clipboard.writeText(S.history.find(m=>m.taskId===d.copy)?.content||'').then(()=>toast(uiText('已复制'))).catch(()=>toast(uiText('当前浏览器不允许复制。')))
 if(d.retry&&!busy){prompt.value=S.history.find(m=>m.taskId===d.retry)?.title||'';const i=S.history.findIndex(m=>m.taskId===d.retry);if(i>0)prompt.value=S.history[i-1].content;fit();remember();prompt.focus()}
 if(d.use){
  const m=S.catalog.find(i=>i.name===d.use)
  modal.close()
  insert(m.kind==='skills'?'$'+m.name+' ':uiText('使用工具 ')+m.name+uiText('，参数 ')+JSON.stringify(Object.fromEntries(Object.entries(m.parameters.properties||{}).map(([k,v])=>[k,v.type==='integer'?1:'']))))
 }
})
action('new',async()=>{document.body.classList.remove('showLeft');if(await update('clear')){prompt.value='';prompt.focus();fit()}})
action('collapse',()=>document.body.classList.toggle('quiet'))
action('crumb',openProject)
action('menu',()=>innerWidth>940?document.body.classList.remove('quiet'):document.body.classList.toggle('showLeft'))
action('panel',()=>document.body.classList.toggle('hideRight'))
action('hide',()=>{restoreInspector=false;document.body.classList.add('hideRight')})
action('open',openProject);action('model',settings);action('choose',settings)
action('ext',extensions);action('lib',library);action('skillBtn',extensions)
action('mediaBtn',()=>openMedia())
function takeMedia(e){
 const files=e.clipboardData?.files||e.dataTransfer?.files
 if(!files?.length)return
 e.preventDefault()
 addUploads([...files])
}
action('attach',()=>$('attachments').click())
$('attachments').onchange=e=>{const files=[...e.target.files];e.target.value='';addUploads(files)}
action('online',()=>{
 if(plain){toast(tr4('纯对话已关闭工具','Tools disabled in chat mode','ツール無効','도구 비활성화'));return}
 useWeb=!useWeb;drawUploads()
})
prompt.addEventListener('paste',takeMedia)
$('composer').ondragover=e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()}
$('composer').ondrop=takeMedia
action('undo',()=>update('undo'))
action('export',async()=>{if(await update('export',{rev:S.rev}))toast(uiText('已保存到加密工作区。'))})
action('discard',()=>{if(confirm(uiText('放弃本会话中的全部未应用草稿？已导出的文件会保留。')))update('discard',{rev:S.rev})})
$('maps').onchange=e=>update('focus',{mapId:Number(e.target.value)},false)
action('send',()=>busy?post('stop',{task:activeTask}).catch(e=>toast(e.message)):send(prompt.value.trim()))
prompt.oninput=()=>{fit();remember()}
prompt.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(busy)steerTask();else send(prompt.value.trim())}}
action('commands',commandMenu)
action('access',accessMenu)
const keys={k:'commands',n:'new',b:'collapse',o:'open',j:'panel',',':'model'}
document.onkeydown=e=>{
 if(e.isComposing||e.altKey||e.defaultPrevented)return
 if(e.key==='Escape'&&!modal.open){
  if(document.body.classList.contains('showLeft')){document.body.classList.remove('showLeft');return}
  if(drawerQuery.matches&&!document.body.classList.contains('hideRight')){$('hide').click();return}
  if(S&&busy)$('send').click()
  return
 }
 if(!e.ctrlKey)return
 const key=e.key.toLowerCase()
 const zoom=({'+':'in','=':'in','-':'out','0':'reset'})[key]
 if(zoom&&window.chrome?.webview){
  e.preventDefault();window.chrome.webview.postMessage('zoom-'+zoom);return
 }
 if(!S||modal.open)return
 const id=e.shiftKey?(key==='p'?'commands':''):keys[key]
 if(id){e.preventDefault();$(id==='collapse'&&innerWidth<=940?'menu':id).click()}
}
const rail=$('resizeRail')
const setRail=w=>$('right').style.setProperty('--rail',Math.max(270,Math.min(510,w))+'px')
rail.onpointerdown=e=>{
 if(e.button!==0)return
 rail.setPointerCapture(e.pointerId)
 e.preventDefault()
}
rail.onpointermove=e=>{if(rail.hasPointerCapture(e.pointerId))setRail(innerWidth-e.clientX)}
rail.onkeydown=e=>{
 if(['ArrowLeft','ArrowRight'].includes(e.key))setRail($('right').offsetWidth+(e.key==='ArrowLeft'?16:-16))
}
rail.ondblclick=()=>$('right').style.removeProperty('--rail')
let live=null,polling=false
async function play(){
 modal.close()
 try{
  document.body.classList.remove('hideRight')
  $('startplay').disabled=true;$('actual').textContent=uiText('正在启动独立副本…')
  await post('play')
 }catch(e){toast(e.message)}finally{$('startplay').disabled=false}
}
action('startplay',play)
action('apply',()=>{
 const rev=S.rev
 popup(uiText('<h2>写入当前工程</h2><p>')+esc(S.root)+uiText('</p><p>请先保存并关闭编辑器里的这个工程，防止编辑器用旧内容覆盖新文件。将备份原地图并写入 ')+S.info.pending.length+uiText(' 项改动。</p><div class="buttons"><button id="yesApply" class="primary">备份并写入</button></div>'))
 action('yesApply',()=>{modal.close();update('apply',{rev,intent:'save-reviewed-draft'})})
})
action('connect',async()=>{
 if(['XP','VXAce'].includes(S.info.version)){
  const enabled=S.native.legacy?.includes(S.info.version)
  popup('<h2>'+esc(S.engine.label)+'</h2><p>'+esc(S.info.title)+'</p>'+(enabled?'<div class="buttons"><button id="nativeEditor">'+tr4('打开编辑器','Open editor','エディターを開く','편집기 열기')+'</button><button id="editorPlay" class="primary">F12 · '+tr4('试玩副本','Test copy','テストプレイ','테스트 플레이')+'</button></div>':'<p>'+tr4('未找到编辑器','Editor not found','未検出','편집기 없음')+'</p>'))
  if(!enabled)return
  action('nativeEditor',async()=>{modal.close();try{const r=await post('editor');toast(r.title)}catch(e){toast(e.message)}})
  action('editorPlay',async()=>{const b=$('editorPlay');b.disabled=true;try{const r=await post('editorPlay');modal.close();toast(r.summary)}catch(e){toast(e.message)}finally{b.disabled=false}})
  return
 }
 const ready=S.engine.actions.includes('play')
 let recent=''
 try{recent=(await post('detect')).recent}catch{}
 popup('<h2>'+esc(S.engine.label)+uiText(' · 连接</h2><p>编辑器 ')+(S.native.editor?uiText('已检测到'):uiText('未发现'))+uiText('　/　试玩引擎 ')+(S.native.runtime?uiText('已检测到'):uiText('未发现'))+uiText('</p><button class="link" id="pickMV">↳ 选择其他工程…</button>')+(recent?uiText('<button class="link" id="useMV">↳ 载入编辑器最近的工程</button>'):'')+(ready?'<h3>'+esc(S.info.title)+uiText('</h3><div class="buttons"><button id="nativeEditor">在编辑器中打开</button><button class="primary" id="nativePlay">▷ 启动独立试玩</button></div><details class="more"><summary>编辑器 F5 连接</summary><p>新增 js/plugins/TsukuruLink.js，需在插件管理器启用。仅读取状态，发布前移除。</p><button id="installLink">添加 F5 连接插件</button><p id="linkResult"></p></details>'):uiText('<p>请先载入 MV 工程。演示模式和 MZ 工程不能使用 MV 试玩。</p>')))
 action('pickMV',openProject)
 if(recent)action('useMV',async()=>{modal.close();await update('open',{root:recent})})
 if(ready){
  action('nativePlay',play)
  if(S.native.editor){
   $('nativePlay').insertAdjacentHTML('beforebegin','<button id="editorPlay">'+tr4('从编辑器试玩','Test via editor','エディターでテスト','편집기 테스트')+'</button>')
   action('editorPlay',async()=>{
    modal.close();document.body.classList.remove('hideRight')
    try{$('startplay').disabled=true;const r=await post('editorPlay');toast(r.summary)}
    catch(e){toast(e.message)}finally{$('startplay').disabled=false}
   })
  }
  action('nativeEditor',async()=>{modal.close();try{const r=await post('editor');toast(r.title)}catch(e){toast(e.message)}})
  action('installLink',async()=>{try{const x=await post('link');$('linkResult').textContent=uiText('已就绪，请启用 TsukuruLink 后按 F5。')+x.file}catch(e){$('linkResult').textContent=e.message}})
 }
})
setInterval(async()=>{
 if(!S||S.info.demo||polling||archiving)return
 polling=true
 try{
  const r=await post('live',{rev:S.rev})
  if(r.sid!==S.sid)return
  if(r.sync&&!busy)await update('state',{},false)
  $('watch').classList.toggle('fail',r.conflict)
  $('watch').textContent=r.conflict?uiText('! 草稿冲突'):uiText('● 已同步')
  const v=r.live?{...r.live,root:S.root}:null
  $('actual').textContent=!v?'':(v.copy?uiText('副本'):'F5')+' · '+v.scene+(v.mapId?'　#'+v.mapId+' ('+v.x+','+v.y+')\n'+v.events+uiText(' 个事件 · ')+v.switches+uiText(' 个开关开启'):'')+(v.stale?uiText('\n工程已更新，重开试玩以载入改动。'):'')+(v.error?'\n'+v.error:'')
  $('traces').hidden=!v?.trace?.length
  if(v?.trace?.length){
   $('traces').querySelector('summary').textContent='MV '+(v.engineVersion||'')+uiText(' · 调用记录 ')+v.trace.length
   $('traceBody').innerHTML=(v.cues||[]).slice().reverse().map(c=>'<div><b>'+esc(c.type)+' · F'+c.frame+'</b><small>'+esc('#'+c.mapId+' E'+c.eventId+' P'+c.page+' '+(c.name||c.pictures?.map(t=>t.name).join(', ')||''))+'</small></div>').join('')+v.trace.slice().reverse().map(({seq,fn,frame,map,...data})=>'<div><b>'+esc(seq+'  '+fn)+'</b><small>'+esc('#'+map+' · F'+frame+' '+JSON.stringify(data))+'</small></div>').join('')
  }
  if(v?.mapId!==live?.mapId||v?.x!==live?.x||v?.y!==live?.y){
   live=v
   paint()
  }else live=v
  if(!busy&&live?.mapId&&!live.stale&&S.view.id!==live.mapId&&S.info.maps.some(m=>m.id===live.mapId))await update('focus',{mapId:live.mapId},false)
 }catch{$('watch').textContent=uiText('连接中断，请检查启动窗口。')}finally{polling=false}
},550)
action('myProfile',displayProfile)
bootAccount()


action('vault',async()=>openVault())
async function openVault(seed=''){
 popup(uiText('<h2>项目知识库</h2><div id="notebook"><section><input id="vq" placeholder="搜索笔记、#标签" aria-label="搜索笔记"><div class="vtools"><button id="vnew">＋ 笔记</button><button id="vmkdir">＋ 文件夹</button></div><div id="vform" hidden><input id="vfolder" placeholder="文件夹名称"><button id="vmake">创建</button></div><div id="vlist"></div></section><section><div class="vloc"><select id="vdest" aria-label="所在文件夹"></select><button id="vmove" hidden>移动到此处</button></div><input id="vtitle" aria-label="笔记路径" placeholder="笔记标题"><textarea id="vbody" placeholder="Markdown · 输入 [[笔记名]] 建立链接" aria-label="笔记内容"></textarea><div id="vlinks"></div><div class="buttons"><button id="vpath">复制库路径</button><button class="primary" id="vsave">保存</button></div></section></div><small id="verror" class="fail"></small>'))
 let active,dir,seq=0,debounce,current='',folders=[],names=[]
 const folded=new Set()
 const dirname=name=>name.split('/').slice(0,-1).join('/')
 const basename=name=>name.split('/').at(-1)
 function locate(folder){
  current=folder
  $('vdest').innerHTML=uiText('<option value="">根目录</option>')+folders.map(n=>'<option value="'+esc(n)+'">'+esc(n)+'</option>').join('')
  $('vdest').value=folder
  $('vmove').hidden=!active||folder===dirname(active.name)
 }
 function tree(){
  const byDir=new Map()
  function add(n,type){
   const key=dirname(n)
   if(!byDir.has(key))byDir.set(key,[])
   byDir.get(key).push({n,type})
  }
  folders.forEach(n=>add(n,'folder'))
  names.forEach(n=>add(n,'note'))
  const html=key=>(byDir.get(key)||[]).map(({n,type})=>type==='folder'?'<details data-dir="'+esc(n)+'" '+(folded.has(n)?'':'open')+'><summary>'+icon('folder')+esc(basename(n))+'</summary><div>'+html(n)+'</div></details>':'<button data-ref="'+esc(n)+'" class="'+(active?.name===n?'selected':'')+'">'+esc(basename(n))+'</button>').join('')
  $('vlist').innerHTML=html('')
  for(const el of $('vlist').querySelectorAll('details')){
   el.ontoggle=()=>el.open?folded.delete(el.dataset.dir):folded.add(el.dataset.dir)
   el.querySelector('summary').onclick=()=>locate(el.dataset.dir)
  }
 }
 const msg=s=>{if($('verror'))$('verror').textContent=s}
 const dirty=()=>$('vbody').value!==(active?.body||'')||$('vtitle').value!==(active?basename(active.name):'')
 function display(doc){
  active=doc
  locate(doc?dirname(doc.name):current)
  $('vtitle').value=doc?basename(doc.name):''
  $('vtitle').readOnly=!!doc
  $('vbody').value=doc?.body||''
  $('vbody').readOnly=(doc?.body.length||0)>40000
  $('vsave').disabled=$('vbody').readOnly
  $('vlinks').innerHTML=doc?[['链接',doc.links],['反向链接',doc.backlinks],['未创建',doc.missing],['重名',doc.ambiguous],['标签',doc.tags]].filter(([,a])=>a.length).map(([k,a])=>'<div><small>'+uiText(k)+'</small>'+a.map(t=>'<button data-type="'+k+'" data-ref="'+esc(t)+'">'+esc((k==='标签'?'#':'')+t)+'</button>').join('')+'</div>').join(''):''
  msg($('vbody').readOnly?uiText('长笔记只读，请在 Obsidian 中编辑。'):'')
  document.querySelectorAll('#vlist [data-ref]').forEach(b=>b.classList.toggle('selected',b.dataset.ref===doc?.name))
 }
 async function show(name){
  if(dirty()){msg(uiText('切换前请先保存当前笔记。'));return}
  try{const doc=name?await post('vault',{name}):null;if($('vbody'))display(doc)}catch(e){msg(e.message)}
 }
 async function list(offset=0,initial=false){
  const id=++seq
  try{
   const r=await post('vault',{query:$('vq').value,offset})
   if(seq!==id||!$('vlist'))return
   dir=r.dir;$('vpath').title=dir
   if(!offset)$('vlist').innerHTML=''
   $('vmore')?.remove()
   folders=r.folders
   locate(current)
   if(!$('vq').value){
    names=r.names
    tree()
    if(initial&&names.length&&!seed&&!dirty())await show(names[0])
    if(r.skipped)msg(r.skipped+uiText(' 篇笔记未索引。'))
    return
   }
   $('vlist').insertAdjacentHTML('beforeend',r.matches.map(n=>'<button data-ref="'+esc(n.name)+'" class="'+(active?.name===n.name?'selected':'')+'">'+esc(n.name)+'<small>'+esc(n.tags.slice(0,3).map(t=>'#'+t).join(' '))+'</small></button>').join('')+(r.next?uiText('<button id="vmore">更多…</button>'):''))
   if(r.next)action('vmore',()=>list(r.next))
   if(initial&&r.count&&!seed&&!dirty())await show(r.matches[0].name)
   if(r.skipped)msg(r.skipped+uiText(' 篇笔记未索引。'))
  }catch(e){msg(e.message)}
 }
 $('vq').oninput=()=>{clearTimeout(debounce);debounce=setTimeout(()=>{if($('vq'))list()},160)}
 $('notebook').onclick=e=>{
  const b=e.target.closest('[data-ref]')
  if(!b)return
  const {type,ref}=b.dataset
  if(type==='标签'||type==='重名'){$('vq').value=(type==='标签'?'#':'')+ref;list()}
  else if(type==='未创建'&&!dirty()){display(null);$('vtitle').value=ref;$('vbody').focus()}
  else show(ref)
 }
 $('vdest').onchange=()=>locate($('vdest').value)
 action('vmkdir',()=>{$('vform').hidden=!$('vform').hidden;$('vfolder').value=current?current+'/':'';$('vfolder').focus()})
 action('vmake',async()=>{
  try{
   if(!$('vfolder').value.trim())return
   const r=await post('vault',{mkdir:$('vfolder').value})
   current=r.folder;$('vform').hidden=true;$('vq').value='';await list()
   if(!dirty())display(null)
   $('vtitle').focus()
  }catch(e){msg(e.message)}
 })
 $('vfolder').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('vmake').click()}
 action('vmove',async()=>{
  if(!active||dirty()){msg(uiText('请先保存笔记。'));return}
  try{
   const doc=await post('vault',{move:{name:active.name,folder:current,revision:active.revision}})
   display(doc);$('vq').value='';await list();msg(uiText('已移动'))
  }catch(e){msg(e.message)}
 })
 action('vnew',async()=>{await show(null);$('vtitle').focus()})
 $('vpath').textContent=tr4('导出 Markdown','Export Markdown','Markdown 出力','Markdown 내보내기')
 action('vpath',()=>releaseCopy())
 action('vsave',async()=>{
  try{
   const save={name:active?.name||((current?current+'/':'')+$('vtitle').value),body:$('vbody').value,revision:active?.revision}
   const doc=await post('vault',{save})
   display(doc);$('vq').value='';await list();msg(uiText('已保存'))
  }catch(e){msg(e.message)}
 })
 display(null)
 if(seed)$('vbody').value=seed
 await list(0,true)
}
