"""Build the Windows x64 app from an isolated Python environment."""
from pathlib import Path
from importlib.metadata import distribution
import sys,hashlib,json,os,shutil,subprocess,zipfile
here=Path(__file__).resolve().parent
src=here/'source' if (here/'source').is_dir() else here.parent/'rma'
deps=here/'deps'
out=here/'build'
version=json.loads((src/'package.json').read_text('utf8'))['version']
files=['rgss.mjs','engine.mjs','package.json','SYSTEM.md','THIRD_PARTY_NOTICES.md','本地账户.md','多模态与平台.md']
pinned={
 'node.exe':'58E74BF02FC5BBACC41DCB8BEF089961CD5BDDD37830B87784E4FC624D145D1F',
 'ffmpeg.exe':'4989001B5BE5D48018A50F081780702647D11FBE8CFA0C644BFAE09D3A4B29D0',
 'WebView2Loader.dll':'2F965E10AED3B356A408978A0E6D74EB86E3E722DD008FA9AD39F68884479E85',
 'Microsoft.Web.WebView2.Core.dll':'E6C517412C245C0F0D65FC494D4F7BF883EBA3CFD7023C3F66CC1FE774EC0A22',
 'Microsoft.Web.WebView2.WinForms.dll':'362EDE7ADC427FF631CD313418D6D331C01EB1F7874A5CA54911130739792145'}
def digest(file):
 with open(file,'rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def components():
 for name,sha in pinned.items():
  if name=='ffmpeg.exe' and '--with-ffmpeg' not in sys.argv:continue
  p=deps/name
  if not p.exists() and name in ['node.exe','ffmpeg.exe']:
   p=Path(os.environ['ProgramFiles'])/'nodejs'/name if name=='node.exe' else Path(os.environ['SystemRoot'])/'System32'/name
  if digest(p).upper()!=sha:raise RuntimeError('SHA-256 mismatch '+name)
  yield 'runtime/'+name,p
 yield 'licenses/Python.txt',Path(sys.base_prefix)/'LICENSE.txt'
 for name in ['aiohttp','aiosignal','aiohappyeyeballs','attrs','frozenlist','multidict','propcache','yarl','idna','typing-extensions','pyinstaller']:
  package=distribution(name)
  for file in package.files or []:
   if '.dist-info/' in str(file) and ('LICENSE' in file.name.upper() or 'COPYING' in file.name.upper()):
    yield 'licenses/'+name+'-'+file.name,Path(package.locate_file(file))
 if '--with-ffmpeg' in sys.argv:yield 'licenses/GPLv3.txt',deps/'GPLv3.txt'
 for name in ['Node-LICENSE.txt','LICENSE.txt','Components.txt']:
  yield 'licenses/'+name,deps/name
def source():
 for name in files:yield name,src/name
 for folder,patterns in dict(lib=['*.mjs','bridge.txt','editor.ps1','rgss-editor.ps1','RgssEditor.cs','rgss-check.rb','presentation.txt'],web=['*.js','*.html','*.css','*.svg'],
   config=['*.mjs','*.cmd'],extensions=['dialogue/plugin.json','dialogue/index.mjs','switches/plugin.json','switches/index.mjs'],
   skills=['rm-battle/SKILL.md','rm-release/SKILL.md','rm-assets/SKILL.md','rm-map-check/SKILL.md','rm-events/SKILL.md','rm-quests/SKILL.md','rm-characters/SKILL.md','rm-balance/SKILL.md','rm-studio/SKILL.md','rm-research/SKILL.md'],
   vendor=['*.mjs','*-LICENSE.txt','references.json','mv-index.json']).items():
  for pat in patterns:
   for p in sorted((src/folder).glob(pat)):yield p.relative_to(src).as_posix(),p
def add(z,k,p):
 if not p.is_file() or p.is_symlink():raise RuntimeError(k)
 info=zipfile.ZipInfo(k,(2020,1,1,0,0,0))
 z.writestr(info,p.read_bytes(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=5)
def csc():
 if os.environ.get('TSUKURU_CSC'):return Path(os.environ['TSUKURU_CSC'])
 for var in ('ProgramFiles','ProgramFiles(x86)'):
  base=Path(os.environ[var])/'Microsoft Visual Studio'
  for p in sorted(base.glob('*/*/MSBuild/Current/Bin/Roslyn/csc.exe'),reverse=True):return p
 raise FileNotFoundError('Install Visual Studio Build Tools with Roslyn, or set TSUKURU_CSC')
def run(*args):
 subprocess.run([str(s) for s in args],check=True,cwd=here)
def build():
 out.mkdir(exist_ok=True)
 if '"'+version+'"' not in (here/'Bootstrap.cs').read_text('utf8'):raise ValueError('Incorrect version')
 runtime=dict(components())
 app=dict(source())
 # Build only from the current interpreter's environment. Keep Python private to this app.
 run(sys.executable,'-m','PyInstaller','--noconfirm','--clean','--onedir','--noupx',
     '--name','TsukuruHost','--distpath',out/'dist','--workpath',out/'pyi','--specpath',out,
     '--exclude-module','nodejs_wheel',src/'server.py')
 host=out/'dist'/'TsukuruHost'
 for file in sorted(host.rglob('*')):
  if file.is_file():app['host/'+file.relative_to(host).as_posix()]=file

 node=runtime['runtime/node.exe']
 for k,p in app.items():
  if k.endswith(('.js','.mjs')):run(node,'--check',p)
 print('Tsukuru',version,'Release | win-x64 |',len(app),'application files')
 compile=[csc(),'/nologo','/optimize+','/debug-','/deterministic+','/codepage:65001','/platform:x64','/r:System.Drawing.dll']
 compile.extend(['/r:System.Xml.dll','/resource:'+str(src/'web/Tsukuru.svg')+',tsukuru.svg'])
 run(*compile,'/define:ICON_BUILD','/target:exe','/out:build/Icon.exe','Icon.cs')
 run(out/'Icon.exe','build/Tsukuru.ico')
 idx=lambda f:''.join(digest(p)+'  '+k+'\n' for k,p in f.items())
 head=idx(runtime)
 base=out/('runtime-'+hashlib.sha256(head.encode()).hexdigest()[:16]+'.zip')
 if not base.exists():
  with zipfile.ZipFile(out/'temp.zip','w') as z:
   for k,p in runtime.items():add(z,k,p)
  (out/'temp.zip').replace(base)
 shutil.copyfile(base,out/'bundle.zip')
 with zipfile.ZipFile(out/'bundle.zip','a') as z:
  for k,p in app.items():add(z,k,p)
 index=head+idx(app)
 (out/'manifest.txt').write_bytes(index.encode())
 with zipfile.ZipFile(out/'bundle.zip') as z:
  if len(z.infolist())!=len(app)+len(runtime):raise ValueError('Bundle count')
  for line in index.splitlines():
   with z.open(line[66:]) as f:
    if hashlib.file_digest(f,'sha256').hexdigest()!=line[:64]:raise ValueError(line[66:])
 run(*compile,'/target:winexe','/win32icon:build/Tsukuru.ico','/win32manifest:app.manifest',
     '/r:System.Windows.Forms.dll','/r:System.IO.Compression.dll',
     '/r:deps/Microsoft.Web.WebView2.Core.dll','/r:deps/Microsoft.Web.WebView2.WinForms.dll',
     '/resource:build/bundle.zip,tsukuru.bundle','/resource:build/manifest.txt,tsukuru.manifest',
     '/out:build/Tsukuru.exe','Bootstrap.cs','Desktop.cs','Startup.cs','Icon.cs')
 exe=out/'Tsukuru.exe'
 print('Bytes',exe.stat().st_size,'SHA256',digest(exe))
if __name__=='__main__':build()
