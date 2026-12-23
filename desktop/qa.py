"""Exercise the real Windows executable on disposable accounts with no remote models."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import ctypes as c,os,psutil,shutil,subprocess as sp,sys,tempfile,time,secrets,socket,urllib.request,json
from ctypes import wintypes as w
here=Path(__file__).resolve().parent
exe=here/'build/Tsukuru.exe'
old=here.parent.parent/'outputs/Tsukuru'
shots=here/'screens'
shots.mkdir(exist_ok=True)
user=c.windll.user32
callback=c.WINFUNCTYPE(w.BOOL,w.HWND,w.LPARAM)
def windows(pid):
 result=[]
 @callback
 def enum(hwnd,l):
  n=w.DWORD()
  user.GetWindowThreadProcessId(hwnd,c.byref(n))
  if n.value==pid and user.IsWindowVisible(hwnd):
   cls=c.create_unicode_buffer(200)
   user.GetClassNameW(hwnd,cls,200)
   result.append((hwnd,cls.value))
  return True
 user.EnumWindows(enum,0)
 return result
def check_icons(pid):
 class IconInfo(c.Structure):
  _fields_=[('icon',w.BOOL),('x',w.DWORD),('y',w.DWORD),('mask',w.HBITMAP),('color',w.HBITMAP)]
 class Bitmap(c.Structure):
  _fields_=[('kind',w.LONG),('width',w.LONG),('height',w.LONG),('stride',w.LONG),('planes',w.WORD),('bpp',w.WORD),('bits',c.c_void_p)]
 window=next(h for h,cls in windows(pid) if 'WindowsForms' in cls)
 dpi=user.GetDpiForWindow(window)
 user.SendMessageW.restype=w.LPARAM
 for kind,metric in [(0,49),(1,11)]:
  icon=user.SendMessageW(window,0x7F,kind,0)
  info=IconInfo()
  assert icon and user.GetIconInfo(w.HICON(icon),c.byref(info))
  try:
   bitmap=Bitmap()
   gdi=c.windll.gdi32
   assert gdi.GetObjectW(w.HBITMAP(info.color),c.sizeof(bitmap),c.byref(bitmap))
   expected=user.GetSystemMetricsForDpi(metric,dpi)
   print('WM_GETICON',kind,'DPI',dpi,'expected',expected,'actual',bitmap.width,bitmap.height)
   assert bitmap.width==bitmap.height==expected
  finally:
   gdi.DeleteObject(w.HBITMAP(info.mask))
   gdi.DeleteObject(w.HBITMAP(info.color))
def dialog(pid):
 for h,kind in windows(pid):
  if kind!='#32770':continue
  texts=[]
  @callback
  def child(hwnd,l):
   msg=c.create_unicode_buffer(240)
   user.SendMessageW(hwnd,13,239,msg)
   if msg.value and 'http' not in msg.value:texts.append(msg.value)
   return True
  user.EnumChildWindows(h,child,0)
  user.PostMessageW(h,16,0,0)
  raise AssertionError('Native startup dialog '+repr(texts))
def close(proc):
 for h,kind in windows(proc.pid):
  if 'WindowsForms' in kind:user.PostMessageW(h,16,0,0)
 try:proc.wait(timeout=7)
 except sp.TimeoutExpired:
  sp.run(['taskkill.exe','/F','/T','/PID',str(proc.pid)],capture_output=True,creationflags=sp.CREATE_NO_WINDOW)
  raise
def run(ctl,t,mode,scenario=None,live=False,fixture=''):
 base=t/'应用 数据'
 root=base/'Tsukuru'
 base.mkdir(exist_ok=True)
 program=t/'无外部依赖'/'Tsukuru.exe'
 program.parent.mkdir(exist_ok=True)
 if not program.exists():shutil.copy2(exe,program)
 assert list(program.parent.iterdir())==[program]
 with socket.socket() as sock:
  sock.bind(('127.0.0.1',0))
  port=sock.getsockname()[1]
 env={k:v for k,v in os.environ.items() if not k.upper().startswith(('DEEPSEEK','RMA_','NODE_','TSUKURU','WEBVIEW2_'))}
 env.update(LOCALAPPDATA=str(base),TEMP=str(t),TMP=str(t))
 if fixture:env['RMA_LOCAL_URL']=fixture
 if live:
  env['DEEPSEEK_API_KEY']=os.environ['DEEPSEEK_API_KEY']
  env['TSUKURU_ENV_ACCOUNT']='Studio'
 pw=secrets.token_urlsafe(20)
 if mode=='upgrade':
  node=shutil.which('node.exe')
  assert json.loads((old/'package.json').read_text('utf8'))['version']=='0.5.0'
  sp.run([node,'--input-type=module','-e',"import {accountBase,createAccount} from './lib/accounts.mjs';const {store}=await createAccount(accountBase,'Studio',process.env.QAPW);store.save('language','en');store.close()"],cwd=old,env={**env,'QAPW':pw},check=True,creationflags=sp.CREATE_NO_WINDOW)
 env.update(PATH=r'C:\Windows\System32;C:\Windows;C:\Windows\System32\WindowsPowerShell\v1.0',WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port='+str(port))
 assert not shutil.which('node.exe',path=env['PATH'])
 args=dict(cwd=program.parent,env=env,creationflags=sp.CREATE_NO_WINDOW)
 started=time.monotonic()
 proc=sp.Popen([program,'--demo'],**args)
 node=None
 try:
  endpoint='http://127.0.0.1:'+str(port)
  for i in range(150):
   dialog(proc.pid)
   if proc.poll()!=None:raise RuntimeError('Launch failed '+str(proc.returncode))
   try:
    with urllib.request.urlopen(endpoint+'/json/list',timeout=.35) as r:
     if any(p['type']=='page' and p['url'].startswith('http://127.0.0.1:') for p in json.load(r)):break
   except OSError:pass
   time.sleep(.08)
  else:raise AssertionError(('No WebView',windows(proc.pid)))
  br=ctl.chromium.connect_over_cdp(endpoint,timeout=5000)
  page=next(page for ctx in br.contexts for page in ctx.pages if page.url.startswith('http://127.0.0.1:'))
  page.set_default_timeout(7500)
  errors=[]
  page.on('pageerror',lambda e:errors.append(type(e).__name__))
  if mode not in ('warm','repair'):
   page.wait_for_selector('#userID')
   print(mode,'login ready ms',int(1000*(time.monotonic()-started)),flush=True)
   page.wait_for_timeout(480)
   if mode=='cold':
    check_icons(proc.pid)
    page.screenshot(path=shots/'login-card.png',scale='css')
    for _ in range(10):
     page.keyboard.press('Control+=')
     page.wait_for_timeout(65)
    page.wait_for_timeout(260)
    print('Login zoom',page.evaluate('[innerWidth,innerHeight,devicePixelRatio]'))
    assert page.evaluate('document.querySelector("#loginCard").getBoundingClientRect().top>=0&&document.querySelector("#loginPage").scrollWidth<=innerWidth+1')
    page.locator('#enter').scroll_into_view_if_needed()
    page.keyboard.press('Control+0')
    page.wait_for_timeout(250)
   page.fill('#userID','Studio')
   page.fill('#pass',pw)
   if mode!='upgrade':page.fill('#pass2',pw)
   else:assert not page.locator('#pass2').count()
   page.check('#trustDevice')
   page.click('#enter')
   if mode!='upgrade':page.click('#acknowledge')
  page.wait_for_selector('.welcome')
  assert page.locator('#myName').text_content()=='Studio'
  assert (root/'remember.bin').exists()
  assert (root/'config/reset.cmd').exists()
  assert '#' not in page.url
  if mode=='upgrade':assert page.input_value('#language')=='en'
  if mode in ('warm','repair'):print(mode,'auto login ready ms',int(1000*(time.monotonic()-started)))
  app=next((root/'app').glob('0.9.0-*'))
  node=next(p for p in psutil.Process(proc.pid).children(recursive=True) if p.name()=='node.exe')
  assert Path(node.exe()).samefile(app/'runtime/node.exe')
  assert Path(node.parent().exe()).samefile(app/'host/TsukuruHost.exe')
  print(mode,'bundled Python, engine and encrypted account OK')
  if scenario:scenario(page,t)
  if mode=='cold':
   if (app/'runtime/ffmpeg.exe').exists():assert sp.check_output([app/'runtime/ffmpeg.exe','-version'],env=env,creationflags=sp.CREATE_NO_WINDOW).startswith(b'ffmpeg version')
   original=node.pid
   second=sp.run([program],**args,timeout=4)
   assert second.returncode==0 and node.is_running()
   assert [p.pid for p in psutil.Process(proc.pid).children(recursive=True) if p.name()=='node.exe']==[original]
   print('Singleton OK')
   if 'probe' not in sys.argv:
    print('CSS width / DPR',page.evaluate('[innerWidth,devicePixelRatio]'))
    page.screenshot(path=shots/'home.png',scale='css')
    page.keyboard.press('Control+k')
    page.wait_for_selector('#commandSearch')
    page.screenshot(path=shots/'menu.png',scale='css')
    page.fill('#commandSearch','Models' if page.input_value('#language')=='en' else '模型')
    page.keyboard.press('Enter')
    page.wait_for_selector('#modelDesk')
    page.keyboard.press('Escape')
    page.wait_for_selector('#modal',state='hidden')
    wide=page.evaluate('innerWidth>940')
    page.keyboard.press('Control+b')
    page.wait_for_selector('#left',state='hidden' if wide else 'visible')
    page.keyboard.press('Control+b')
    page.wait_for_selector('#left',state='visible' if wide else 'hidden')
    page.keyboard.press('Control+j')
    page.wait_for_selector('#right')
    page.keyboard.press('Control+j')
    page.keyboard.press('Control+n')
    page.wait_for_selector('#prompt:focus')
    page.keyboard.press('Control+Shift+p')
    page.wait_for_selector('#commandSearch')
    page.keyboard.press('ArrowDown')
    assert page.locator('#commandList [aria-selected=true]').count()==1
    page.keyboard.press('Escape')
    print('Native shortcuts, command search, inspector, new session OK')
  if mode=='repair':
   assert (app/'web/ui.js').read_bytes()==(here.parent/'rma/web/ui.js').read_bytes()
   print('Damaged asset restored. Account preserved.')
  assert not errors,errors
 finally:
  close(proc)
 assert proc.returncode==0 and node and not node.is_running()
 assert (root/'window.txt').exists()
 print(mode,'clean shutdown OK',flush=True)
 time.sleep(.45)
if __name__=='__main__':
 with sync_playwright() as ctl,tempfile.TemporaryDirectory(prefix='TsukuruQA-',ignore_cleanup_errors=True) as tmp:
  t=Path(tmp)
  run(ctl,t,'cold')
  if 'probe' not in sys.argv:
   run(ctl,t,'warm')
   next((t/'应用 数据/Tsukuru/app').glob('*/web/ui.js')).write_text('damage','utf8')
   run(ctl,t,'repair')
   if old.exists():
    (t/'from050').mkdir()
    run(ctl,t/'from050','upgrade')
 print('Desktop QA PASS')
