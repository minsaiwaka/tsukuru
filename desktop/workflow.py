"""Synthetic demonstration only. Defaults to a local provider fixture."""
from qa import *
import threading,base64,http.server
prompt='按附件里的设计，在雾镇手记的地图 1 做一个有四方向行走图的信使 NPC。做出实际素材和事件，核对后暂存，简短汇报。'
attachment='''信使设计
人物名为青禾，文件名词干 Courier。像素人形，蓝黑色短发，松绿色斗篷和黄色围巾。每帧 48×48。站在地图 1 的 (10,7)，按确定键时说「给钟楼的信，今天到了。」。使用内置像素角色工具，不接入外部图片服务。
'''
class Fixture(http.server.BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_POST(self):
  body=json.loads(self.rfile.read(int(self.headers['content-length'])))
  assert 'read_attachment' in [t['function']['name'] for t in body['tools']]
  turns=sum(m['role']=='assistant' for m in body['messages'])
  batches=[
   [('read_attachment',dict(id=1)),('inspect_map',dict(mapId=1)),('sprites',{})],
   [('set_goals',dict(goals=[dict(kind='file',file='img/characters/$Courier.png'),dict(kind='event',mapId=1,x=10,y=7,name='青禾')])),
    ('draft_character',dict(name='Courier',hair='#34466d',coat='#167065',accent='#ffbb3b',style='short',outfit='cloak',accessory='scarf',width=48,height=48))],
   [('draft_event',dict(type='npc',mapId=1,x=10,y=7,name='青禾',text='给钟楼的信，今天到了。',character='$Courier',characterIndex=0))],
   [('inspect_map',dict(mapId=1,eventId=3)),('verify',{})]]
  msg=dict(role='assistant',content=None)
  if turns<len(batches):msg['tool_calls']=[dict(id='turn%d_%d'%(turns,i),type='function',function=dict(name=k,arguments=json.dumps(v))) for i,(k,v) in enumerate(batches[turns])]
  else:msg['content']='本地模拟结束。'
  data=dict(choices=[dict(message=msg,finish_reason='tool_calls' if 'tool_calls' in msg else 'stop')])
  self.send_response(200);self.end_headers();self.wfile.write(json.dumps(data).encode())
def scenario(page,t):
 page.set_default_timeout(12000)
 page.click('#model')
 page.select_option('#mode','local')
 page.fill('#modelId','test-fixture')
 page.click('#set')
 page.wait_for_selector('#modal',state='hidden')
 with page.expect_file_chooser() as fc:page.click('#attach')
 fc.value.set_files([dict(name='信使设定.md',mimeType='text/markdown',buffer=attachment.encode('utf8'))])
 page.wait_for_selector('#tray button[data-preview]')
 page.click('#tray button[data-preview]')
 assert '信使设计' in page.inner_text('#dialogBody')
 page.keyboard.press('Escape')
 assert page.get_attribute('#online','aria-pressed')=='false'
 page.fill('#prompt',prompt)
 key='simulated'
 page.screenshot(path=shots/(key+'-request.png'),scale='css')
 print('Submitting exactly one task',key,flush=True)
 page.click('#send')
 page.wait_for_selector('article .review, #recover:not([hidden]), .msg.fail',timeout=215000)
 page.wait_for_timeout(280)
 record=page.evaluate("""() => {
 const m=S.history.at(-1)
 if(!m?.taskId)return {state:'no reply'}
 return {state:m.state,provider:m.provider,skills:m.skills,artifacts:m.artifacts,goals:m.goals,rounds:m.rounds,usage:m.usage,attachments:m.attachments,trace:m.trace,timeline:m.timeline,reply:m.content,model:m.readings?.[0]?.model}
 }""")
 assert os.getenv('DEEPSEEK_API_KEY','___ABSENT___') not in json.dumps(record)
 (shots/(key+'-task.json')).write_text(json.dumps(record,ensure_ascii=False,indent=2),'utf8')
 print('State',record['state'],'model',record.get('model'),'usage',record.get('usage'))
 print('Tools',[v['tool'] for v in record.get('trace',[])])
 print('Artifacts',record.get('artifacts'))
 page.screenshot(path=shots/(key+'-result.png'),scale='css')
 assert record.get('artifacts'),record.get('reply','')[:180]
 assert any(x['tool']=='draft_character' and not x['error'] for x in record['trace'])
 assert any(x['tool']=='draft_event' and not x['error'] for x in record['trace'])
 def compact(label):
  from zoom import bounds
  cdp=page.context.new_cdp_session(page)
  for width,height in [(390,350),(770,485),(950,535)]:
   cdp.send('Emulation.setDeviceMetricsOverride',dict(width=width,height=height,deviceScaleFactor=1,mobile=False))
   page.wait_for_timeout(100)
   if width==390 and label=='messages':assert not page.is_visible('#right')
   data=page.evaluate(bounds)
   print(label,data)
   if width==390:page.screenshot(path=shots/('compact-'+label+'.png'),scale='css')
   if label=='walk':
    dims=page.locator('.walkPreview div').evaluate_all('nodes=>nodes.map(n=>[n.offsetWidth,n.offsetHeight])')
    assert all(abs(w-h)<=1 and w>24 for w,h in dims),dims
   assert not data[-1],data
  cdp.send('Emulation.clearDeviceMetricsOverride')
  cdp.detach()
  page.wait_for_timeout(200)
 compact('messages')
 page.click('article .review')
 page.wait_for_selector('#runReview')
 compact('review')
 page.screenshot(path=shots/(key+'-log.png'),scale='css')
 page.keyboard.press('Escape')
 page.locator('#diff .edit').filter(has_text='Courier.png').first.click()
 page.wait_for_selector('.walkPreview div')
 assert page.locator('.walkPreview div').count()==4
 compact('walk')
 data=base64.b64decode(page.get_attribute('.pixelPreview','src').split(',')[1])
 assert [int.from_bytes(data[i:i+4],'big') for i in (16,20)]==[144,192]
 (shots/(key+'-Courier.png')).write_bytes(data)
 page.screenshot(path=shots/(key+'-sprite.png'),scale='css')
 page.keyboard.press('Escape')
 page.locator('#diff .edit').filter(has_text='Map001').first.click()
 page.wait_for_selector('#dialogBody .delta')
 detail=page.inner_text('#dialogBody')
 assert '$Courier' in detail and '给钟楼的信' in detail,detail
 page.keyboard.press('Escape')
 page.click('#export')
 page.wait_for_selector('[data-folder]')
 print('Verified actual staged PNG, event image binding and dialogue, encrypted export OK')
 page.click('#undo')
 page.wait_for_selector('#drafts',state='hidden')
 print('Batch undo OK')
if __name__=='__main__':
 mock=http.server.ThreadingHTTPServer(('127.0.0.1',0),Fixture)
 threading.Thread(target=mock.serve_forever,daemon=True).start()
 with sync_playwright() as ctl,tempfile.TemporaryDirectory(prefix='TsukuruWorkflow-',ignore_cleanup_errors=True) as tmp:
  run(ctl,Path(tmp),'workflow',scenario,False,'http://127.0.0.1:'+str(mock.server_port)+'/v1/chat/completions')
 print('PASS', 'local fixture')
