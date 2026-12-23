"""Development-only browser checks. Runs in a disposable copy."""
import pathlib,shutil,subprocess,tempfile,os,sys
from playwright.sync_api import sync_playwright
import threading,http.server,json,time
class Fake(http.server.BaseHTTPRequestHandler):
 def do_POST(self):
  data=json.loads(self.rfile.read(int(self.headers['content-length'])))
  msgs=data['messages']
  request=[m['content'] for m in msgs if m['role']=='user'][-2]
  result=msgs[-1]['role']=='tool'
  if '实走' in request: name,args='live_walk',{'moves':[8,8,8]}
  elif 'NPC' in request: name,args='draft_event',dict(type='npc',mapId=1,x=15,y=7,name='接待员',text='门诊在二楼。',repeatText='请收好挂号单。')
  elif '路线' in request:name,args='pathfind',dict(mapId=1,x=9,y=12,toX=16,toY=7)
  elif '知识' in request:name,args='knowledge',dict(query='Game_Map.prototype.checkPassage')
  else:name,args='audit',{}
  if '取消此轮' in request:time.sleep(2)
  time.sleep(.35)
  if result:
   r=json.loads(msgs[-1]['content'])
   msg={'role':'assistant','content':r.get('summary') or (r['matches'][0]['file'] if r.get('matches') else '已读工程。')}
  else:msg={'role':'assistant','content':None,'tool_calls':[dict(id='request1',type='function',function=dict(name=name,arguments=json.dumps(args)))]}
  payload=dict(choices=[dict(message=msg,finish_reason='stop' if result else 'tool_calls')])
  if '不报告' not in request:payload['usage']=dict(prompt_tokens=100,completion_tokens=20,prompt_cache_hit_tokens=50,total_tokens=120)
  if 'NPC' in request or '路线' in request:
   self.send_response(200);self.send_header('Content-Type','text/event-stream');self.end_headers()
   def frame(delta,reason=None):
    d=dict(choices=[dict(delta=delta,finish_reason=reason)])
    self.wfile.write(('data: '+json.dumps(d,ensure_ascii=False)+'\n\n').encode());self.wfile.flush()
   if result:
    frame(dict(content=msg['content'][:3]));time.sleep(.18);frame(dict(content=msg['content'][3:]),'stop')
   else:
    raw=msg['tool_calls'][0]['function']['arguments']
    frame(dict(tool_calls=[dict(index=0,id='q1',function=dict(name=name,arguments=raw[:3]))]))
    frame(dict(tool_calls=[dict(index=0,function=dict(arguments=raw[3:]))]),'tool_calls')
   self.wfile.write(('data: '+json.dumps(dict(choices=[],usage=payload['usage']))+'\n\ndata: [DONE]\n\n').encode())
   return
  self.send_response(200);self.end_headers()
  try:self.wfile.write(json.dumps(payload).encode())
  except OSError:pass
 def log_message(self,*args):pass
mock=http.server.ThreadingHTTPServer(('127.0.0.1',0),Fake)
threading.Thread(target=mock.serve_forever,daemon=True).start()
env=dict(os.environ,RMA_LOCAL_URL='http://127.0.0.1:'+str(mock.server_port)+'/v1/chat/completions')
env.pop('DEEPSEEK_API_KEY',None)
out=pathlib.Path.cwd()/'work'
out.mkdir(exist_ok=True)
p0=pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(dir=out) as folder:
 root=pathlib.Path(folder)/'带 空格的目录'
 shutil.copytree(p0,root,ignore=shutil.ignore_patterns('.state','exports','Vaults','work','__pycache__','tsukuru-*'))
 env['LOCALAPPDATA']=str(root/'local')
 env['TEMP']=env['TMP']=str(root/'temp')
 (root/'temp').mkdir()
 proc=subprocess.Popen([sys.executable,'server.py','--no-open','--demo'],env=env,cwd=root,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding='utf8')
 try:
  for _ in range(8):
   line=proc.stdout.readline().strip()
   if line.startswith('http'):break
  assert line.startswith('http')
  with sync_playwright() as pl:
   browser=pl.chromium.launch(channel='chrome',headless=True)
   tab=browser.new_page(viewport={'width':1440,'height':920})
   errors=[]
   tab.on('pageerror',lambda e:errors.append(str(e)))
   tab.set_default_timeout(4500)
   tab.on('pageerror',lambda e: print('Page error',e))
   tab.goto(line)
   tab.fill('#userID','test');tab.fill('#pass','test only password 42');tab.fill('#pass2','test only password 42')
   tab.click('#enter');tab.click('#acknowledge')
   tab.wait_for_selector('.welcome')
   assert tab.locator('#projectTitle img').evaluate('(el)=>el.naturalWidth')>0
   assert tab.locator('html').get_attribute('lang')=='en'
   assert tab.inner_text('#projectTitle')=='Fogtown Journal'
   assert 'Clocktower Street' in tab.text_content('#maps')
   assert 'Newsstand' in tab.text_content('#eventList') and 'Old Signpost' in tab.text_content('#eventList')
   if not tab.is_visible('#right'):tab.click('#panel')
   tab.wait_for_selector('#grid')
   tab.screenshot(path=str(out/'screen.png'))
   tab.click('#hide')
   tab.select_option('#language','zh-CN')
   tab.wait_for_selector('html[lang="zh-CN"]')
   tab.click('#vault')
   tab.click('#vmkdir');tab.fill('#vfolder','地点');tab.click('#vmake')
   tab.wait_for_selector('[data-dir="地点"]')
   tab.fill('#vtitle','钟楼街');tab.fill('#vbody','# 钟楼街\n\n北门通向诊所。 #地点')
   tab.click('#vsave');tab.wait_for_selector('[data-ref="地点/钟楼街"]')
   tab.click('#vmkdir');tab.fill('#vfolder','人物/主角');tab.click('#vmake')
   tab.wait_for_selector('[data-dir="人物/主角"]')
   tab.fill('#vtitle','阿澄');tab.fill('#vbody','# 阿澄\n\n每晚十一点经过 [[钟楼街]]。\n\n## 对话\n\n「最后一班车已经走了。」\n\n#人物')
   tab.click('#vsave');tab.wait_for_selector('[data-type="链接"]');tab.click('[data-type="链接"]')
   tab.wait_for_selector('[data-type="反向链接"]')
   tab.wait_for_timeout(200)
   tab.screenshot(path=str(out/'vault.png'))
   tab.select_option('#vdest','');tab.click('#vmove')
   tab.wait_for_selector('#vlist [data-ref="钟楼街"]')
   tab.click('[data-dir="人物"] > summary')
   assert not tab.locator('#vlist [data-ref="人物/主角/阿澄"]').is_visible()
   print('Checked nested folders, backlinks, folding, move')
   tab.fill('#vq','#人物');tab.wait_for_timeout(380);assert tab.locator('#vlist button').count()==1
   tab.click('.close')
   for code,label,folder in [('en','New task','Folder'),('ja','新しいタスク','フォルダー'),('ko','새 작업','폴더'),('zh-CN','新任务','文件夹')]:
    tab.select_option('#language',code)
    tab.wait_for_selector('html[lang="'+code+'"]')
    assert label in tab.inner_text('#new')
    assert tab.inner_text('#projectTitle')=={'en':'Fogtown Journal','ja':'霧の町の手記','ko':'안개 마을 수첩','zh-CN':'雾镇手记'}[code]
    tab.click('#vault');tab.wait_for_selector('#vlist [data-ref]')
    assert folder in tab.inner_text('#vmkdir')
    assert tab.locator('#vlist [data-ref="人物/主角/阿澄"]').count()==1
    tab.click('.close')
    tab.screenshot(path=str(out/('locale-'+code+'.png')))
    if code=='ko':
     tab.reload();tab.wait_for_selector('html[lang="ko"] .welcome')
    print('Locale & unchanged note paths',code)
   # No model configured. Check project tools and editable workflow first.
   tab.click('#lib')
   tab.click('[data-guide="layers"]')
   tab.wait_for_selector('.lesson a[href*="MV_Help/page/01_08_10"]')
   tab.click('#guideBack')
   tab.click('[data-guide="staging"]')
   tab.wait_for_selector('.lesson a[href*="cutscene-basics"]')
   tab.click('.close')
   tab.click('[data-quick="audit"]')
   tab.wait_for_selector('#qcReport:has-text("旧路标")')
   tab.click('[data-check="review_events"]')
   tab.wait_for_selector('#qcReport:has-text("传送目标无效")')
   tab.click('[data-check="review_layers"]')
   tab.wait_for_selector('#qcReport:has-text("图块种类")')
   tab.click('[data-check="search"]')
   tab.fill('#qcQuery','晚报')
   tab.press('#qcQuery','Enter')
   tab.wait_for_selector('[data-to="1"][data-event="1"]')
   tab.click('[data-to="1"][data-event="1"]')
   tab.wait_for_selector('#qcReport:has-text("触发站位")')
   assert '↓' not in tab.inner_text('#qcReport') and '←' in tab.inner_text('#qcReport')
   tab.screenshot(path=str(out/'route.png'))
   tab.click('[data-check="growth_scenario"]')
   tab.wait_for_selector('#qcReport:has-text("学徒")')
   tab.screenshot(path=str(out/'balance.png'))
   tab.click('.close')
   tab.click('#production')
   tab.click('#prod-template')
   from playwright.sync_api import expect
   import re
   expect(tab.locator('#stages')).to_have_value(re.compile('growth_scenario'))
   assert len(tab.input_value('#stages').splitlines())==12
   tab.click('.close')
   print('Checked local reports, growth curve and planning without API key.')
   tab.locator('.suggestions button').nth(1).click()
   tab.wait_for_selector('#mode')
   assert 'NPC' in tab.input_value('#prompt')
   assert tab.locator('#mode option').count()>=14
   tab.select_option('#mode','anthropic');tab.fill('#key','ignore-me')
   tab.select_option('#mode','gemini');assert not tab.input_value('#key')
   tab.select_option('#mode','local')
   tab.fill('#modelId','test-model')
   tab.click('#set')
   tab.evaluate("new MutationObserver(()=>{if(document.querySelector('#partial')?.textContent)window.gotDelta=true}).observe(document.body,{subtree:true,childList:true})")
   tab.click('#send')
   tab.wait_for_selector('#now:text("模型")')
   tab.click('#live .command>summary')
   tab.wait_for_selector('#elapsed')
   tab.wait_for_selector('#live',state='detached')
   assert tab.evaluate('Boolean(window.gotDelta)'),tab.inner_text('#messages')
   tab.wait_for_selector('#diff .edit')
   assert tab.inner_text('#meterText')=='240 tokens'
   tab.locator('article').first.hover()
   with tab.expect_download() as info:
    tab.locator('[data-log]').first.click()
   downloaded=info.value
   record=json.loads(downloaded.path().read_text(encoding='utf8'))
   assert record['usage']['total']==240 and any(x.get('tool')=='draft_event' for x in record['timeline'])
   assert 'ignore-me' not in str(record)
   downloaded.save_as(out/'task-log.json')
   print('Verified download',record['taskId'],record['usage']['total'],'simulated tokens')
   tab.click('#diff .edit')
   tab.wait_for_selector('.added:text("门诊在二楼")')
   tab.click('.close')
   tab.locator('#prompt').fill('地图1 从 (9,12) 走到 (16,7) 的路线')
   tab.click('#send')
   tab.wait_for_selector('#now:text("模型")')
   tab.reload()
   tab.wait_for_selector('.msg:text("静态路径共")')
   print('Resumed active run after refresh')
   tab.click('#model');tab.select_option('#mode','local');tab.fill('#modelId','test-model');tab.click('#set')
   tab.screenshot(path=str(out/'chat.png'))
   assert tab.inner_text('#meterText')=='480 tokens'
   tab.fill('#prompt','取消此轮');tab.click('#send')
   tab.wait_for_selector('#now:text("模型")');tab.click('#send')
   tab.wait_for_selector('.msg:text("已停止")')
   assert tab.locator('#diff .edit').count()==1
   tab.fill('#prompt','检查工程，不报告用量');tab.click('#send')
   tab.wait_for_selector('#taskCount:text("4")')
   assert '未知' in tab.inner_text('#meterText')
   tab.select_option('#language','en');tab.wait_for_selector('html[lang="en"]')
   tab.click('#archive');tab.wait_for_selector('#records .taskrow')
   tab.select_option('#fcategory',value='事件制作')
   assert tab.locator('#records .taskrow').count()==1
   assert tab.locator('#records .metrics b').nth(1).inner_text()=='1'
   tab.click('#backChat')
   tab.select_option('#language','zh-CN');tab.wait_for_selector('html[lang="zh-CN"]')
   tab.click('#archive');tab.wait_for_selector('#records .taskrow')
   assert tab.locator('#records .taskrow').count()==4
   tab.screenshot(path=str(out/'archive.png'))
   tab.select_option('#fcategory',label='事件制作')
   assert tab.locator('#records .taskrow').count()==1
   tab.click('#records .taskrow')
   tab.wait_for_selector('#diff .edit')
   tab.click('#meter');tab.wait_for_selector('.readings')
   assert tab.locator('.readings').count()==4
   tab.click('.close')
   tab.click('#ext')
   tab.wait_for_selector('[data-toggle]')
   assert tab.locator('[data-toggle]').count()==12
   tab.locator('[data-toggle]').first.click()
   tab.wait_for_selector('#count:text("11")')
   tab.screenshot(path=str(out/'settings.png'))
   tab.click('.close')
   tab.fill('#prompt','保留这行未发送内容')
   tab.click('#new')
   tab.wait_for_selector('.welcome')
   tab.click('#recent button')
   tab.wait_for_selector('article')
   assert tab.input_value('#prompt')=='保留这行未发送内容'
   tab.wait_for_selector('#diff .edit')
   tab.click('#export')
   tab.wait_for_selector('.folder')
   tab.locator('button[data-folder]').last.click();tab.click('#releaseCopy')
   tab.wait_for_selector('#released .folder')
   assert pathlib.Path(tab.inner_text('#released .folder')).joinpath('review.json').is_file()
   tab.click('.close')
   tab.click('#undo')
   tab.wait_for_selector('#diff .edit',state='detached')
   assert tab.inner_text('#meterText')=='480 + 未知 tokens'
   tab.click('#new')
   tab.wait_for_selector('.welcome')
   tab.click('#lib');tab.click('#lookup')
   tab.wait_for_selector('.msg:text("Game_Map.js")')
   tab.click('#new');tab.wait_for_selector('.welcome')
   tab.set_viewport_size({'width':390,'height':844})
   tab.reload()
   tab.wait_for_selector('.welcome')
   tab.wait_for_selector('#menu')
   assert tab.evaluate('document.documentElement.scrollWidth')<=390
   tab.screenshot(path=str(out/'mobile.png'))
   tab.click('#menu')
   tab.click('#model')
   tab.select_option('#mode','deepseek')
   tab.fill('#key','test-not-real')
   tab.click('#set')
   assert '模型 ID' in tab.inner_text('#modelError')
   tab.fill('#modelId','my-private-model-id');tab.click('#set')
   tab.wait_for_selector('#modal',state='hidden')
   assert tab.inner_text('#providerText')=='my-private-model-id'
   assert not errors,errors
   print('Browser flow passed.')
   browser.close()
 finally:
  proc.terminate();proc.wait()
