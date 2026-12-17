"""Windows end-to-end test. Uses loopback fixtures only, with real FFmpeg, Chrome and a disposable copy."""
import base64,http.server,io,json,os,shutil,subprocess,tempfile,threading,wave,zlib,struct,sys
from playwright.sync_api import sync_playwright,expect
from pathlib import Path
out=Path.cwd()/'work'
out.mkdir(exist_ok=True)
src=Path(__file__).resolve().parents[1]
def chunk(kind,b):
 return struct.pack('>I',len(b))+kind+b+struct.pack('>I',zlib.crc32(kind+b))
png=(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>2I5B',2,2,8,6,0,0,0))
     +chunk(b'IDAT',zlib.compress((b'\x00\x50\x68\x86\xff\xce\xae\x6a\xff')*2))+chunk(b'IEND',b''))
wav=io.BytesIO()
with wave.open(wav,'wb') as w:
 w.setparams((1,2,16000,0,'NONE','none'))
 w.writeframes(b'\0'*8000)
speech=wav.getvalue()
calls=[]
issues=[]
class Service(http.server.BaseHTTPRequestHandler):
 def do_POST(self):
  try:
   raw=self.rfile.read(int(self.headers['Content-Length']))
   auth=self.headers.get('Authorization')
   mime='application/json'
   data={} if b'Content-Disposition: form-data' in raw else json.loads(raw)
   if self.path=='/v1/audio/transcriptions':
    assert b'RIFF' in raw and b'dialogue.wav' in raw
    role='asr';response={'text':'转写测试通过'}
   elif self.path=='/v1/audio/speech':
    assert data['voice']=='actor-test' and data['input']=='今晚从这里出发。'
    role='tts';response=speech;mime='audio/wav'
   elif self.path=='/v1/images/generations':
    assert 'RPG Maker' in data['prompt'] and data['size']=='1024x1024'
    role='image';response={'data':[{'b64_json':base64.b64encode(png).decode()}]}
   elif self.path=='/v1/embeddings':
    assert all('不发送' not in t for t in data['input'])
    role='embedding';response={'data':[{'index':i,'embedding':[1,2,3]} for i in range(len(data['input']))],'usage':{'total_tokens':9}}
   elif self.path=='/v1/chat/completions':
    if data['model']=='fixture-vision':
     assert base64.b64encode(png) in raw
     role='vision';msg={'content':'截图检查通过'}
    elif 'reference-description.txt' in data['messages'][0]['content']:
     role='reference-chat'
     assert '截图检查通过' in data['messages'][0]['content']
     assert base64.b64encode(png) not in raw
     args={'name':'Letter','hair':'#496093','coat':'#47888A','accent':'#E8A539'}
     if data['messages'][-1]['role']=='tool':msg={'content':'角色草稿通过'}
     else:msg={'content':None,'tool_calls':[{'id':'ch1','type':'function','function':{'name':'draft_character','arguments':json.dumps(args)}}]}
    else:
     role='chat'
     assert data['temperature']==0 and data['top_p']==0.85 and data['max_tokens']==1536 and data['seed']==42
     tools=[t['function']['name'] for t in data['tools']]
     assert 'generate_picture' in tools and 'voice_line' not in tools and 'semantic_notes' not in tools
     turn=calls.count('chat')
     if turn==0:
      name='generate_picture'
      args={'text':'一扇关上的窗户','name':'Window_02'}
     elif turn==1:
      assert 'Window_02' in data['messages'][-1]['content']
      name='draft_scene'
      args={'name':'车站','mapId':1,'x':15,'y':7,'beats':[{'type':'picture','id':1,'name':'Window_02'},{'type':'voice','name':'Voice_01'},{'type':'say','text':'今晚从这里出发。'}]}
     else:
      assert 'error' not in json.loads(data['messages'][-1]['content']),data['messages'][-1]['content']
     msg={'content':'剧情链路测试通过'} if turn>=2 else {'content':None,'tool_calls':[{'id':'tc'+str(turn),'type':'function','function':{'name':name,'arguments':json.dumps(args)}}]}
    response={'choices':[{'message':{'role':'assistant',**msg},'finish_reason':'tool_calls' if msg.get('tool_calls') else 'stop'}],'usage':{'prompt_tokens':12,'completion_tokens':4,'total_tokens':16}}
   else:raise ValueError(self.path)
   assert auth=='Bearer fixture-secret-'+('chat' if role=='reference-chat' else role)
   calls.append(role)
   payload=response if isinstance(response,bytes) else json.dumps(response).encode()
   self.send_response(200);self.send_header('content-type',mime);self.end_headers();self.wfile.write(payload)
  except Exception as e:
   issues.append(repr(e));self.send_error(400)
 def log_message(self,*args):pass
mock=http.server.ThreadingHTTPServer(('127.0.0.1',0),Service)
threading.Thread(target=mock.serve_forever,daemon=True).start()
url='http://127.0.0.1:'+str(mock.server_port)+'/v1'
env={k:v for k,v in os.environ.items() if k not in ['DEEPSEEK_API_KEY','RMA_LOCAL_KEY','TSUKURU_EMBED_BATCHES']}
with tempfile.TemporaryDirectory(dir=out) as tmp:
 root=Path(tmp)/'测试工作室 ＆ MV'
 shutil.copytree(src,root,ignore=shutil.ignore_patterns('.state','exports','Vaults','__pycache__','work','tsukuru-*'))
 version=sys.argv[1] if len(sys.argv)>1 else 'demo'
 assert version in ('demo','MV','MZ')
 args=['--demo']
 if version!='demo':
  game=Path(tmp)/('测试 工程 '+version)
  (game/'data').mkdir(parents=True)
  (game/'img/pictures').mkdir(parents=True)
  (game/'audio/se').mkdir(parents=True)
  marker=game/('Game.rpgproject' if version=='MV' else 'Game.rmmzproject')
  marker.write_text('RPG'+version+' 1.0.0',encoding='utf8')
  for name,value in {
   'Map001':dict(width=20,height=12,events=[None],data=([1]*240+[0]*1200),tilesetId=1,scrollType=0),
   'System':dict(gameTitle='车站 '+version,startMapId=1,startX=9,startY=9,switches=[''],variables=['']),
   'MapInfos':[None,dict(id=1,name='候车室')],'Tilesets':[None,dict(id=1,flags=[16,0])]
  }.items():(game/'data'/(name+'.json')).write_text(json.dumps(value),encoding='utf8')
  args=[str(marker if version=='MV' else game)]
  original=(game/'data/Map001.json').read_bytes()
 env['LOCALAPPDATA']=str(root/'local')
 proc=subprocess.Popen(['cmd.exe','/d','/s','/c','call','启动 Tsukuru.cmd','--no-open',*args],cwd=root,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,stdin=subprocess.DEVNULL,creationflags=subprocess.CREATE_NO_WINDOW)
 try:
  for _ in range(10):
   line=proc.stdout.readline().strip()
   if line.startswith(b'http'):break
  assert line.startswith(b'http'),line
  print('PASS Windows .cmd in a Unicode directory with spaces',flush=True)
  with sync_playwright() as pl:
   browser=pl.chromium.launch(channel='chrome',headless=True)
   page=browser.new_page(viewport={'width':1366,'height':768})
   page.set_default_timeout(5500)
   page.on('pageerror',lambda e:issues.append(str(e)))
   page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(('http://127.0.0.1:','data:')) else r.abort())
   page.goto(line.decode('ascii'))
   page.wait_for_selector('#pass2')
   if version=='demo':page.screenshot(path=str(out/'create-account.png'))
   page.fill('#userID','测试人员');page.fill('#pass','test only password 42');page.fill('#pass2','test only password 42')
   page.click('#enter');page.click('#acknowledge')
   page.wait_for_selector('.welcome')
   if version!='demo':
    expect(page.locator('#edition')).to_have_text(version)
    print('PASS launch argument',version,args[0].endswith('rpgproject') and 'project file' or 'project directory',flush=True)
   def click(s):page.click(s)
   def fill(s,t):page.fill(s,t)
   def save(name):page.screenshot(path=str(out/(name+('' if version=='demo' else '-'+version)+'.png')))
   def config(k,agent=False):
    page.select_option('#mode','compatible')
    fill('#endpoint',url)
    fill('#modelId','fixture-'+k)
    fill('#key','fixture-secret-'+k)
    if k=='tts':fill('#speaker','actor-test')
    if k=='chat':
     click('#advanced summary')
     fill('#temperature','0');fill('#topP','0.85');fill('#maxOutput','1536')
     fill('#extraJSON','{"messages": []}');click('#set')
     expect(page.locator('#modelError')).to_contain_text('messages')
     fill('#extraJSON','{"seed":42}')
     page.check('#keepModel')
    if k=='image':
     click('#advanced summary');fill('#extraJSON','{"size":"1024x1024"}')
    if agent:page.check('#agentOK')
    click('#set')
   def finished(f):
    n=page.locator('article').count()
    f()
    page.wait_for_function('n=>document.querySelectorAll("article").length>n && !document.getElementById("live")',arg=n,timeout=12000)
    text=page.locator('article .msg').last.inner_text()
    assert not page.locator('article .msg.fail').count(),text
    return text
   def media(k,txt='',name='',asset=None,setup=True,folder=''):
    click('#mediaBtn');click('[data-media="'+k+'"]')
    if txt:fill('#mediaText',txt)
    if name:fill('#assetName',name)
    if asset:page.set_input_files('#uploadFile',asset)
    if folder:page.select_option('#mediaFolder',folder)
    if setup:
     click('#submitMedia')
     config(k,k=='image')
     page.wait_for_selector('#submitMedia')
     if txt:assert page.input_value('#mediaText')==txt
     if folder:expect(page.locator('#mediaFolder')).to_have_value(folder)
    if k=='tts':save('voice-panel')
    msg=finished(lambda:click('#submitMedia'))
    print('PASS',k, 'requests',calls.count(k),flush=True)
    return msg
   try:
    click('#model')
    assert page.locator('#mode option').count()==19
    assert not page.input_value('#modelId') and not page.locator('#modelDesk datalist').count()
    assert page.locator('#mode option').all_text_contents().count('OpenAI')==1
    page.select_option('#mode','openai');page.select_option('#protocol','responses')
    assert page.input_value('#endpoint').endswith('/responses')
    page.select_option('#mode','deepseek')
    assert not page.input_value('#modelId')
    save('providers')
    click('#advanced summary')
    save('advanced')
    click('#advanced summary')
    config('chat')
    page.locator('#prompt').evaluate('''(el) => {
     const dt=new DataTransfer()
     dt.items.add(new File(["mock"],"粘贴.png",{type:"image/png"}))
     el.dispatchEvent(new ClipboardEvent("paste",{clipboardData:dt,bubbles:true,cancelable:true}))
    }''')
    assert page.locator('#uploadFile').evaluate('el=>el.files[0].name')=='粘贴.png'
    click('.close')
    assert not calls
    print('PASS screenshot paste opens the vision panel without sending',flush=True)
    click('#vault')
    fill('#vtitle','其他');fill('#vbody','不发送');click('#vsave');page.wait_for_selector('[data-ref="其他"]')
    click('#vmkdir');fill('#vfolder','场景');click('#vmake');page.wait_for_selector('[data-dir="场景"]')
    click('#vnew');fill('#vtitle','车站');fill('#vbody','车站位于西门。');click('#vsave')
    page.wait_for_selector('[data-ref="场景/车站"]');click('.close')
    fill('#prompt','当前未发送的指令')
    assert '截图检查通过' in media('vision','检查传送门',asset={'name':'测试.png','mimeType':'image/png','buffer':png})
    assert page.input_value('#prompt')=='当前未发送的指令'
    assert '转写测试通过' in media('asr',asset={'name':'对白.wav','mimeType':'audio/wav','buffer':speech})
    assert '场景/车站' in media('embedding','西门在哪里',folder='场景')
    assert 'cache 1' in media('embedding','在哪里',setup=False,folder='场景')
    assert calls.count('embedding')==3
    assert 'img/pictures/Window_01.png' in media('image','车站窗户','Window_01')
    click('#diff .edit');page.wait_for_selector('.pixelPreview')
    assert page.locator('.pixelPreview').evaluate('p=>p.naturalWidth')==2
    click('.close')
    assert 'Voice_01.m4a' in media('tts','今晚从这里出发。','Voice_01')
    page.locator('#diff .edit').last.click()
    page.wait_for_function('()=>document.querySelector("audio")?.duration>0')
    save('speech-preview')
    click('.close')
    fill('#prompt','生成图片并安排车站事件和配音。')
    assert '剧情链路测试通过' in finished(lambda:click('#send'))
    assert calls.count('chat')==3 and calls.count('image')==2
    assert page.locator('#diff .edit').count()==4
    click('#model')
    for role in ['chat','vision','image','asr','tts','embedding']:
     click('[data-kind="'+role+'"]')
     assert page.inner_text('#serviceState')=='调用成功'
     assert page.input_value('#modelId')=='fixture-'+role
    page.check('#agentOK')
    page.select_option('#agentScope','场景')
    click('#set')
    click('#mediaBtn');click('[data-media="embedding"]')
    expect(page.locator('#mediaFolder')).to_have_value('场景')
    click('.close')
    print('PASS note folder preference and six confirmed adapters',flush=True)
    click('#export');page.wait_for_selector('.folder')
    assert not (root/'exports').exists()
    page.locator('button[data-folder]').last.click();click('#releaseCopy')
    page.wait_for_selector('#released .folder')
    export=Path(page.inner_text('#released .folder'))/'after'
    click('.close')
    assert (export/'audio/se/Voice_01.m4a').read_bytes()[4:8]==b'ftyp'
    assert (export/'audio/se/Voice_01.ogg').read_bytes().startswith(b'OggS')
    assert (export/'img/pictures/Window_02.png').read_bytes().startswith(b'\x89PNG')
    events=json.loads((export/'data/Map001.json').read_bytes())['events']
    seq=next(e for e in events if e and e['name']=='车站')['pages'][0]['list']
    assert [c['code'] for c in seq][:3]==[231,250,101]
    assert seq[1]['parameters'][0]['name']=='Voice_01'
    print('PASS agent tool calls, isolated credentials, staged PNG, OGG, M4A, event 231 → 250 → 101',flush=True)
    assert page.locator('button[data-folder]').last.get_attribute('data-folder').startswith('output')
    before=calls[:]
    click('#new');page.wait_for_selector('.welcome');click('#recent button')
    expect(page.locator('#diff .edit')).to_have_count(4)
    click('#undo');expect(page.locator('#diff .edit')).to_have_count(2)
    click('#undo');expect(page.locator('#diff .edit')).to_have_count(1)
    if version!='demo':
     assert (game/'data/Map001.json').read_bytes()==original
     click('#apply');click('#yesApply')
     expect(page.locator('#diff .edit')).to_have_count(0)
     assert (game/'img/pictures/Window_01.png').read_bytes()==(export/'img/pictures/Window_01.png').read_bytes()
     assert not (game/'audio/se/Voice_01.ogg').exists()
     assert (game/'data/Map001.json').read_bytes()==original
     print('PASS only remaining picture applied to disposable',version,'game',flush=True)
    assert before==calls
    if version=='demo':
     click('#myProfile')
     assert page.get_attribute('#portrait','src')=='/Tsukuru.svg'
     assert 'MiB' not in page.inner_text('#profile') and '自动锁定' not in page.inner_text('#profile')
     page.wait_for_timeout(180)
     save('account')
     click('#openOutput');page.wait_for_selector('#deliveryList [data-folder]')
     click('.close');click('#myProfile')
     page.set_input_files('#avatarFile',{'name':'avatar.png','mimeType':'image/png','buffer':png})
     page.wait_for_selector('#portrait[src^="data:image/png"]')
     click('#lockAccount')
     page.wait_for_selector('#userID')
     assert not page.locator('#pass2').count()
     save('login')
     fill('#userID','测试人员');fill('#pass','test only password 42')
     click('#enter')
     page.wait_for_selector('#myAvatar[src^="data:image/png"]')
     click('#model')
     assert page.input_value('#modelId')=='fixture-chat'
     assert page.input_value('#key')=='fixture-secret-chat'
     assert page.input_value('#temperature')=='0'
     assert json.loads(page.input_value('#extraJSON'))=={'seed':42}
     click('.close');click('#myProfile');click('#avatarClear')
     page.wait_for_selector('#portrait[src="/Tsukuru.svg"]')
     print('PASS account lock, avatar upload/reset and encrypted API settings across login',flush=True)
    if version!='demo':
     click('#access')
     click('[data-access="full"]')
     page.wait_for_selector('#access.full')
     click('#mediaBtn');click('[data-media="vision"]')
     page.set_input_files('#uploadFile',{'name':'hero.png','mimeType':'image/png','buffer':png})
     assert '角色草稿通过' in finished(lambda:click('#makeSprite'))
     assert (game/'img/characters/$Letter.png').is_file()
     assert (game/'data/Map001.json').read_bytes()==original
     expect(page.locator('#diff .edit')).to_have_count(0)
     assert calls.count('reference-chat')==2 and calls.count('vision')==2
     page.locator('article .review').last.click()
     page.wait_for_selector('#runReview')
     assert '已写入' in page.inner_text('#runReview')
     click('.close')
     click('#open');click('#demo')
     page.wait_for_selector('#access:not(.full)')
     print('PASS reference → isolated visual analysis → character sheet → full-access encrypted backup and write → project switch revokes grant',flush=True)
    print('PASS advanced parameters reached HTTP fixture; reserved messages rejected',flush=True)
    for f in (root/'local/Tsukuru/accounts').rglob('*'):
     if not f.is_file():continue
     if f.name!='account.json':assert f.read_bytes().startswith(b'TSK1'),f
     b=f.read_bytes()
     assert b'fixture-secret-' not in b and base64.b64encode(png) not in b and base64.b64encode(speech) not in b
    assert not issues,issues
    print('PASS replay and undo without added requests. No key or upload bytes in JSON.',calls,flush=True)
   except Exception:
    print('ISSUES',issues,'CALLS',calls,flush=True)
    save('media-failure')
    raise
   finally:browser.close()
 finally:
  if proc.poll() is None:subprocess.run(['taskkill.exe','/F','/T','/PID',str(proc.pid)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  proc.wait()
  mock.shutdown()
