"""Exercise continuity in an installed-format build against a loopback-only API."""
from qa import *
import threading,http.server
calls=[]
class Local(http.server.BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_POST(self):
  body=json.loads(self.rfile.read(int(self.headers['content-length'])))
  turns=body['messages']
  ctx=json.loads(next(m['content'] for m in turns if m.get('content','') and m['content'].startswith('【程序上下文】')).split('\n',1)[1])
  hand=ctx['continuity']
  assert hand['pinned']=='信使是青禾'
  num=len(calls)+1
  calls.append(num)
  message=dict(role='assistant',content='已核对。')
  if num in (1,3):
   kind,args=('audit',{}) if num==1 else ('impact',dict(kind='map',id=1))
   assert hand['assignment']['requires']==[kind]
   message.update(content=None,tool_calls=[dict(id='stage'+str(num),type='function',function=dict(name=kind,arguments=json.dumps(args)))])
  if num==5:
   time.sleep(1.2)
   message.update(content=None,tool_calls=[dict(id='old',type='function',function=dict(name='draft_event',arguments=json.dumps(dict(type='npc',mapId=1,x=10,y=7,name='test',text='stale'))))])
  if num==6:assert '只读核查' in turns[-1]['content']
  self.send_response(200)
  self.send_header('Content-Type','application/json')
  self.end_headers()
  self.wfile.write(json.dumps(dict(choices=[dict(message=message,finish_reason='tool_calls' if 'tool_calls' in message else 'stop')])).encode())
def scenario(page,t):
 page.set_default_timeout(9000)
 page.on('pageerror',lambda e:print('page error',str(e)[:240],flush=True))
 def ready(expression):
  for i in range(160):
   if page.evaluate(expression):return
   page.wait_for_timeout(75)
  page.screenshot(path=shots/'plan-problem.png',scale='css')
  raise AssertionError([expression,page.evaluate('[busy,S?.production,S?.notice,S?.history.at(-1)?.content]')])
 def plan():
  if not page.is_visible('#production'):page.click('#menu')
  page.click('#production')
  page.wait_for_selector('#productionPanel')
 page.click('#model')
 page.select_option('#mode','local')
 page.fill('#modelId','test-fixture')
 page.click('#set')
 page.wait_for_selector('#modal',state='hidden')
 plan()
 page.fill('#objective','雾站 · 信使的委托')
 page.fill('#stages','检查工程引用 | audit\n核对钟楼街的出入口 | impact')
 page.fill('#reqLimit','4')
 page.click('#prod-save')
 page.wait_for_selector('#prod-continue')
 page.click('#prod-pins')
 page.fill('#pinInput','信使是青禾')
 page.click('#prod-savePins')
 page.click('#prod-pause')
 page.wait_for_selector('#prod-resume')
 page.keyboard.press('Escape')
 page.reload()
 page.wait_for_selector('.welcome')
 page.wait_for_selector('body:not(.locked)')
 ready('!!S?.production?.goal')
 page.wait_for_selector('.nextStep')
 page.wait_for_timeout(380)
 plan()
 page.click('#prod-resume')
 page.wait_for_selector('#prod-continue')
 assert not page.locator('#prod-auto').count()
 page.keyboard.press('Escape')
 if not page.evaluate("provider"):
  page.click('#model')
  page.select_option('#mode','local')
  page.fill('#modelId','test-fixture')
  page.click('#set')
  page.wait_for_selector('#modal',state='hidden')
 page.click('#access')
 page.click('[data-access=full]')
 ready("S.access.mode==='full'")
 plan()
 page.wait_for_selector('#prod-auto')
 page.screenshot(path=shots/'plan.png',scale='css')
 page.click('#prod-auto')
 ready('!busy&&S.production.done===2')
 assert len(calls)==4 and page.evaluate('S.production.rounds===2')
 assert page.evaluate('S.history.filter(m=>m.stage?.passed).length===2')
 print('PASS encrypted plan reload, pause, pins, 2-stage sequence, 4 chat requests',flush=True)
 plan()
 page.click('#prod-complete')
 ready("S.production.goal.phase==='complete'")
 page.screenshot(path=shots/'plan-complete.png',scale='css')
 page.keyboard.press('Escape')
 page.fill('#prompt','先放置一个新角色')
 page.click('#send')
 page.wait_for_selector('#steerTask')
 for i in range(100):
  if len(calls)>=5:break
  page.wait_for_timeout(50)
 page.fill('#prompt','只读核查，不修改地图')
 page.click('#steerTask')
 ready('!busy&&S.history.length===6')
 assert page.evaluate('S.info.pending.length===0&&S.history.at(-1).timeline.some(e=>e.type==="redirect")')
 assert len(calls)==6
 print('PASS superseded stale edit ignored in full mode, new directive received, no changes')
if __name__=='__main__':
 mock=http.server.ThreadingHTTPServer(('127.0.0.1',0),Local)
 threading.Thread(target=mock.serve_forever,daemon=True).start()
 with sync_playwright() as ctl,tempfile.TemporaryDirectory(prefix='TsukuruPlan-',ignore_cleanup_errors=True) as tmp:
  run(ctl,Path(tmp),'plan',scenario,False,'http://127.0.0.1:'+str(mock.server_port)+'/v1/chat/completions')
 print('PASS plan UI')
