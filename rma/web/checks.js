'use strict'
// All reports are read-only. Moving a finding to the composer is a separate action.
function checks(initial='audit',seed={}){
 const t=tr4
 const tabs={
  audit:t('体检','Audit','点検','점검'),search:t('查找','Find','検索','검색'),
  review_events:t('事件','Events','イベント','이벤트'),review_layers:t('图层','Layers','レイヤー','레이어'),
  route:t('路线','Route','経路','경로'),references:t('引用','References','参照','참조'),
  ...(['MV','MZ'].includes(S.info.version)?{growth_scenario:t('数值','Balance','数値','수치')}:{})
 }
 const mapList=S.info.maps.map(m=>[m.id,'#'+m.id+'  '+m.name])
 const games=S.info.version
 const direction={2:'↓',4:'←',6:'→',8:'↑'}
 const label={
  shadowed_page:t('后页覆盖','Shadowed page','後のページが優先','뒤 페이지 우선'),
  autorun_loop:t('自动执行可能循环','Possible autorun loop','自動実行のループ候補','자동 실행 반복 가능'),
  parallel_no_wait:t('并行页未发现等待','No wait in parallel page','並列処理にウェイトなし','병렬 처리 대기 없음'),
  invalid_transfer:t('传送目标无效','Invalid transfer','無効な移動先','이동 대상 오류'),
  event_overlap:t('同格阻挡事件','Overlapping blockers','通行不可イベント重複','차단 이벤트 중복'),
  unknown_tile:t('图块标记缺失','Missing tile flags','タイル設定なし','타일 설정 누락'),
  shadow_range:t('阴影值越界','Invalid shadow','影の値が範囲外','그림자 범위 초과'),
  region_range:t('区域值越界','Invalid region','リージョン範囲外','영역 범위 초과'),
  blocked_origin:t('起点受阻','Blocked origin','開始地点が通行不可','시작 지점 차단'),
  unreachable_touch:t('初始状态无法步行到达','Unreachable on foot at start','初期状態で徒歩到達不可','초기 도보 접근 불가')
 }
 const field=(id,name,html)=>'<label><span>'+name+'</span>'+html.replace('<input','<input id="'+id+'"').replace('<select','<select id="'+id+'"')+'</label>'
 const select=(id,name,values,value)=>field(id,name,'<select>'+values.map(([key,label])=>'<option value="'+esc(key)+'" '+(key===value?'selected':'')+'>'+esc(label)+'</option>').join('')+'</select>')
 const number=(id,name,value='',required=false)=>field(id,name,'<input type="number" min="1" max="99999999" value="'+value+'" '+(required?'required':'')+'>')
 const metrics=items=>'<div class="qcMetrics">'+items.map(([name,value])=>'<div><small>'+esc(name)+'</small><b>'+esc(value??'—')+'</b></div>').join('')+'</div>'
 const table=(columns,rows)=>'<div class="qcTable"><table class="cellTable"><thead><tr>'+columns.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(line=>'<tr>'+line.map(x=>'<td>'+esc(x??'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
 const coord=r=>[r.mapId?'M'+r.mapId:'',r.eventId?'E'+r.eventId:'',r.commonId||r.commonEventId?'CE'+(r.commonId||r.commonEventId):'',r.page?'P'+r.page:'',r.line?'#'+r.line:'',r.recordId?'ID '+r.recordId:'',r.x!=null?'('+r.x+', '+r.y+')':''].filter(Boolean).join(' · ')
 const go=t('运行','Run','実行','실행')
 let tab=initial,seq=0,mapId=seed.mapId||S.view.id,report=null,context=''
 popup('<section id="checks"><div class="qcHead"><h2>'+t('工程检查','Project checks','プロジェクト点検','프로젝트 검사')+'</h2><small>'+esc(S.info.title)+' · '+esc(games)+'</small></div>'+
 '<nav>'+Object.entries(tabs).map(([k,v])=>'<button data-check="'+k+'">'+v+'</button>').join('')+'</nav>'+
 '<form id="qcFields"></form><div id="qcReport" aria-live="polite"></div><footer id="qcFoot" hidden><button id="qcSave">'+t('导出报告','Export JSON','JSON 保存','JSON 저장')+'</button><button id="qcAsk" class="primary">'+t('加入对话','Add to chat','会話に追加','대화에 추가')+'</button></footer></section>')
 const form=$('qcFields'),out=$('qcReport'),foot=$('qcFoot')
 const item=(name,detail='')=>'<div class="qcRow"><span>'+esc(name)+'</span><code>'+esc(detail)+'</code></div>'
 const attrs=t('通行区域','Reachable tiles','到達可能マス','이동 가능 칸')
 function issues(r){
  const rows=r.issues.map(i=>item((label[i.code]||i.code)+(i.byPage?' → P'+i.byPage:'')+(i.target?' → '+coord(i.target):'')+(i.events?' · E'+i.events.join(', E'):''),
   [coord(i),i.layer!=null?'L'+i.layer+' · #'+i.tile:''].filter(Boolean).join(' · ')))
  return rows.join('')||'<p class="qcOk">'+t('未发现异常','No issues found','問題は見つかりません','문제 없음')+'</p>'
 }
 function renderResult(r){
  const total=t('待核查','Findings','要確認','확인 필요')
  if(tab==='audit'){
   const a=r.audit,s=r.sprites,p=r.plugins
   const rows=[...a.issues,...a.notes,...s.issues.map(i=>i.file+' · '+i.error),...(p?.issues||[])]
   return metrics([[t('地图','Maps','マップ','맵'),a.maps],[t('事件页','Pages','ページ','페이지'),a.pages],[t('错误','Errors','エラー','오류'),a.errors],[t('提醒','Warnings','警告','경고'),a.warnings]])+
   item(t('行走图','Sprites','歩行画像','캐릭터'),s.count+' · '+total+' '+s.issueCount)+(p?item(t('启用插件','Active plugins','有効プラグイン','활성 플러그인'),p.enabled?.length??'—'):'')+
   (p?.note&&!S.info.demo?'<small>'+esc(p.note)+'</small>':'')+rows.map(v=>item(v)).join('')
  }
  if(tab==='review_events')return metrics([[tabs.review_events,r.events],[t('事件页','Pages','ページ','페이지'),r.pages],[total,r.count]])+issues(r)
  if(tab==='review_layers')return metrics([[attrs,r.reachable],[t('全阻挡','Blocked','通行不可','이동 불가'),r.blocked],[t('未知','Unknown','不明','알 수 없음'),r.unknown],[total,r.count]])+
   table([tabs.review_layers,t('非空格','Filled','配置済み','배치된 칸'),t('图块种类','Tile types','タイル種類','타일 종류')],r.layers.map(l=>['L'+l.layer,l.filled,l.distinct]))+
   (Object.keys(r.regions).length?item(t('区域','Regions','リージョン','영역'),Object.entries(r.regions).map(([k,n])=>'#'+k+' × '+n).join(' · ')):'')+
   '<small>'+t('初始状态 · 单图步行','Initial state · single map on foot','初期状態・同一マップの徒歩移動','초기 상태 · 단일 맵 도보 이동')+'</small>'+issues(r)
  if(tab==='search'||tab==='references'){
   return '<p class="qcCount">'+r.count+' '+t('条结果','matches','件','건')+'</p>'+(r.matches||r.rows).map(x=>{
    const location=coord(x)
    const code=esc(location||x.kind||'')
    return '<div class="qcRow"><span>'+esc(x.text??[x.mode,x.reason].join(' · '))+'</span>'+(x.mapId&&x.eventId?'<button data-to="'+x.mapId+'" data-event="'+x.eventId+'">'+code+' ↗</button>':'<code>'+code+'</code>')+'</div>'
   }).join('')
  }
  if(tab==='route'){
   const name={front:t('面前确认','Interact in front','正面で決定','앞에서 확인'),counter:t('隔柜台确认','Across counter','カウンター越し','카운터 너머'),here:t('原地确认','Confirm here','その場で決定','제자리 확인')}
   const lines=(r.steps||[]).map(step=>{
    const a=step.route?.at
    return item(coord(step),name[step.action]||step.action)+(step.route?.legs||[]).map(leg=>item('M'+leg.mapId+' ('+leg.from.join(', ')+') → ('+leg.to.join(', ')+')',leg.directions.map(m=>direction[m.d]+'×'+m.count).join('  '))).join('')+
     (a?item(t('触发站位','Interaction tile','起動位置','상호작용 위치'),coord(a)+' '+direction[a.d]):'')
   }).join('')
   return '<p>'+t('新游戏 · 静态推演','New Game · static simulation','ニューゲーム・静的検証','새 게임 · 정적 시뮬레이션')+'</p>'+lines+(r.stop?item(r.stop):'')+(r.risks||[]).map(v=>item(v)).join('')
  }
  const m=r.model
  return (m?'<small>'+esc(m.enemy)+' · '+t('基础伤害估算，不含装备、技能和插件','Base damage estimate without gear, skills or plugins','装備・スキル・プラグインを除く推定値','장비, 기술, 플러그인 제외 기본 피해 추정')+' · ATK × '+m.attackFactor+' − DEF × '+m.defenseFactor+'</small>'+
   metrics([['EXP',m.exp],['G',m.gold],...(m.price?[[t('购买所需战斗','Battles to buy','購入までの戦闘数','구매까지 전투 횟수'),m.battlesToBuy]]:[])]):'')+
   r.classes.map(c=>'<h3>#'+c.classId+' '+esc(c.name)+'</h3>'+table(['Lv','HP','MP','ATK','DEF','MAT','MDF','AGI','LUK',...(m?[t('击倒所需命中','Hits to win','撃破打数','처치 타수'),t('承伤至倒下','Hits to fall','戦闘不能打数','피격 타수')]:[])],c.levels.map(l=>[l.level,...Object.values(l.stats),...(m?[l.outgoing.hits??'∞',l.incoming.hits??'∞']:[])]))).join('')+
   r.declines.map(x=>item('#'+x.classId+' · '+x.param.toUpperCase()+' · Lv '+x.level,x.before+' → '+x.after)).join('')
 }
 async function run(offset=0){
  const ticket=++seq
  foot.hidden=true
  out.textContent='…'
  try{
   const args={action:tab,offset}
   if($('qcMap'))args.mapId=mapId=Number($('qcMap').value)
   if(tab==='search')args.query=$('qcQuery').value.trim()
   if(tab==='references'){args.id=Number($('qcId').value);args.kind=$('qcKind').value}
   if(tab==='route'){
    if(!$('qcEvent').value){out.textContent=t('本图没有事件','No events on this map','イベントなし','이벤트 없음');return}
    args.eventId=Number($('qcEvent').value)
   }
   if(tab==='growth_scenario'){
    for(const k of ['classId','enemyId','price'])if($('qc'+k).value)args[k]=Number($('qc'+k).value)
    args.levels=$('qcLevels').value.trim().split(/[,，\s]+/).map(Number)
   }
   const r=await post('local',args)
   if(ticket!==seq||!out.isConnected)return
   report={project:S.info.title,engine:games,revision:S.rev,args,result:r}
   const details=renderResult(r)
   out.innerHTML=details+((offset||r.next)?'<div class="buttons">'+(offset?'<button id="qcPrev">'+t('上一页','Previous','前へ','이전')+'</button>':'')+(r.next?'<button id="qcNext">'+t('下一页','Next','次へ','다음')+'</button>':'')+'</div>':'')
   out.scrollTop=0
   if($('qcNext'))$('qcNext').onclick=()=>run(r.next)
   if($('qcPrev'))$('qcPrev').onclick=()=>run(Math.max(0,offset-(tab==='growth_scenario'?12:tab==='references'?60:40)))
   context=t('请复核','Review','確認してください','검토 요청')+' · '+tabs[tab]+' · '+JSON.stringify(args)+'\n'+out.innerText.slice(0,1600)
   foot.hidden=false
  }catch(e){if(ticket===seq)out.textContent=e.message}
 }
 async function draw(){
  const current=++seq
  foot.hidden=true
  out.textContent=''
  for(const b of $('checks').querySelectorAll('[data-check]'))b.setAttribute('aria-pressed',String(tab===b.dataset.check))
  const byMap=['route','review_events','review_layers'].includes(tab)
  let html=byMap?select('qcMap',t('地图','Map','マップ','맵'),mapList,mapId):''
  if(tab==='search')html=field('qcQuery',t('事件、对白、数据库','Events, dialogue, records','イベント・会話・データ','이벤트, 대사, 데이터'),'<input type="search" required maxlength="160" autocomplete="off">')
  if(tab==='route')html+=select('qcEvent',tabs.review_events,[])
  if(tab==='references')html=select('qcKind',t('类型','Type','種類','종류'),['switch','variable','common','actor','class','map'].map((k,i)=>[k,t('开关 变量 公共事件 角色 职业 地图','Switch Variable Common Actor Class Map','スイッチ 変数 コモン アクター 職業 マップ','스위치 변수 공통 배우 직업 맵').split(' ')[i]]))+number('qcId','ID',1,true)
  if(tab==='growth_scenario'){
   html=field('qcLevels',t('等级','Levels','レベル','레벨'),'<input value="1, 5, 10, 20, 50, 99" required>')+number('qcclassId',t('职业 ID','Class ID','職業 ID','직업 ID'))+number('qcenemyId',t('敌人 ID','Enemy ID','敵 ID','적 ID'))+number('qcprice',t('目标价格','Price','価格','가격'))
  }
  form.innerHTML=html?html+'<button type="submit">'+go+'</button>':''
  if(tab==='search'){$('qcQuery').value=seed.query||'';$('qcQuery').focus();if(!seed.query)return}
  if(byMap)$('qcMap').onchange=()=>{mapId=Number($('qcMap').value);seed={};draw()}
  if(tab==='route'){
   let events=S.view.events
   if(mapId!==S.view.id){
    events=[]
    let offset=0
    do{
     const data=await post('local',{action:'map',mapId,offset})
     if(seq!==current)return
     events.push(...data.events)
     offset=data.nextOffset
    }while(offset!=null)
   }
   for(const e of events)$('qcEvent').add(new Option('#'+e.id+' '+e.name,e.id,false,e.id===seed.eventId))
   $('qcEvent').onchange=()=>run()
  }
  await run()
 }
 form.onsubmit=e=>{e.preventDefault();run()}
 const open=()=>draw().catch(e=>{out.textContent=e.message})
 for(const b of $('checks').querySelectorAll('[data-check]'))b.onclick=()=>{tab=b.dataset.check;open()}
 out.onclick=e=>{
  const b=e.target.closest('[data-to]')
  if(b){mapId=Number(b.dataset.to);seed={eventId:Number(b.dataset.event)};tab='route';open()}
 }
 $('qcAsk').onclick=()=>{modal.close();insert((prompt.value?'\n':'')+context+'\n')}
 $('qcSave').onclick=()=>{
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}))
  link.download='Tsukuru-'+tab+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000)
 }
 open()
}
action('checkProject',()=>checks())
