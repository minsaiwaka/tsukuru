'use strict'
// Service keys only exist in this page. The selected provider is part of the capability, never inferred from the task.
const slots={},confirmed=new Set()
const kindsUI=['chat','vision','image','asr','tts','embedding']
const tr4=(zh,en,ja,ko)=>[zh,en,ja,ko][locales.indexOf(uiLanguage)]
function serviceName(k){
 return {
  chat:tr4('对话','Chat','チャット','대화'),vision:tr4('画面分析','Vision','画像解析','화면 분석'),
  image:tr4('图片生成','Image','画像生成','이미지 생성'),asr:tr4('对白转写','ASR','文字起こし','대사 전사'),
  tts:tr4('角色配音','TTS','音声合成','캐릭터 음성'),embedding:tr4('语义检索','Embedding','意味検索','의미 검색')
 }[k]
}
function activeSlots(){
 return Object.fromEntries(Object.entries(slots).filter(([k,v])=>v.agent&&(v.root===undefined||v.root===S.root)))
}
function selectedService(k){
 if(k==='chat')return provider?{provider,model,key,endpoint,plain,advanced,keep:keepChat}:null
 return slots[k]&&(slots[k].root===undefined||slots[k].root===S.root)?slots[k]:null
}
function recordSuccess(cfg){
 confirmed.add(JSON.stringify([cfg.kind||'chat',cfg.provider,cfg.model,cfg.endpoint]))
}
function modelSettings(initial='chat',after){
 if(!kindsUI.includes(initial))initial='chat'
 const configured=tr4('已配置','Configured','設定済み','설정됨')
 const verified=tr4('调用成功','Succeeded','呼び出し成功','호출 성공')
 const providerLabel=tr4('提供方','Provider','提供元','제공사')
 const providerName=id=>S.providers[id].name
 popup('<section id="modelDesk"><div class="deskTitle"><h2>'+uiText('模型设置')+'</h2></div>'+
 '<div id="kindstrip">'+kindsUI.map(k=>'<button data-kind="'+k+'">'+serviceName(k)+'</button>').join('')+'</div>'+
 '<div class="deskGrid"><div class="providerNav"><label for="mode">'+providerLabel+'</label><select id="mode" size="10"></select></div>'+
 '<section class="apiForm"><div class="serviceHeading"><strong id="currentProvider"></strong><small id="serviceState"></small></div>'+
 '<div id="protocolBox"><label for="protocol">'+tr4('接口协议','Protocol','プロトコル','프로토콜')+'</label><select id="protocol"><option value="openai">Chat Completions</option><option value="responses">Responses</option></select></div>'+
 '<div id="modelBox"><label for="modelId">'+'Model ID'+'</label><input id="modelId" placeholder="'+uiText('填写服务商提供的模型或部署 ID')+'" autocomplete="off" spellcheck="false" maxlength="180"></div>'+
 '<div id="endpointBox"><label for="endpoint">'+uiText('请求地址')+'</label><input id="endpoint" autocomplete="off" spellcheck="false"></div>'+
 '<div id="speakerBox"><label for="speaker">'+'Voice ID'+'</label><input id="speaker" autocomplete="off"></div>'+
 '<div id="auth"><label for="key">API Key</label><input id="key" type="password" autocomplete="off"></div>'+
 '<label id="plainBox"><input type="checkbox" id="plain"> '+uiText('纯对话 · 关闭工具调用')+'</label>'+
 '<label id="agentBox"><input type="checkbox" id="agentOK"> '+tr4('允许对话 Agent 调用','Allow in agent chats','チャットで使用を許可','대화 중 에이전트 호출 허용')+'</label>'+
 '<select id="agentScope" aria-label="'+tr4('笔记范围','Note scope','ノートの範囲','노트 범위')+'" hidden></select>'+
 '<details id="advanced"><summary>'+tr4('高级参数','Advanced parameters','詳細パラメーター','고급 매개변수')+'</summary>'+
 '<div id="sampling"><label>Temperature<input id="temperature" type="number" min="0" max="2" step="any"></label><label>Top P<input id="topP" type="number" min="0" max="1" step="any"></label><label>Max Tokens<input id="maxOutput" type="number" min="1" step="1"></label></div>'+
 '<label for="extraJSON">JSON</label><textarea id="extraJSON" spellcheck="false" maxlength="8000" placeholder="{}"></textarea></details>'+
 '<label id="keepBox"><input type="checkbox" id="keepModel">'+tr4('在本地账户加密保存配置和密钥','Encrypt settings and key in this account','設定とキーをアカウントに暗号化して保存','계정에 설정과 키 암호화 저장')+'</label>'+
 '<p id="modelHint"></p><p id="modelError" class="fail"></p><div class="buttons"><button id="disableSlot">'+tr4('移除配置','Remove','解除','설정 지우기')+'</button><button id="set" class="primary">'+uiText('使用此 API')+'</button></div></section></div></section>')
 let kind,config
 const m=$('mode'),scope=$('agentScope')
 let seq=0
 function updateScope(){
  const n=++seq
  scope.hidden=kind!=='embedding'||!$('agentOK').checked
  if(scope.hidden)return
  scope.disabled=true
  scope.replaceChildren()
  const folder=selectedService('embedding')?.folder||''
  post('vault').then(r=>{
   if(!scope.isConnected||n!==seq)return
   scope.add(new Option(tr4('整个知识库','All notes','すべて','전체 노트'),''))
   r.folders.forEach(v=>scope.add(new Option(v,v)))
   if(folder)scope.value=folder
   scope.disabled=false
  }).catch(e=>{if(scope.isConnected&&n===seq)$('modelError').textContent=e.message})
 }
 $('agentOK').onchange=updateScope
 const protocol=$('protocol')
 function choose(k,id){
  kind=k
  const v=selectedService(k)
  const candidates=Object.entries(S.providers).filter(([id,r])=>id!=='responses'&&r.features[k])
  m.replaceChildren(...candidates.map(([id])=>new Option(providerName(id),id)))
  const target=id||v?.provider||(S.providers[provider]?.features[k]?provider:candidates[0][0])
  m.value=target==='responses'?'openai':target
  for(const b of $('kindstrip').children){
   b.classList.toggle('selected',b.dataset.kind===kind)
   b.setAttribute('aria-pressed',String(b.dataset.kind===kind))
  }
  m.onchange(target)
 }
 const route=()=>m.value==='openai'&&!$('protocolBox').hidden?protocol.value:m.value
 m.onchange=target=>{
  $('protocolBox').hidden=m.value!=='openai'||!['chat','vision'].includes(kind)
  protocol.value=(target==='responses'||typeof target!=='string'&&selectedService(kind)?.provider==='responses')?'responses':'openai'
  fill()
 }
 protocol.onchange=fill
 function fill(){
  const id=route(),r=S.providers[id]
  config=r.features[kind]
  const old=selectedService(kind),same=old?.provider===id
  const useEnv=id==='deepseek'&&S.hasKey
  $('endpointBox').hidden=id==='deepseek'||kind==='chat'&&id==='local'
  $('endpoint').value=same&&old.endpoint?old.endpoint:id==='compatible'?'':config.endpoint
  $('modelBox').hidden=config.requiresModel===false
  $('modelId').value=same?old.model:''
  $('keepModel').checked=!!(same&&old.keep)
  $('sampling').hidden=!['chat','vision'].includes(kind)
  const a=same?old.advanced||{}:{}
  for(const field of ['temperature','topP','maxOutput'])$(field).value=a[field]??''
  $('extraJSON').value=a.extra?JSON.stringify(a.extra,null,2):''
  $('advanced').open=false
  $('currentProvider').textContent=providerName(m.value)
  $('serviceState').textContent=!same?'':confirmed.has(JSON.stringify([kind,id,old.model,old.endpoint]))?verified:configured
  $('key').value=same?old.key||'':''
  $('key').placeholder=useEnv?uiText('已从环境变量读取'):id==='local'?uiText('可留空'):uiText('仅限当前窗口')
  $('speakerBox').hidden=kind!=='tts'
  $('speaker').value=same?old.voice||'':''
  $('plainBox').hidden=kind!=='chat'||config.format!=='chat'
  $('plain').checked=!!(same&&old.plain)
  $('agentBox').hidden=['chat','asr'].includes(kind)
  $('agentOK').checked=!!(same&&old.agent)
  updateScope()
  $('disableSlot').hidden=!same
  $('modelHint').textContent=kind==='embedding'?tr4('索引会发送所选项目笔记。','Indexing sends selected notes.','選択したノートが送信されます。','선택한 노트가 전송됩니다.'):''
  $('modelError').textContent=''
 }
 $('modelDesk').querySelector('.apiForm').oninput=()=>{$('serviceState').textContent='';$('modelError').textContent=''}
 $('endpoint').oninput=()=>{$('key').value=''}
 $('modelDesk').onclick=e=>{
  const b=e.target.closest('button')
  if(b?.dataset.kind)choose(b.dataset.kind)
 }
 action('disableSlot',async()=>{
  try{await post('models',{kind})}catch(e){$('modelError').textContent=e.message;return}
  if(kind==='chat'){
   provider=key=model=endpoint='';plain=false;advanced={};keepChat=false;$('providerText').textContent=uiText('接入模型')
  }else delete slots[kind]
  $('key').value='';modal.close()
 })
 action('set',async()=>{
  const id=route(),addr=$('endpointBox').hidden?'':$('endpoint').value.trim()
  const token=$('key').value.trim(),modelName=$('modelBox').hidden?'':$('modelId').value.trim()
  const fail=s=>{$('modelError').textContent=uiText(s)}
  if(!$('modelBox').hidden&&!modelName){$('modelId').focus();return fail('请填写模型 ID。')}
  if(!$('endpointBox').hidden&&!addr)return fail('请填写请求地址。')
  let local=id==='local'
  if(addr){
   let u
   try{u=new URL(addr)}catch{return fail('请填写请求地址。')}
   local=['localhost','127.0.0.1','[::1]'].includes(u.hostname)
   if((id==='local'&&!local)||!['https:','http:'].includes(u.protocol)||u.username||u.password||u.hash||(!local&&u.protocol!=='https:')||kind!=='chat'&&u.search)return fail('HTTPS · '+uiText('请填写请求地址。'))
  }
  if(!local&&!token&&!(id==='deepseek'&&S.hasKey))return fail('请填写 API Key。')
  if(kind==='tts'&&!$('speaker').value.trim())return fail('Voice ID')
  if(!scope.hidden&&(scope.disabled||scope.selectedIndex<0))return fail(tr4('请选择笔记范围。','Select the note scope.','範囲を選択してください。','노트 범위를 선택하세요.'))
  const params={},keep=$('keepModel').checked
  if(!$('sampling').hidden)for(const field of ['temperature','topP','maxOutput']){
   const input=$(field)
   if(!input.validity.valid){$('advanced').open=true;input.reportValidity();return}
   if(input.value!=='')params[field]=input.valueAsNumber
  }
  const raw=$('extraJSON').value.trim()
  if(raw)try{
   const value=JSON.parse(raw)
   if(!value||typeof value!=='object'||Array.isArray(value))throw Error()
   params.extra=value
  }catch{
   $('advanced').open=true;$('extraJSON').focus()
   return fail(tr4('请填写有效的 JSON 对象。','Enter a valid JSON object.','JSON オブジェクトを指定してください。','올바른 JSON 객체를 입력하세요.'))
  }
  const cfg={kind,provider:id,endpoint:addr,model:modelName,key:token,advanced:params,keep}
  if(kind==='chat')cfg.plain=$('plain').checked
  else Object.assign(cfg,{voice:kind==='tts'?$('speaker').value.trim():undefined,
    folder:scope.hidden?'':scope.value,agent:!$('agentBox').hidden&&$('agentOK').checked,root:kind==='embedding'?S.root:undefined})
  const submit=$('set'),desk=$('modelDesk')
  submit.disabled=true;desk.inert=true
  try{await post('models',{kind,config:cfg,keep})}
  catch(e){return fail(e.message)}
  finally{submit.disabled=false;desk.inert=false}
  if(!desk.isConnected)return
  if(kind==='chat'){
   provider=id;endpoint=addr;key=token;plain=cfg.plain;model=modelName;advanced=params;keepChat=keep
   $('providerText').textContent=model+(plain?uiText(' · 对话'):'')
  }else slots[kind]=cfg
  confirmed.delete(JSON.stringify([kind,id,modelName,addr]))
  $('key').value='';modal.close();$('toast').hidden=true
  if(after&&initial===kind)after()
  else prompt.focus()
 })
 choose(initial)
 const narrow=matchMedia('(max-width:700px)')
 const fitProvider=()=>{m.size=narrow.matches?1:10}
 fitProvider()
 narrow.addEventListener('change',fitProvider)
 modal.addEventListener('close',()=>narrow.removeEventListener('change',fitProvider),{once:true})
}

function readUpload(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader()
  reader.onload=()=>resolve(reader.result.split(',')[1])
  reader.onerror=()=>reject(reader.error)
  reader.readAsDataURL(file)
 })
}
function openMedia(initial='vision',file,drafts={}){
 if(busy)return toast(uiText('请等当前任务完成或点击停止。'))
 if(S.recovery)return toast(uiText('请先继续或结束上一次任务。'))
 const k=initial,service=selectedService(k),cfg=tr4('配置模型','Configure','設定','설정')
 const load=k==='vision'||k==='asr',asset=k==='image'||k==='tts'
 const labels={
  vision:tr4('检查这张试玩截图中的界面、文字和地图问题。','Check the UI, text and map in this screenshot.','画面のUI、テキスト、マップを確認してください。','이 화면의 UI, 텍스트와 맵을 확인하세요.'),
  image:tr4('描述需要的原创图片','Describe the original picture','作成する画像の説明','만들 이미지 설명'),
  tts:tr4('输入要朗读的角色对白','Enter spoken dialogue','読み上げるセリフ','읽을 대사를 입력하세요'),
  embedding:tr4('从项目笔记查找…','Search project notes…','プロジェクトノートを検索…','프로젝트 노트 검색…')
 }
 const placeholder=tr4('素材名称','Asset name','素材名','소재 이름')
 const assetDir=k==='image'?'img/pictures/':'audio/se/'
 const hint=k==='vision'?'PNG · JPEG · WebP': 'WAV · OGG · MP3 · M4A · FLAC · WebM'
 const draft=drafts[k]||{}
 let chosen=file||draft.file
 popup('<section id="mediaPanel"><h2>RPG Maker · '+$('mediaLabel').textContent+'</h2><div id="mediaBar">'+kindsUI.slice(1).map(x=>'<button data-media="'+x+'" class="'+(x===k?'selected':'')+'">'+serviceName(x)+'</button>').join('')+'</div>'+
  (load?'<label for="uploadFile">'+hint+' · 12 MB</label><input id="uploadFile" type="file" accept="'+(k==='vision'?'image/png,image/jpeg,image/webp':'.wav,.ogg,.mp3,.m4a,.flac,.webm')+'">':'')+
  (k==='embedding'?'<label for="mediaFolder">'+tr4('检索范围 · 所选笔记将发送至向量接口','Scope · selected notes go to the embedding API','検索範囲 · 選択ノートを埋め込みAPIへ送信','검색 범위 · 선택한 노트를 임베딩 API로 전송')+'</label><select id="mediaFolder" disabled></select>':'')+
  (asset?'<label for="assetName">'+placeholder+' · '+assetDir+(k==='image'?'*.png':'*.ogg + *.m4a')+'</label><input id="assetName" autocomplete="off" maxlength="64" placeholder="'+(k==='image'?'Town_01':'Voice_01')+'">':'')+
  (k==='asr'?'':'<textarea id="mediaText" maxlength="10000" placeholder="'+labels[k]+'"></textarea>')+
  (k==='tts'?'<small>'+tr4('AI 合成语音 · 仅限对白','AI voice · speech only','AI 音声 · セリフのみ','AI 합성 음성 · 대사만')+'</small>':'')+
  '<p class="fail" id="mediaError"></p><div class="buttons"><button id="editService">'+icon('settings')+esc(service?(service.model||S.providers[service.provider].name)+(service.voice?' · '+service.voice:''):cfg)+'</button><button class="primary" id="submitMedia">'+(service?serviceName(k):cfg)+'</button></div></section>')
 const panel=$('mediaPanel')
 if(k==='vision'){
  $('submitMedia').insertAdjacentHTML('beforebegin','<button id="makeSprite">'+tr4('制作行走图','Create sprite','歩行グラを作成','보행 시트 제작')+'</button>')
  action('makeSprite',async()=>{
   if(!service)return configure()
   if(!provider||plain){preserve();modelSettings('chat',()=>openMedia(k,null,drafts));return}
   if(!chosen?.size||chosen.size>12*1024*1024)return error(hint+' · ≤ 12 MB')
   const btn=$('makeSprite');btn.disabled=true
   try{
    const upload=await readUpload(chosen)
    if(!panel.isConnected||!modal.open)return
    const text=tr4('根据参考图制作四方向像素行走图','Create a four-direction pixel character sheet from the reference','画像から四方向の歩行グラを作成','참고 이미지로 4방향 보행 시트 제작')
    const detail=$('mediaText').value.trim()
    modal.close()
    await send(text+(detail&&detail!==labels.vision?'。'+detail:''),{reference:{...service,upload}})
   }catch(e){error(e.message)}finally{btn.disabled=false}
  })
 }
 const error=message=>{if(panel.isConnected)$('mediaError').textContent=message}
 if(!service)$('editService').hidden=true
 if(load){
  if(chosen){
   const transfer=new DataTransfer()
   transfer.items.add(chosen)
   $('uploadFile').files=transfer.files
  }
  $('uploadFile').onchange=e=>{chosen=e.target.files[0]}
 }
 if(asset)$('assetName').value=draft.name||''
 if($('mediaText'))$('mediaText').value=draft.text??(k==='vision'?prompt.value.trim()||labels.vision:'')
 if(k==='embedding'){
  const f=$('mediaFolder')
  post('vault').then(r=>{
   if(!f.isConnected)return
   f.innerHTML='<option value="">'+tr4('整个知识库','All notes','すべて','전체 노트')+'</option>'+r.folders.map(n=>'<option>'+esc(n)+'</option>').join('')
   const preferred=draft.folder??service?.folder??''
   if(preferred)f.value=preferred
   f.disabled=false
  }).catch(e=>error(e.message))
 }
 function preserve(){
  drafts[k]={file:chosen,name:$('assetName')?.value,text:$('mediaText')?.value,folder:$('mediaFolder')?.value}
 }
 $('mediaBar').onclick=e=>{const next=e.target.dataset.media;if(next){preserve();openMedia(next,null,drafts)}}
 function configure(){preserve();modelSettings(k,()=>openMedia(k,null,drafts))}
 action('editService',configure)
 action('submitMedia',async()=>{
  if(!service)return configure()
  if(load&&(!chosen?.size||chosen.size>12*1024*1024))return error(hint+' · ≤ 12 MB')
  if(k==='embedding'&&($('mediaFolder').disabled||$('mediaFolder').selectedIndex<0))return $('mediaFolder').focus()
  const text=k==='asr'?serviceName(k)+' · '+chosen.name:$('mediaText').value.trim()
  const name=$('assetName')?.value.trim()
  if(!text)return $('mediaText').focus()
  if(asset&&!name)return $('assetName').focus()
  const btn=$('submitMedia')
  btn.disabled=true
  try{
   const upload=load?await readUpload(chosen):undefined
   if(!panel.isConnected||!modal.open)return
   const media={...service,agent:false,upload,filename:chosen?.name,name,folder:$('mediaFolder')?.value}
   modal.close()
   await send(text,{media})
  }catch(e){error(e.message)}finally{btn.disabled=false}
 })
}