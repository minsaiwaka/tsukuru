'use strict'
// The launch secret alone never authorizes access to an account.
let accountSession='',accountLimit=0,rememberUntil=0,handlingLock=false,lastInput=0
function sessionValue(k,v){
 try{
  if(v===undefined)return sessionStorage.getItem(k)||''
  if(v)sessionStorage.setItem(k,v)
  else sessionStorage.removeItem(k)
 }catch{return ''}
}
function launchSecret(){
 const value=location.hash.slice(1)
 if(value){sessionValue('launch',value);history.replaceState(null,'',location.pathname)}
 return value||sessionValue('launch')
}
const labelsAccount={
 login:['登录','Sign in','ログイン','로그인'],create:['创建本地账户','Create local account','ローカルアカウント作成','로컬 계정 만들기'],
 id:['账户 ID','Account ID','アカウント ID','계정 ID'],password:['密码','Password','パスワード','비밀번호'],
 confirm:['确认密码','Confirm password','パスワードの確認','비밀번호 확인'],length:['至少 15 个字符','15 characters or more','15 文字以上','15자 이상'],
 remember:['在此设备免密登录 7 天','Remember me for 7 days','この端末で7日間ログインを維持','이 기기에서 7일간 로그인 유지'],
 forgot:['忘记密码','Forgot password','パスワードを忘れた場合','비밀번호 찾기'],
 help:['关闭 Tsukuru，在 config 文件夹中运行「重置密码.cmd」。需要账户 ID 和恢复码。','Close Tsukuru and run config/reset.cmd with your ID and recovery code.','Tsukuru を閉じて config/reset.cmd を実行します。ID と復旧コードが必要です。','Tsukuru를 닫고 config/reset.cmd를 실행하세요. ID와 복구 코드가 필요합니다.'],
 match:['两次输入的密码不同。','Passwords do not match.','パスワードが一致しません。','비밀번호가 일치하지 않습니다.'],
 recovery:['保存恢复码','Save your recovery code','復旧コードを保存','복구 코드 보관'],
 recoveryText:['仅显示一次，重置密码时需要。','Shown once. Keep it separately. Without your password or this code the encrypted files cannot be recovered.','表示は一度だけです。パスワードとコードの両方を失うと復旧できません。','한 번만 표시됩니다. 비밀번호와 복구 코드를 모두 잃으면 복구할 수 없습니다.'],
 saved:['已保存，进入工作区','I saved it · Continue','保存して続行','저장 후 계속'],
 lock:['锁定账户','Lock account','ロック','계정 잠금'],profile:['本地账户','Local account','ローカルアカウント','로컬 계정'],
 upload:['更换头像','Upload avatar','画像を選択','사진 업로드'],default:['恢复默认','Use default','初期設定に戻す','기본값 복원'],
 release:['另存为普通文件','Save unencrypted copy','暗号化せず保存','암호화 없이 저장'],
 warning:['保存至 exports 目录。','The copy in exports stays readable after sign-out.','exports のコピーはログアウト後も読めます。','exports의 사본은 로그아웃 후에도 읽을 수 있습니다.'],
 confirmed:['确认另存','Save a copy','保存','사본 저장']
}
const accountText=k=>tr4(...labelsAccount[k])
function loginView(create){
 const t=accountText
 $('loginPage').innerHTML='<form id="loginCard"><img src="/Tsukuru.svg" width="44" height="44" alt=""><h1>Tsukuru</h1><h2>'+t(create?'create':'login')+'</h2>'+
 '<label for="userID">'+t('id')+'</label><input id="userID" required autocomplete="username" maxlength="40" spellcheck="false">'+
 '<label for="pass">'+t('password')+'</label><input type="password" id="pass" required maxlength="512" autocomplete="'+(create?'new-password':'current-password')+'" placeholder="'+(create?t('length'):'')+'">'+
 (create?'<label for="pass2">'+t('confirm')+'</label><input type="password" id="pass2" required maxlength="512" autocomplete="new-password">':'')+
 '<label class="trustDevice"><input id="trustDevice" type="checkbox">'+t('remember')+'</label><small id="loginError" role="alert"></small>'+
 '<button id="enter" class="primary">'+t(create?'create':'login')+'</button><div class="switchAccess"><button type="button" id="swapAccess">'+t(create?'login':'create')+'</button>'+
 (create?'':'<button type="button" id="forgot">'+t('forgot')+'</button>')+'</div><p id="recoveryHelp" hidden>'+t('help')+'</p></form>'
 action('swapAccess',()=>loginView(!create))
 if(!create)action('forgot',()=>{
  $('recoveryHelp').hidden=!$('recoveryHelp').hidden
  if(!$('recoveryHelp').hidden&&window.chrome?.webview)window.chrome.webview.postMessage('config')
 })
 $('userID').focus()
 $('loginCard').onsubmit=async e=>{
  e.preventDefault()
  const pass=$('pass'),trust=$('trustDevice').checked
  if(create&&pass.value!==$('pass2').value){$('loginError').textContent=t('match');return}
  const submit=$('enter')
  submit.disabled=true;$('swapAccess').disabled=true
  try{
   const a=await post(create?'auth/create':'auth/login',{id:$('userID').value,password:pass.value,remember:trust})
   pass.value=''
   if($('pass2'))$('pass2').value=''
   accountSession=a.session
   if(a.recovery){
    $('loginPage').innerHTML='<section id="loginCard"><img src="/Tsukuru.svg" width="40" alt=""><h2>'+t('recovery')+'</h2><p>'+t('recoveryText')+'</p><code id="recoveryValue"></code><button class="primary" id="acknowledge">'+t('saved')+'</button></section>'
    $('recoveryValue').textContent=a.recovery
    action('acknowledge',()=>enterAccount(a,trust))
   }else await enterAccount(a,trust)
  }catch(e){
   if($('loginError')){$('loginError').textContent=uiText(e.message);submit.disabled=false;$('swapAccess').disabled=false;pass.value='';pass.focus()}
  }
 }
}
async function enterAccount(a,trust=false){
 accountSession=a.session||accountSession
 sessionValue('account',accountSession)
 try{
  const info=await post('ping')
  accountLimit=info.until;rememberUntil=info.remember?info.until:0
  const saved=await post('models')
  for(const [kind,c] of Object.entries(saved)){
   if(kind==='chat'){
    provider=c.provider;model=c.model;endpoint=c.endpoint;key=c.key;plain=c.plain;advanced=c.advanced||{};keepChat=true
   }else slots[kind]=c
  }
  S=await post('state')
  render()
  $('loginPage').replaceChildren()
  document.body.classList.remove('locked')
  if(trust&&!rememberUntil)toast('Windows 无法保存免密凭据，当前仅本次登录有效。')
 }catch(e){
  if(!handlingLock){loginView(false);$('loginError').textContent=uiText(e.message)}
 }
}
function exitAccount(){
 if(handlingLock)return
 handlingLock=true;sessionValue('account','');sessionValue('manualLock','1')
 accountSession='';provider=model=key=endpoint='';S=null;draftCache.clear()
 for(const k of Object.keys(slots))delete slots[k]
 document.body.classList.add('locked')
 if(modal.open)modal.close()
 document.body.replaceChildren()
 location.reload()
}
async function lockAccount(){
 try{await post('auth/lock')}finally{exitAccount()}
}
async function bootAccount(){
 accountSession=sessionValue('account')
 try{
  const state=await post('auth/status')
  if(state.active)return enterAccount({})
  const locked=sessionValue('manualLock')
  sessionValue('manualLock','')
  const old=accountSession
  accountSession='';sessionValue('account','')
  if(!locked&&!old&&state.remembered){
   try{return await enterAccount(await post('auth/remember'))}catch{}
  }
  loginView(!state.registered)
 }catch(e){$('loginPage').textContent=e.message}
}
function displayProfile(){
 const t=accountText
 popup('<section id="profile"><div class="identity"><img id="portrait" width="54" height="54" alt=""><div><strong id="displayID"></strong><div><button id="avatarChoose">'+t('upload')+'</button><button id="avatarClear">'+t('default')+'</button></div></div></div>'+
  '<input type="file" id="avatarFile" accept="image/png,image/webp,image/jpeg" hidden><small class="fail" id="avatarError" role="alert"></small>'+
  '<div class="workspaceLinks"><button class="workspaceRow" id="openWork">'+icon('folder')+'work'+icon('chevron')+'</button><button class="workspaceRow" id="openOutput">'+icon('folder')+'output'+icon('chevron')+'</button></div>'+
  '<button id="lockAccount">'+icon('lock')+t('lock')+'</button></section>')
 $('displayID').textContent=S.account.id
 $('portrait').src=S.account.avatar||'/Tsukuru.svg'
 $('avatarClear').hidden=!S.account.avatar
 async function upload(file){
  try{
   if(file&&(!file.size||file.size>1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type)))throw Error('PNG · JPEG · WebP · ≤ 1 MiB')
   const data=file?await readUpload(file):''
   if(file){
    const preview=new Image()
    preview.src='data:'+file.type+';base64,'+data
    try{await preview.decode()}catch{throw Error('PNG · JPEG · WebP')}
   }
   S.account=await post('avatar',{data})
   $('myAvatar').src=S.account.avatar||'/Tsukuru.svg'
   if($('profile'))displayProfile()
  }catch(e){if($('avatarError'))$('avatarError').textContent=e.message}
 }
 action('avatarChoose',()=>$('avatarFile').click())
 $('avatarFile').onchange=e=>{if(e.target.files[0])upload(e.target.files[0])}
 action('avatarClear',()=>upload(null))
 action('openWork',()=>{modal.close();book()})
 action('openOutput',async()=>{
  try{
   const deliveries=await post('deliveries')
   if(!$('profile'))return
   popup('<h2>output</h2><section id="deliveryList">'+(deliveries.map(r=>'<button class="workspaceRow" data-folder="'+esc(r.folder)+'"><span>'+esc(r.title)+'</span><small>'+esc(new Date(r.time).toLocaleString(uiLanguage))+'</small>'+icon('chevron')+'</button>').join('')||'<p>'+tr4('暂无交付文件','No files yet','まだファイルはありません','결과 파일 없음')+'</p>')+'</section>')
  }catch(e){$('avatarError').textContent=e.message}
 })
 action('lockAccount',lockAccount)
}
function releaseCopy(folder){
 const t=accountText
 popup('<h2>'+t('release')+'</h2><p>'+t('warning')+'</p><div class="buttons"><button id="releaseCopy" class="primary">'+t('confirmed')+'</button></div><div id="released"></div>')
 action('releaseCopy',async()=>{
  $('releaseCopy').disabled=true
  try{
   const r=folder?await post('release',{folder}):await post('vault',{exportNotes:true})
   $('released').innerHTML='<div class="folder">'+esc(r.folder)+'</div>'+(folder?'<button id="openCopy">'+uiText('打开导出文件夹')+'</button>':'')
   if(folder)action('openCopy',()=>post('reveal',{folder:r.folder}).catch(e=>toast(e.message)))
  }catch(e){if($('released'))$('released').textContent=e.message}
 })
}
for(const event of ['pointerdown','keydown','wheel'])document.addEventListener(event,()=>{lastInput=Date.now()},{passive:true})
let checked=0
setInterval(async()=>{
 if(!S||handlingLock)return
 if(Date.now()>=accountLimit)return exitAccount()
 try{
  const interactive=lastInput>checked
  checked=Date.now()
  await post(interactive?'activity':'ping')
 }catch{exitAccount()}
},8000)
document.addEventListener('visibilitychange',()=>{
 if(S&&!document.hidden)post('ping').catch(exitAccount)
})
