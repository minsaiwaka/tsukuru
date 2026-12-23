'use strict'
const planText=()=>tr4('制作计划','Project plan','制作計画','제작 계획')
const planState=s=>({
 active:tr4('进行中','Active','進行中','진행 중'),paused:tr4('已暂停','Paused','一時停止','일시 중지'),
 blocked:tr4('等待中','Blocked','保留','보류'),complete:tr4('已结项','Closed','完了','완료'),
 next:tr4('下一步','Next','次の作業','다음'),done:tr4('已验收','Verified','検証済み','검증 완료'),
 waiting:tr4('待开始','Planned','未着手','예정'),draft:tr4('草稿','Draft','下書き','초안'),
 changed:tr4('需复核','Changed','要確認','확인 필요'),other:tr4('原会话草稿','Open draft','元の下書き','원래 초안')
})[s]||s
function productionNav(){
 const v=S.production
 $('planLabel').textContent=planText()
 $('planCount').textContent=v?.goal?v.done+'/'+v.stages.length:v?.proposal?'·':''
 $('production').title=v?.goal?.objective||planText()
 document.querySelector('.nextStep')?.remove()
 const host=$('dock')
 if(!host||!v?.goal&&!v?.proposal)return
 const next=v.stages[v.next],button=document.createElement('button')
 button.className='nextStep'
 button.innerHTML=icon('route')+'<span>'+esc(next?.title||v.goal?.objective||v.proposal.objective)+'</span><small>'+
 (v.goal?(v.goal.phase==='active'&&next?planState(next.state):planState(v.goal.phase)):planText())+'</small>'+icon('chevron')
 button.onclick=productionBoard
 host.insertAdjacentElement('afterend',button)
}
function productionBoard(mode='view'){
 if(typeof mode!=='string')mode='view'
 const v=S.production,g=v.goal,proposal=v.proposal,step=v.stages[v.next]
 const save=tr4('保存','Save','保存','저장'),edit=tr4('编辑','Edit','編集','편집')
 const pins=tr4('长期设定','Project facts','長期設定','프로젝트 설정')
 const pause=tr4('暂停','Pause','一時停止','일시 중지')
 const button=(id,label,primary=false)=>'<button id="prod-'+id+'" '+(primary?'class="primary"':'')+'>'+esc(label)+'</button>'
 const hook=(id,fn)=>{if($('prod-'+id))action('prod-'+id,fn)}
 const persist=async(operation,data={})=>{
  const ok=await update('production',{root:S.root,revision:v.revision,operation,...data},false)
  if(ok)productionBoard()
 }
 let body='<section id="productionPanel"><h2>'+planText()+'</h2>'
 const back=button('back',tr4('返回','Back','戻る','뒤로'))
 if(mode==='pins'){
  body+='<label for="pinInput">'+pins+'</label><textarea id="pinInput" maxlength="4000" placeholder="'+tr4('角色称谓、世界观、保留变量…','Names, lore, reserved variables…','呼称、世界観、予約変数…','호칭, 세계관, 예약 변수…')+'"></textarea><div class="buttons">'+back+button('savePins',save,true)+'</div>'
 }else if(mode==='edit'||!g&&!proposal){
  if(!g){
   body+=button('template',tr4('载入完整制作流程','Load production workflow','制作工程を読み込む','전체 제작 단계 불러오기'))
   if(!S.info.demo&&S.info.version!=='MZ')body+='<label class="liveChoice"><input id="includeLive" type="checkbox">'+tr4('含实机试玩','Include playtest','テストプレイを含む','실기 테스트 포함')+'</label>'
  }
  body+='<label for="objective">'+tr4('制作目标','Objective','制作目標','목표')+'</label><input id="objective" maxlength="240">'+
   '<label for="stages">'+tr4('阶段 · 每行一项','One milestone per line','工程ごとに改行','단계별로 한 줄씩')+'</label><textarea id="stages" rows="6" maxlength="9000" placeholder="'+
   tr4('绘制信使行走图 | draft_character\n建立送信支线 | draft_quest\n核对任务状态 | simulate_events','Design the courier | draft_character\nAdd delivery quest | draft_quest','配達員を描く | draft_character\n配達依頼を作る | draft_quest','배달원 그리기 | draft_character\n배달 퀘스트 만들기 | draft_quest')+'"></textarea>'+
   '<label for="reqLimit">'+tr4('每次运行对话请求上限','Chat requests per run','実行ごとのリクエスト上限','실행당 요청 한도')+'</label><input id="reqLimit" type="number" min="1" max="36" value="'+v.limit+'">'+
   '<small>'+tr4('可在 | 后指定验收工具，用逗号分隔','Optional tools after |, separated by commas','検証ツールは | の後にカンマ区切り','| 뒤에 검증 도구를 쉼표로 구분')+'</small><div class="buttons">'+(g||proposal?back:button('pins',pins))+button('save',save,true)+'</div>'
 }else{
  const plan=g?v:proposal
  body+='<div class="productionGoal"><b>'+esc(g?.objective||proposal.objective)+'</b><small>'+(g?(v.done+' / '+v.stages.length+' · '+planState(g.phase)):tr4('建议','Proposal','提案','제안'))+'</small></div>'
  if(g?.blockedReason)body+='<p>'+esc(g.blockedReason.message)+'</p>'
  body+=plan.stages.map((e,i)=>'<button class="stageRow '+(e.state||'')+'" '+(e.task?'data-stage-task="'+esc(e.task)+'"':'disabled')+'><small>'+String(i+1).padStart(2,'0')+'</small><span>'+esc(e.title)+
   (e.changed?.length?'<code>'+esc(e.changed.join(' · '))+'</code>':e.requires?.length?'<code>'+esc(e.requires.join(' · '))+'</code>':'')+'</span><small>'+esc(planState(e.state||'waiting'))+'</small></button>').join('')
  body+='<div class="buttons">'+button('pins',pins)
  if(g?.phase!=='complete')body+=button('edit',edit)
  if(step?.state==='changed')body+=button('review',tr4('接受当前文件','Accept current files','現在のファイルを承認','현재 파일 수락'))
  if(!g)body+=button('accept',tr4('启用计划','Adopt plan','計画を採用','계획 적용'),true)
  else if(g.phase==='active'){
   body+=button('pause',pause)
   if(step?.state==='next'&&v.next<v.stages.length-1&&S.access.mode==='full'&&v.done===v.next)body+=button('auto',tr4('连续执行','Run remaining','連続実行','연속 실행')+' · ≤'+v.limit)
   if(step&&step.state!=='changed')body+=button('continue',step.state==='other'?planState('other'):tr4('继续制作','Continue','続ける','계속'),true)
   else if(v.done===v.stages.length)body+=button('complete',tr4('结项','Complete','完了','완료'),true)
  }else if(g.phase!=='complete')body+=button('resume',tr4('恢复计划','Resume','再開','재개'),true)
  body+='</div>'

 }
 if(mode==='view'){
  if(v.recent.length)body+='<details><summary>'+tr4('制作记录','History','制作履歴','제작 기록')+'</summary>'+v.recent.map(r=>'<button class="stageRow" data-stage-task="'+esc(r.task)+'"><span>'+esc(r.title)+'<code>'+esc(r.summary)+'</code></span><small>'+esc(uiText(r.delivery))+'</small></button>').join('')+'</details>'
  if(v.past.length)body+='<details><summary>'+tr4('存档','Archive','アーカイブ','보관')+'</summary>'+v.past.map(t=>'<p>'+esc(t.objective)+' · '+t.done+'/'+t.total+'</p>').join('')+'</details>'
  if(g)body+=button('clear',tr4('归档当前计划','Archive plan','計画を保管','계획 보관'))
 }
 popup(body+'</section>')
 modal.scrollTop=0
 if($('objective')){
  const data=g?v:proposal
  $('objective').value=g?.objective||proposal?.objective||''
  $('stages').value=(data?.stages||[]).map(s=>s.title+(s.requires.length?' | '+s.requires.join(', '):'')).join('\n')
 }
 if($('pinInput'))$('pinInput').value=v.pins
 hook('template',async()=>{
  try{
   const r=await post('local',{action:'game_plan',live:!!$('includeLive')?.checked})
   const area=$('stages')
   if(!area)return
   const text=r.stages.map(row=>row.title+' | '+row.requires.join(', ')).join('\n')
   if(area.value.trim()&&area.value!==text){
    if(!confirm(tr4('替换当前阶段列表？','Replace the current milestones?','工程一覧を置き換えますか？','현재 단계 목록을 교체할까요?')))return
   }
   area.value=text;area.rows=9
   if(!$('objective').value)$('objective').value=S.info.title
   $('objective').focus()
  }catch(e){toast(e.message)}
 })
 hook('edit',()=>productionBoard('edit'))
 hook('pins',()=>productionBoard('pins'))
 hook('back',()=>productionBoard())
 hook('savePins',()=>persist('pins',{pins:$('pinInput').value,original:v.pins}))
 hook('accept',()=>persist('create',{...proposal,proposal:proposal.task}))
 hook('save',()=>{
  const stages=$('stages').value.split(/\r?\n/).filter(line=>line.trim()).map(line=>{
   const [title,tools='']=line.split('|')
   return {title:title.trim(),requires:tools.split(/[,，\s]+/).filter(Boolean)}
  })
  persist(g?'edit':'create',{objective:$('objective').value,limit:Number($('reqLimit').value),stages})
 })
 for(const k of ['pause','resume','complete','clear'])hook(k,()=>persist(k))
 for(const el of $('productionPanel').querySelectorAll('[data-stage-task]'))el.onclick=()=>{modal.close();resumeTask(el.dataset.stageTask)}
 hook('review',()=>persist('review',{task:step.task}))
 hook('auto',async()=>{
  if(prompt.value.trim()||uploads.length||busy||S.recovery){toast(tr4('请先处理当前输入或任务','Finish the current input or task first','現在の入力または作業を完了してください','현재 입력이나 작업을 먼저 완료하세요'));return}
  modal.close()
  const {root,sid,access}=S
  let left=v.limit
  for(let i=v.next;i<v.stages.length&&left>0;i++){
   const plan=S?.production,row=plan?.stages[i]
   if(!plan||plan.goal?.id!==g.id||plan.goal.phase!=='active'||plan.next!==i||plan.done!==i||row?.state!=='next'||row.key!==v.stages[i].key)break
   if(S.root!==root||S.sid!==sid||!access.id||S.access?.id!==access.id||busy||prompt.value.trim()||uploads.length||S.recovery||S.conflict)break
   const ok=await send(tr4('继续制作 · ','Continue · ','続き · ','계속 · ')+row.title,{continueStage:true,requestLimit:left})
   if(!ok||!S)break
   const m=S.history.at(-1)
   if(!m?.stage?.passed||m.stage.key!==row.key||m.state!=='已完成'||m.timeline.some(e=>e.type==='steer')||m.changes&&m.delivery!=='已写入')break
   const count=m.timeline.filter(e=>e.type==='requesting'&&!e.kind).length
   if(!count)break
   left-=count
  }
 })
 hook('continue',()=>{
  modal.close()
  if(step.state==='other'){resumeTask(step.task);return}
  const text=tr4('继续制作 · ','Continue · ','続き · ','계속 · ')+step.title
  if(prompt.value.trim()||uploads.length){insert('\n'+text);return}
  send(text,{continueStage:true})
 })
}
$('production').onclick=()=>productionBoard()
