"""Exercise the packaged project creation flow on a clean local account."""
from qa import *
def scenario(page,t):
 page.set_default_timeout(18000)
 def see(sel):
  page.locator(sel).first.wait_for(state='visible')
 page.keyboard.press('Control+o')
 see('#newMV')
 folder=t/'test game creation'
 page.fill('#rootIn',str(folder))
 page.click('#newMV')
 page.locator('#newMV').wait_for(state='hidden')
 assert (folder/'Game.rpgproject').is_file()
 assert all(v==0 for v in json.loads((folder/'data/Map001.json').read_text('utf8'))['data'])
 assert not list((folder/'audio/bgm').glob('*.ogg'))
 print('Blank MV, editor manifest and empty map OK')
 if not page.is_visible('#cellMode'):page.click('#panel')
 see('#cellMode')
 page.click('#cellMode')
 page.click('#grid')
 see('.cellTable')
 assert page.locator('.cellTable').count()>=2
 page.click('#insertCell')
 assert '(' in page.input_value('#prompt')
 page.click('#connect')
 see('#editorPlay')
 print('Cell inspection, coordinates and native play controls OK')
 page.keyboard.press('Escape')
 page.keyboard.press('Control+k')
 page.keyboard.press('Escape')
 page.locator('#lib').evaluate('b=>b.click()')
 see('[data-guide="layers"]')
 assert page.locator('[data-guide]').count()==22
 print('22 workflows OK')
if __name__=='__main__':
 with sync_playwright() as ctl,tempfile.TemporaryDirectory(prefix='TsukuruWorld-',ignore_cleanup_errors=True) as tmp:
  run(ctl,Path(tmp),'world',scenario)
