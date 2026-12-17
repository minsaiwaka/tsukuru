"""Windows WebView2 zoom, responsive breakpoints and hit targets. No network calls."""
from qa import *
import base64
bounds="""() => {
 const $=q=>document.querySelector(q), R=e=>e.getBoundingClientRect(), issues=[]
 const bar=R($('.bar')), limit=R($('#composer'))
 const visible=e=>e && e.getClientRects().length
 const hit=(e,r)=>e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
 const modal=$('#modal').open, overlay=visible($('#right')) && innerWidth<736
 const tags=modal?['#modal','#dialogBody','#modelDesk','#kindstrip','.deskGrid','.apiForm','#advanced','#notebook','#profile']:['body','main','header','#stream','#messages','#bottom','#composer','.bar','#right','.rightbody','#left']
 for(const sel of tags){
   const e=$(sel)
   if(!visible(e)) continue
   const r=R(e)
   if(e.scrollWidth>e.clientWidth+2)issues.push([sel,'overflow',e.scrollWidth-e.clientWidth])
   if(r.x< -1||r.right>innerWidth+1)issues.push([sel,'offscreen'])
   if(sel==='#left'&& e.scrollHeight>e.clientHeight+1 && !['auto','scroll'].includes(getComputedStyle(e).overflowY))issues.push(['nav clipped',e.scrollHeight-e.clientHeight])
 }
 if(visible($('#right'))&&!modal&&!hit($('#hide'),R($('#hide'))))issues.push('close panel unreachable')
 if(!overlay&&!modal){
   let right=bar.left
   for(const e of document.querySelectorAll('.bar button')){
     const r=R(e)
     if(r.x<right-.5||r.right>limit.right||r.bottom>limit.bottom||r.height>42||r.width<24||!hit(e,r))issues.push([e.id,...[r.x,r.y,r.width,r.height].map(Math.round),hit(e,r)])
     right=r.right
   }
 }
 return [innerWidth,innerHeight,devicePixelRatio,Math.round(bar.width),issues]
}"""
def scenario(p,t):
 p.set_default_timeout(5000)
 cdp=p.context.new_cdp_session(p)
 p.wait_for_timeout(450)
 failed=[]
 count=0
 def check(test,screen=''):
  nonlocal count
  count+=1
  data=p.evaluate(bounds)
  print(test,*data,flush=True)
  if data[-1]:failed.append((test,data))
  if screen or (data[-1] and len(failed)<3):
   path=shots/((screen or ('err'+str(len(failed))))+'.png')
   if test.startswith(('native','inspector')):
    png=base64.b64decode(cdp.send('Page.captureScreenshot',{'format':'png','fromSurface':True})['data'])
    path.write_bytes(png)
    print('Windows surface',int.from_bytes(png[16:20],'big'),int.from_bytes(png[20:24],'big'))
   else:p.screenshot(path=path,scale='css',animations='disabled')
  return data[0]
 base=check('native')
 curr=10
 for n in [6,10,8,10,12,15,18,20,10]:
  if n==10:
   p.keyboard.press('Control+0')
  else:
   for i in range(abs(n-curr)):
    p.keyboard.press('Control+=' if n>curr else 'Control+-')
    p.wait_for_timeout(60)
  curr=n
  if n==6:n=6.5
  p.wait_for_timeout(180)
  width=check(f'native {n*10}%','zoom-'+str(n*10))
  assert abs(width*n/10-base)<4,(width,n,base)
  p.keyboard.press('Control+j')
  check('inspector '+str(n*10),'dual-'+str(n*10) if n in [12,15,20] else '')
  p.keyboard.press('Control+j')
 p.keyboard.press('Control+,')
 p.wait_for_selector('#modelDesk')
 p.click('#advanced summary')
 check('model')
 p.keyboard.press('Escape')
 p.wait_for_selector('#modal',state='hidden')
 def size(w,h):
  cdp.send('Emulation.setDeviceMetricsOverride',dict(width=w,height=h,deviceScaleFactor=1,mobile=False))
  p.wait_for_timeout(25)
 for lang in ['zh-CN','en','ja','ko']:
  size(1300,740)
  p.select_option('#language',lang)
  p.wait_for_selector('html[lang="'+lang+'"]')
  for w,h in [(320,300),(390,370),(480,400),(620,360),(735,480),(736,480),(915,640),(940,500),(941,530),(1024,520),(1160,800),(1161,590),(1280,710),(1400,800)]:
   size(w,h)
   check(lang+' home','narrow' if w==390 and lang=='zh-CN' else '')
   p.keyboard.press('Control+j')
   check(lang+' panel')
   p.keyboard.press('Control+j')
   if w in [390,735,941,1280]:
    p.keyboard.press('Control+,')
    p.wait_for_selector('#modelDesk')
    p.click('#advanced summary')
    p.locator('#temperature').scroll_into_view_if_needed()
    p.locator('#temperature').click(trial=True)
    check(lang+' settings','small-model' if w==390 and lang=='zh-CN' else '')
    p.keyboard.press('Escape')
    p.wait_for_selector('#modal',state='hidden')
   if w in [390,941]:
    for name in ['myProfile','vault','access','commands']:
     p.evaluate("id=>document.getElementById(id).click()",name)
     p.wait_for_selector('#modal')
     check(lang+' '+name)
     p.keyboard.press('Escape')
     p.wait_for_selector('#modal',state='hidden')
 size(390,330)
 p.evaluate("document.querySelector('#providerText').textContent='LongModelName'.repeat(15)")
 files=[dict(name=str(i)+'_verylongfilename_story_'*4+'.txt',mimeType='text/plain',buffer=b'Demo') for i in range(8)]
 p.set_input_files('#attachments',files)
 p.wait_for_selector('[data-remove="7"]',state='attached')
 for w,h in [(390,330),(760,490),(941,520),(1210,700)]:
  size(w,h)
  check('8 attachments + model ID','attachments' if w==390 else '')
  p.keyboard.press('Control+j')
  check('8 files + project')
  p.keyboard.press('Control+j')
 p.locator('[data-remove="7"]').click()
 assert p.locator('[data-remove]').count()==7
 size(1150,710)
 p.keyboard.press('Control+,')
 p.wait_for_selector('#modelDesk')
 for w in [690,1020,365,945]:
  size(w,410)
  p.wait_for_timeout(95)
  assert p.get_attribute('#mode','size')==('1' if w<=700 else '10')
  check('model open + resize')
 p.keyboard.press('Escape')
 cdp.send('Emulation.clearDeviceMetricsOverride')
 print('Total layouts',count,'failed',len(failed))
 assert not failed,failed[:5]
if __name__=='__main__':
 with sync_playwright() as ctl,tempfile.TemporaryDirectory(prefix='TsukuruZoom-',ignore_cleanup_errors=True) as tmp:
  run(ctl,Path(tmp),'zoom',scenario)
 print('Desktop zoom PASS')
