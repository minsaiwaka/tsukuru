'use strict'
let activeTask='',archiving=false
const fmt=x=>x==null?uiText('未报告'):Number(x).toLocaleString(uiLanguage)
const duration=ms=>ms<1000?ms+' ms':ms<60000?(ms/1000).toFixed(1)+' s':Math.floor(ms/60000)+uiText(' 分 ')+Math.floor(ms%60000/1000)+uiText(' 秒')
const usageText=u=>u.total!=null?fmt(u.total):u.requests===u.missing?uiText('未报告'):fmt(u.known)+uiText(' + 未知')
const clockTime=ms=>new Date(ms).toLocaleTimeString(uiLanguage,{hour:'2-digit',minute:'2-digit',hour12:false})
const day=ms=>new Date(ms).toLocaleDateString('sv-SE')
function drawMeter(u){
 $('meterText').textContent=u.requests?usageText(u)+' tokens':''
}
function meter(){
 const u=S.usage,turns=S.history.filter(m=>m.owner===S.sid)
 const cells=[[uiText('总用量'),usageText(u)],[uiText('输入'),fmt(u.input)],[uiText('输出'),fmt(u.output)],[uiText('缓存命中'),fmt(u.cache)],[uiText('推理'),fmt(u.reasoning)],[uiText('API 请求'),fmt(u.requests)]]
 popup(uiText('<h2>本会话用量</h2><div class="metrics">')+cells.map(([a,b])=>'<div>'+a+'<b>'+b+'</b></div>').join('')+'</div>'+turns.reverse().map(m=>'<details class="readings"><summary>'+esc(m.title.slice(0,32))+' · '+usageText(m.usage)+'</summary>'+m.readings.map(r=>'<p>'+esc(r.kind?[serviceName(r.kind),r.provider,r.model].filter(Boolean).join(' · '):r.model)+uiText('　输入 ')+fmt(r.input)+uiText('　输出 ')+fmt(r.output)+uiText('　合计 ')+fmt(r.total)+'</p>').join('')+'</details>').join(''))
}
function stepRow(t){
 return '<details class="step'+(t.error?' fail':'')+'"><summary>'+(t.error?'× ':'✓ ')+esc(uiText(t.label))+'<small>'+esc(t.summary)+'</small><time>'+duration(t.ms)+'</time></summary><pre>'+esc(t.command||t.tool)+'\n\n'+esc(t.detail)+'</pre></details>'
}
function markdown(s){
 return String(s).split(/\x60\x60\x60/).map((part,i)=>i%2?'<pre class="snippet">'+esc(part.replace(/^[a-zA-Z0-9_+#-]*\r?\n/,'').trimEnd())+'</pre>':esc(part)
  .replace(/^#{1,4}\s+(.+)$/gm,'<strong>$1</strong>')
  .replace(/\*\*([^\n*]+)\*\*/g,'<strong>$1</strong>')
  .replace(/\x60([^\x60\n]+)\x60/g,'<code>$1</code>')).join('')
}
function planView(items){
 if(!items?.length)return ''
 const count=items.filter(s=>s.state==='done').length
 return '<details class="taskPlan" '+(count===items.length?'':'open')+uiText('><summary>计划 ')+count+' / '+items.length+'</summary>'+items.map(s=>'<div class="'+esc(s.state)+'">'+({done:'✓',running:'●',pending:'○',blocked:'!'})[s.state]+'　'+esc(s.title)+'</div>').join('')+'</details>'
}
function chatEntry(m){
 if(m.role==='user')return '<div class="msg user">'+esc(m.content)+'</div>'
 const steps=m.trace||[],bad=steps.filter(t=>t.error).length
 const meta=m.taskId?'<small>'+esc(uiText(m.state))+' · '+duration(m.ms)+' · '+usageText(m.usage)+' tokens</small>':''
 const names=m.attachments?.length?'<div class="attached">'+m.attachments.map(f=>'<span>'+icon('copy')+esc(f.name)+'</span>').join('')+'</div>':''
 const sources=m.sources?.length?'<div class="sources">'+m.sources.map((v,i)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(v.url)+'" title="'+esc(v.title)+'">'+(i+1)+' · '+esc(new URL(v.url).hostname)+' ↗</a>').join('')+'</div>':''
 const delivery=m.delivery?'<small>'+esc(uiText(m.delivery))+'</small>':''
 const outcome=m.goals?.total?'<small>'+tr4('验收','Checks','検証','검증')+' '+m.goals.met+'/'+m.goals.total+'</small>':''
 const review=m.taskId?'<button class="review" data-review="'+esc(m.taskId)+'">'+tr4('执行记录','Run log','実行記録','실행 기록')+icon('chevron')+'</button>':''
 const controls=m.taskId?uiText('<div class="hoverActions"><button title="导出任务日志" aria-label="导出任务日志" data-log="')+esc(m.taskId)+'">'+icon('saveLog')+uiText('</button><button title="存为项目笔记" aria-label="存为项目笔记" data-pin="')+esc(m.taskId)+'">'+icon('book')+uiText('</button><button title="复制回复" aria-label="复制回复" data-copy="')+esc(m.taskId)+'">'+icon('copy')+uiText('</button><button title="重新编辑任务" aria-label="重新编辑任务" data-retry="')+esc(m.taskId)+'">'+icon('edit')+'</button></div>':''
 const trail=steps.length?'<details class="trace command"><summary>'+icon('terminal')+uiText('<span>调用了 ')+steps.length+uiText(' 次工具')+(bad?' · '+bad+uiText(' 次异常'):'')+'</span>'+icon('chevron')+'</summary>'+steps.map(stepRow).join('')+'</details>':''
 return names+'<article id="t-'+esc(m.taskId)+'"><div class="agentName"><img src="/Tsukuru.svg" width="19" height="19" alt="">Tsukuru'+meta+outcome+delivery+review+'</div>'+planView(m.plan)+trail+'<div class="msg '+(m.failed?'fail':'')+'">'+markdown(m.content)+(m.folder?'<button class="folder" data-folder="'+esc(m.folder)+'" title="'+accountText('release')+'">'+icon('folder')+esc(m.folder)+'</button>':'')+'</div>'+sources+controls+'</article>'
}
function welcome(){
 const d=S.info.demo
 const tasks=[['audit',uiText('排查工程'),uiText('检查整个工程的传送、事件页、行走图和插件，按影响排序。')],['plus',uiText('设计事件'),d?uiText('地图1 (15,7) 添加 NPC，名字为接待员，说「门诊在二楼。」再次交谈说「请收好挂号单。」'):uiText('根据当前地图的空位，设计一位能给出两条线索的 NPC，先生成事件草稿。')],['route',uiText('验证通行'),d?uiText('地图1 从 (9,12) 走到 (16,7) 的静态路线'):uiText('检查出生点到第一个传送事件的静态路线，报告坐标。')],['box',uiText('分析插件'),uiText('核对当前启用的插件、加载顺序和缺失文件。')]]
 const recent=S.tasks.filter(t=>t.root===S.root).slice(0,4)
 const rows=recent.length?recent.map(t=>taskRow(t,true)).join(''):tasks.map(([ic,label,s],i)=>{
  const local=['audit',null,'route','search'][i]
  if(local)return '<button data-quick="'+local+'">'+icon(ic)+(i===3?tr4('查找对白','Find dialogue','会話検索','대사 검색'):label)+'</button>'
  return '<button data-text="'+esc(s)+'" title="'+esc(s)+'">'+icon(ic)+label+'</button>'
 }).join('')
 const folder='<img src="/Tsukuru.svg" width="44" height="44" alt="">'
 return '<div class="welcome"><button id="projectTitle" data-open="1" title="'+esc(S.root||uiText('演示工程'))+'">'+folder+'<h1>'+esc(S.info.title)+'</h1>'+icon('down')+'</button></div><div id="dock"></div><section class="starts">'+(recent.length?uiText('<div class="smallTitle">最近任务<button data-book="1">全部 ↗</button></div>'):'')+'<div class="suggestions '+(recent.length?'':'quick')+'">'+rows+'</div></section>'
}
function workspace(){
 $('providerText').textContent=provider?model+(plain?uiText(' · 对话'):''):uiText('接入模型')
 $('taskCount').textContent=S.tasks.length
 drawMeter(S.usage)
 const projectGroups=new Map()
 for(const t of S.threads){
  if(!projectGroups.has(t.root))projectGroups.set(t.root,[])
  projectGroups.get(t.root).push(t)
 }
 $('recent').innerHTML=[...projectGroups].map(([root,group])=>'<details '+(root===S.root?'open':'')+'><summary title="'+esc(root)+'">'+icon('folder')+esc(group[0].project)+'</summary>'+group.map(t=>'<button data-sid="'+esc(t.sid)+'" class="'+(t.sid===S.sid?'active':'')+'" title="'+esc(t.title)+'">'+esc(t.title)+'</button>').join('')+'</details>').join('')
 if(S.paused?.length)$('recent').insertAdjacentHTML('afterbegin',S.paused.map(j=>'<button data-sid="'+esc(j.sid)+'" title="'+esc(j.project)+uiText('">待恢复 · ')+esc(j.title)+'</button>').join(''))
 if($('dock'))$('dock').append($('bottom'))
 if(archiving)document.querySelector('main').append($('bottom'))
}
function chatView(){
 archiving=false
 $('logbook').hidden=true;$('archive').classList.remove('active')
 document.querySelector('main').append($('bottom'))
 $('stream').hidden=false;$('bottom').hidden=false
}
function taskRow(t,compact=false){
 const col=({'已完成':'ok','待补充':'need','已取消':'off'})[t.state]||'err'
 return '<button class="taskrow" data-task="'+esc(t.id)+'"><span class="tag '+col+'">'+esc(uiText(t.state))+'</span><b title="'+esc(t.title)+'">'+esc(t.title)+'</b><small>'+esc(t.labels.map(uiText).join(' / '))+(t.delivery?' · '+esc(uiText(t.delivery)):'')+'</small>'+(compact?'':'<small title="'+esc(t.root)+'">'+esc(t.project)+'</small><code>'+usageText(t.usage)+'</code>')+'<time>'+clockTime(t.started)+'</time></button>'
}
function book(){
 if(busy)return toast(uiText('当前任务结束后可查看归档。'))
 document.body.classList.remove('showLeft')
 document.body.classList.remove('home')
 archiving=true
 $('archive').classList.add('active')
 $('topic').textContent=uiText('任务归档')
 $('stream').hidden=true;$('bottom').hidden=true;$('logbook').hidden=false
 const opts=(items)=>[...new Set(items)].map(s=>'<option value="'+esc(s)+'">'+esc(uiText(s))+'</option>').join('')
 const projects=new Map([[S.root,S.info.title],...S.tasks.map(t=>[t.root,t.project])])
 $('logbook').innerHTML=uiText('<div class="booktop"><h1>任务归档</h1><button id="backChat">返回会话 ↗</button></div><div class="filters"><select id="fproject" aria-label="工程"><option value="*">所有工程</option>')+[...projects].map(([f,name])=>'<option value="'+esc(f)+'" title="'+esc(f)+'">'+esc(name)+(f?' · '+esc(f):uiText(' · 演示'))+'</option>').join('')+uiText('</select><select id="fcategory" aria-label="类型"><option value="">所有类型</option>')+opts(S.tasks.flatMap(t=>t.labels))+uiText('</select><select id="fstate" aria-label="状态"><option value="">所有状态</option>')+opts(S.tasks.map(t=>t.state))+uiText('</select><select id="frange" aria-label="日期"><option value="0">全部时间</option><option value="1">今天</option><option value="7">近 7 天</option><option value="30">近 30 天</option></select></div><input id="ftext" type="search" placeholder="搜索任务、工程或模型…" aria-label="搜索任务"><div id="records"></div>')
 $('fproject').value=S.root
 action('backChat',()=>render())
 function refresh(){
  const p=$('fproject').value,c=$('fcategory').value,s=$('fstate').value,q=$('ftext').value.trim().toLowerCase(),n=Number($('frange').value)
  const since=new Date();since.setHours(0,0,0,0);since.setDate(since.getDate()-n+1)
  const a=S.tasks.filter(t=>(p==='*'||p===t.root)&&(!c||t.labels.includes(c))&&(!s||t.state===s)&&(!n||t.started>=since)&&[t.title,t.project,t.root,t.delivery,...t.labels,...t.models].join(' ').toLowerCase().includes(q))
  const sum=f=>a.reduce((n,t)=>n+f(t),0)
  const count=s=>a.filter(t=>t.state===s).length
  const unknown=sum(t=>t.usage.missing),req=sum(t=>t.usage.requests)
  const metrics=[[uiText('任务'),a.length],[uiText('完成'),count('已完成')],[uiText('失败'),count('失败')],[uiText('取消'),count('已取消')],[uiText('工具调用'),sum(t=>t.tools)],[uiText('已知 tokens'),unknown&&unknown===req?uiText('未报告'):fmt(sum(t=>t.usage.known))+(unknown?' + ?':'')]]
  let html='<div class="metrics">'+metrics.map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join('')+uiText('</div><p class="extra">待补充 ')+count('待补充')+uiText('　·　有异常 ')+count('有异常')+uiText('　·　未完成 ')+count('未完成')+uiText('　·　累计 ')+duration(sum(t=>t.ms))+uiText('　·　API 请求 ')+req+uiText(' 次')+(unknown?uiText('，其中 ')+unknown+uiText(' 次用量未知'):'')+'</p>'
  let last=''
  for(const t of a){
   if(day(t.started)!==last){last=day(t.started);html+='<div class="date">'+last+uiText('<span>用量　/　时间</span></div>')}
   html+=taskRow(t)
  }
  $('records').innerHTML=html+(a.length?'':uiText('<p class="noRows">暂无符合条件的任务</p>'))
 }
 for(const k of ['fproject','fcategory','fstate','frange','ftext'])$(k).oninput=refresh
 refresh()
}
async function resumeTask(id){
 const t=S.tasks.find(a=>a.id===id)
 if(!t)return
 if(t.sid===S.sid)render()
 else if(!await update('open',{id:t.sid}))return
 $('t-'+id)?.scrollIntoView({block:'center'})
}
function progressView(){
 const begin=performance.now()
 let ok=0,bad=0,command='',usage=''
 const live=$('live')
 live.innerHTML='<div id="currentPlan"></div><details class="command running"><summary>'+icon('terminal')+uiText('<span role="status" id="now">读取工程</span>')+icon('chevron')+'</summary><div class="detailsBody"><div class="runStats"><small id="doneCount"></small><time id="elapsed"></time></div><pre id="operation" hidden></pre><div id="finishedSteps"></div></div></details><div id="partial" class="msg"></div>'
 const stats=()=>{
  if(!live.isConnected)return
  $('doneCount').textContent=uiText('已完成 ')+ok+uiText(' 步')+(bad?uiText(' · 异常 ')+bad:'')+usage
  $('elapsed').textContent=((performance.now()-begin)/1000).toFixed(1)+' s'
 }
 const display=(s,detail='')=>{
  $('now').textContent=s
  $('now').title=s
  $('operation').textContent=detail
  $('operation').hidden=!detail
 }
 stats()
 const timer=setInterval(stats,250)
 return {stop(){clearInterval(timer);live.remove()},event(v){
  const partial=$('partial')
  if(v.type==='steer'||v.type==='redirect'){
   partial.replaceChildren();command=''
   display(tr4('正在调整任务','Adjusting task','作業を調整中','작업 조정 중'))
  }
  if(v.type==='decision'&&v.action==='repair'){partial.replaceChildren();command=''}
  if(v.type==='plan')$('currentPlan').innerHTML=planView(v.items)
  if(v.type==='context')display(uiText('已折叠 ')+v.history+uiText(' 轮历史和 ')+v.groups+uiText(' 组工具结果'))
  if(v.type==='delta'){
   const stream=$('stream'),nearEnd=stream.scrollHeight-stream.scrollTop-stream.clientHeight<75
   if(!partial.textContent)display(uiText('正在回复'))
   partial.append(document.createTextNode(v.text))
   if(nearEnd)scrollEnd()
  }
  if(v.type==='start'){
   partial.replaceChildren()
   command=v.command
   display(uiText('正在运行 ')+command,v.label+'\n'+command)
  }
  if(v.type==='status'){
   if(command)display(uiText('正在运行 ')+command+'　·　'+v.label,v.label+'\n'+command)
   else display(uiText(v.label)+' · '+(S.active?.model||model))
  }
  if(v.type==='step'){
   v.error?bad++:ok++
   $('finishedSteps').insertAdjacentHTML('beforeend',stepRow(v))
   display((v.error?uiText('执行失败 '):uiText('已运行 '))+v.command,v.summary)
   command=''
  }
  if(v.type==='usage'){drawMeter(v.session);usage=' · '+usageText(v.usage)+' tokens'}
  stats()
 }}
}

function commandMenu(){
 const hint=tr4('搜索命令、任务或工程','Search commands, tasks or projects','コマンド、タスク、プロジェクトを検索','명령, 작업, 프로젝트 검색')
 const nav=(id,label,key='')=>({
  name:label||[...$(id).childNodes].filter(e=>e.nodeType===3).map(n=>n.textContent).join('').trim(),
  icon:$(id).querySelector('i')?.dataset.i||'menu',hint:key,run:()=>$(id).click()
 })
 const rows=[
  nav('new',null,'Ctrl N'),nav('open',null,'Ctrl O'),nav('archive'),nav('production',planText()),nav('vault'),nav('model',null,'Ctrl ,'),
  nav('panel',uiText('工程检视'),'Ctrl J'),nav('mediaBtn',$('mediaLabel').textContent),nav('ext'),nav('lib'),
  nav('meter',uiText('查看会话用量')),nav('attach',uiText('添加文件')),nav('access',accessName(S.access?.mode==='full')),
  {icon:'globe',name:tr4('联网设置','Web settings','ウェブ設定','웹 설정'),hint:'Brave Search',run:researchSettings},
  ...S.threads.map(t=>({name:t.title||t.project,icon:'thread',hint:t.project,run:()=>update('open',{id:t.sid})})),
  ...S.tasks.filter(t=>!S.threads.some(c=>c.sid===t.sid&&c.title===t.title)).map(t=>({
   icon:'archive',name:t.title,hint:t.project,run:()=>resumeTask(t.id)
  }))
 ]
 popup('<section id="palette"><div class="searchBar">'+icon('search')+'<input id="commandSearch" role="combobox" aria-label="'+hint+'" aria-expanded="true" aria-controls="commandList" placeholder="'+hint+'" autocomplete="off"><kbd>Esc</kbd></div><div id="commandList" role="listbox"></div></section>')
 const input=$('commandSearch'),list=$('commandList')
 let hits=[],cursor=0
 function move(i){
  if(!hits.length)return
  list.children[cursor]?.setAttribute('aria-selected','false')
  cursor=(i+hits.length)%hits.length
  const row=list.children[cursor]
  row.setAttribute('aria-selected','true')
  input.setAttribute('aria-activedescendant',row.id)
  row.scrollIntoView({block:'nearest'})
 }
 function choose(i){
  if(!hits[i])return
  modal.close()
  hits[i].run()
 }
 function refresh(){
  const tokens=input.value.trim().normalize('NFKC').toLowerCase().split(/\s+/)
  hits=rows.filter(r=>tokens.every(q=>(r.name+' '+r.hint).normalize('NFKC').toLowerCase().includes(q))).slice(0,80)
  list.innerHTML=hits.map((r,i)=>'<button role="option" tabindex="-1" id="pick-'+i+'" data-row="'+i+'">'+icon(r.icon)+'<span>'+esc(r.name)+'</span><kbd>'+esc(r.hint)+'</kbd></button>').join('')||'<p>'+tr4('没有匹配项','No matches','該当なし','결과 없음')+'</p>'
  input.removeAttribute('aria-activedescendant')
  move(0)
 }
 input.oninput=refresh
 input.onkeydown=e=>{
  if(e.isComposing)return
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();move(cursor+(e.key==='ArrowDown'?1:-1))}
  if(e.key==='Enter'){e.preventDefault();choose(cursor)}
 }
 list.onpointermove=e=>{const row=e.target.closest('[data-row]');if(row)move(Number(row.dataset.row))}
 list.onclick=e=>{const row=e.target.closest('[data-row]');if(row)choose(Number(row.dataset.row))}
 refresh();input.focus()
}
function clearUploads(){uploads=[];useWeb=false;drawUploads()}
function drawUploads(){
 $('online').setAttribute('aria-pressed',String(useWeb))
 $('tray').innerHTML=uploads.map((f,i)=>'<div><button data-preview="'+i+'">'+icon('copy')+'<span title="'+esc(f.name)+'">'+esc(f.name)+'</span></button><button data-remove="'+i+'" aria-label="Remove">×</button></div>').join('')
 $('tray').onclick=e=>{
  const b=e.target.closest('button')
  if(!b)return
  if(b.dataset.remove!==undefined){uploads.splice(+b.dataset.remove,1);drawUploads()}
  else{
   const f=uploads[+b.dataset.preview]
   popup('<h2>'+esc(f.name)+'</h2><pre class="snippet">'+esc(f.text.slice(0,12000))+'</pre>')
  }
 }
}
async function addUploads(files){
 if(busy||!files.length)return
 const sid=S.sid
 try{
  if(files.some(f=>/^(audio|image)\//.test(f.type))){
   if(files.length!==1)throw Error(tr4('请单独选择图片或录音','Select a single image or audio file','画像または音声を1つ選択','이미지 또는 오디오 하나를 선택하세요'))
   return openMedia(files[0].type.startsWith('image/')?'vision':'asr',files[0])
  }
  if(files.length+uploads.length>8||[...files,...uploads].reduce((n,f)=>n+f.size,0)>524288)throw Error('8 files · 512 KiB')
  const pending=await Promise.all(files.map(async f=>{
   if(!/\.(txt|md|markdown|json|js|mjs|ts|csv|tsv|yaml|yml|xml|ini|log|rb|css|html)$/i.test(f.name))throw Error('TXT · MD · JSON · CSV · JS · HTML · CSS')
   const text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())
   if(!text.trim()||text.includes('\0'))throw Error('UTF-8 · '+f.name)
   return {name:f.name,text,size:f.size}
  }))
  if(S?.sid!==sid||busy)return
  uploads.push(...pending);drawUploads();prompt.focus()
 }catch(e){toast(e.message)}
}
async function researchSettings(){
 try{
  const {configured}=await post('research-key')
  popup('<h2>'+tr4('联网设置','Web settings','ウェブ設定','웹 설정')+'</h2><p>GitHub · Wikipedia · RPG Maker</p><label>Brave Search API Key<input type="password" autocomplete="off" id="webKey" placeholder="'+(configured?'••••••••':tr4('选填','Optional','任意','선택'))+'"></label><div class="buttons"><button id="disableWebKey" '+(configured?'':'hidden')+'>'+tr4('移除','Remove','削除','삭제')+'</button><button class="primary" id="setWebKey">'+tr4('保存','Save','保存','저장')+'</button></div>')
  const save=async value=>{try{await post('research-key',{value});modal.close()}catch(e){toast(e.message)}}
  action('setWebKey',()=>{const v=$('webKey').value.trim();if(v)save(v);else modal.close()})
  action('disableWebKey',()=>save(''))
 }catch(e){toast(e.message)}
}
function showReview(m){
 if(!m)return
 const section=(name,rows)=>rows?.length?'<h3>'+name+'</h3>'+rows.join(''):''
 const row=(k,v)=>'<div class="auditLine"><span>'+esc(k)+'</span><code>'+esc(v)+'</code></div>'
 const events=[...(m.timeline||[]),...(m.trace||[])].sort((a,b)=>a.at-b.at)
 const timeline=events.map(x=>{
  let text=''
  if(x.type==='access')text=accessName(x.mode==='full')
  if(x.type==='delivery')text=uiText(x.result)+' · '+(x.folder||x.reason||'')
  if(x.type==='http')text='HTTP '+x.status
  if(x.type==='projection')text='#'+x.round+' · '+x.chars+' chars · '+x.tools+' tools · '+x.omitted+' omitted · '+x.folded+' folded'
  if(x.type==='step')text=(x.error?'× ':x.duplicate?'↩ ':'✓ ')+x.tool+' · '+x.summary+' · '+x.ms+' ms'
  if(x.type==='usage')text=x.reading.model+' · '+(x.reading.total??'—')+' tokens'
  if(x.type==='steer'||x.type==='redirect')text=tr4('补充指令','Steering','追加指示','추가 지시')+' #'+x.number
  if(x.type==='budget')text=tr4('对话请求上限','Chat request limit','リクエスト上限','요청 한도')+' '+x.limit
  if(x.type==='suspend')text=x.reason
  if(x.type==='decision')text=x.action+' · '+(x.issues?.join(' / ')||x.successful?.join(', ')||'')
  if(x.type==='handoff')text=(x.stage||planText())+' · '+x.priorTasks.length+' '+tr4('条历史','previous tasks','件の履歴','개 기록')
  if(x.type==='recovery')text=x.reason+' · '+x.changes
  if(x.type==='delivery')text=x.result+' '+(x.reason||x.folder||'')
  if(x.type==='begin'||x.type==='resume')text=x.type+' · '+x.model
  if(!text)return ''
  return row(new Date(x.at).toLocaleTimeString(uiLanguage,{hour12:false}),text)
 }).filter(Boolean)
 popup('<section id="runReview"><h2>'+tr4('执行记录','Run log','実行記録','실행 기록')+'</h2>'+
  row(uiText(m.state),m.provider+' · '+duration(m.ms)+' · '+usageText(m.usage)+' tokens')+
  section(uiText('技能'),m.skills?.map(k=>'<code class="chipLog">'+esc(k)+'</code>'))+
  section(tr4('验收','Checks','検証','검증'),m.goals?.checks.map(c=>row(c.met?'✓':'×',JSON.stringify(c.goal))))+
  section(tr4('步骤依据','Evidence','実行結果','단계 근거'),m.evidence?.map(e=>row(e.title,e.tools.map(t=>t.tool).join(', '))))+
  section(tr4('改动','Changes','変更','변경'),m.artifacts?.map(a=>row(a.file,a.summary)))+
  section(tr4('时间线','Timeline','履歴','기록'),timeline)+
  '<div class="buttons"><button class="primary" data-log="'+esc(m.taskId)+'">'+icon('saveLog')+uiText('导出任务日志')+'</button></div></section>')
 modal.scrollTop=0
}
function accessName(full){
 return full?tr4('完全权限','Full access','フルアクセス','전체 권한'):tr4('标准权限','Standard','標準','표준 권한')
}
function accessMenu(){
 const isFull=S.access?.mode==='full'
 const manual=tr4('先暂存，再手动写入','Stage changes for review','下書き後に手動で適用','먼저 검토한 후 직접 적용')
 const auto=S.info.demo?tr4('演示工程 · 自动导出副本','Demo · Auto-export a copy','デモ · コピーを自動出力','데모 · 사본 자동 내보내기'):
  tr4('当前工程 · 通过验收后自动备份并写入','Current project · Back up and apply verified changes','このプロジェクト · 検証後にバックアップと適用','현재 프로젝트 · 확인 후 자동 백업 및 적용')
 popup('<div id="accessChoice"><h2>'+esc(S.info.title)+'</h2>'+[false,true].map(f=>'<button data-access="'+(f?'full':'standard')+'">'+icon(f?'shield':'edit')+'<span>'+accessName(f)+'<small>'+(f?auto:manual)+'</small></span>'+(f===isFull?icon('audit'):'')+'</button>').join('')+'</div>')
 $('accessChoice').onclick=async e=>{
  const mode=e.target.closest('[data-access]')?.dataset.access
  if(!mode)return
  modal.close()
  if(mode!==S.access?.mode)await update('access',{mode,root:S.root,intent:'enable-auto-delivery'},false)
 }
}