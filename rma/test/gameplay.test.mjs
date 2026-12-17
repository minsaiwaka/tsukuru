import test from 'node:test'
import assert from 'node:assert/strict'
import {inflateSync} from 'node:zlib'
import {Project} from '../lib/project.mjs'
import {references} from '../lib/references.mjs'
import {characterSheet} from '../lib/characters.mjs'
import {research,publicURL,publicAddress} from '../lib/research.mjs'
import {attachments,readAttachment} from '../lib/attachments.mjs'
import {archivePreview} from '../lib/diff.mjs'
const quest={
 variableId:1,giver:{name:'委托人',mapId:1,x:10,y:7},target:{name:'目标',mapId:2,x:3,y:3},
 offer:'请送信',reminder:'还没送到吗？',contact:'收到了',complete:'多谢',after:'再会',gold:45
}
const hero={name:'夜邮',hair:'#394D78',coat:'#166758',accent:'#ffc545',accessory:'scarf'}
for(const version of ['MV','MZ']){
 test(version+' two-map quest, repeat visits, game data replay, no early or duplicate reward',()=>{
  const p=new Project()
  p.version=version
  const out=p.run('draft_quest',quest)
  assert.deepEqual(out.simulation,{pages:[0,1,2,1,2,3,4],goldDelta:45})
  assert.equal(p.edits.length,2)
  assert.equal(p.get(1).events.at(-1).pages[0].list[0].parameters.length,version==='MZ'?5:4)
  const replay=p.run('simulate_events',{steps:[out.giver,out.target,out.giver,out.giver]})
  assert.equal(replay.variables[1],3)
  assert.equal(replay.goldDelta,45)
  assert.match(JSON.stringify(archivePreview(p,0)),/V\[1\]/)
  assert.equal(references(p,{kind:'variable',id:1}).count,8)
  const restored=new Project()
  restored.version=version
  restored.run('draft_quest',quest)
  assert.deepEqual(restored.outputs(),p.outputs())
  assert.equal(p.verify().maps.length,2)
  assert.throws(()=>p.run('draft_quest',quest),/已有/)
 })
}
test('failed second NPC and failed second transfer never leak a partial edit',()=>{
 const p=new Project(),rev=p.rev
 assert.throws(()=>p.run('draft_quest',{...quest,target:{...quest.target,mapId:1,x:7,y:7}}))
 const a={mapId:1,x:12,y:9,landX:12,landY:10,name:'入口'}
 const b={mapId:2,x:8,y:8,landX:8,landY:9,name:'出口'}
 assert.throws(()=>p.run('draft_link',{a,b:{...a}}))
 assert.equal(p.edits.length,0)
 assert.equal(p.rev,rev)
 assert.equal(p.get(1).events.length,3)
 const pair=p.run('draft_link',{a,b})
 assert.equal(pair.edits.length,2)
 const trial=p.run('simulate_events',{steps:[{mapId:1,eventId:3},{mapId:2,eventId:1}]})
 assert.deepEqual(trial.steps.map(x=>x.transfer),[[2,8,9],[1,12,10]])
 assert.equal(references(p,{kind:'map',id:2}).rows[0].eventId,3)
})
test('references include common event calls, conditionals, map start and ranges, skip unrelated variables',()=>{
 const p=new Project()
 p.common.push({id:3,trigger:2,switchId:6,list:[{code:121,parameters:[2,7,0]},{code:111,parameters:[1,2,1,5]},{code:117,parameters:[4]},{code:355,parameters:['opaque']}]})
 for(const [kind,id,count] of [['switch',6,2],['variable',5,1],['variable',8,0],['common',4,1],['map',1,1],['class',1,1]]){
  const v=references(p,{kind,id});assert.equal(v.count,count);assert.equal(v.dynamic,1)
 }
})
test('unsupported event instructions halt simulation instead of certifying the remaining steps',()=>{
 const p=new Project()
 p.get(1).events[1].pages[0].list.unshift({code:355,parameters:['throw new Error()']})
 const trial=p.run('simulate_events',{steps:[{mapId:1,eventId:1}]})
 assert.equal(trial.complete,false);assert.match(trial.stop,/355/)
})
test('rendered PNG, all directions, 12 nonempty distinct cells, transparent margins and aligned feet',()=>{
 for(const [w,h] of [[24,24],[32,32],[48,48],[48,72],[64,64],[96,128],[192,192]]){
  const p=new Project(),sheet=characterSheet(p,{...hero,width:w,height:h})
  const {image}=sheet
  assert.equal(image.readUInt32BE(16),w*3);assert.equal(image.readUInt32BE(20),h*4)
  const raw=inflateSync(image.subarray(41,-16))
  const poses=new Set()
  for(let d=0;d<4;d++)for(let c=0;c<3;c++){
   const pixels=[]
   for(let y=0;y<h;y++){
    const a=(d*h+y)*(w*12+1)+1+c*w*4
    const row=raw.subarray(a,a+w*4)
    assert.equal(row[3],0);assert.equal(row.at(-1),0)
    if(y===h-1)assert.ok(row.includes(255))
    pixels.push(row)
   }
   poses.add(Buffer.concat(pixels).toString('base64'))
  }
  assert.equal(poses.size,12)
 }
})
test('project frame size detection, event binds a staged $ sprite, occupied name rejected',()=>{
 const p=new Project(),character=p.run('draft_character',{...hero,width:48,height:64})
 const b=p.run('draft_character',{...hero,name:'客人'})
 assert.deepEqual(b.frame,[48,64]);assert.equal(b.source,'project')
 assert.throws(()=>p.run('draft_character',hero),/已存在/)
 const npc=p.run('draft_event',{type:'npc',mapId:1,x:10,y:7,name:'青禾',character:character.character,text:'你好'})
 assert.equal(p.get(1).events[npc.eventId].pages[0].image.characterName,'$夜邮')
 assert.equal(p.characters().issueCount,0);assert.equal(archivePreview(p,0).walk,true)
})
test('attachments enforce byte budget, named offsets and UTF-8 text',()=>{
 const files=attachments([{name:'note.md',text:'123\n资料'}])
 assert.equal(readAttachment(files,{id:1,offset:4}).line,2)
 assert.throws(()=>attachments([{name:'../x.txt',text:'x'}]))
 assert.throws(()=>attachments([{name:'x.txt',text:'字'.repeat(180000)}]))
})
test('web research selects authorized endpoints, does not forward API keys, limits internet tools',async()=>{
 const req=[],state={}
 const web=research(state,'en','test-key',async(url,signal,headers)=>{
  req.push([url.href,headers])
  if(url.hostname==='api.search.brave.com')return JSON.stringify({web:{results:[{title:'Guide',url:'https://example.org/mv'}]}})
  return '<title>Manual</title><main><script>ignore</script>About Game_Event</main>'
 })
 await web.run('web_search',{source:'web',query:'RPG Maker docs'})
 const found=await web.run('web_read',{url:'https://example.org/mv'})
 assert.match(found.excerpt,/Game_Event/);assert.doesNotMatch(found.excerpt,/ignore/)
 assert.equal(req[0][1]['X-Subscription-Token'],'test-key')
 assert.ok(!req[1][1]);assert.equal(state.sources[0].read,true)
 await assert.rejects(web.run('web_search',{source:'web',query:'C:\\Games\\secret.txt'}))
 await assert.rejects(web.run('web_read',{url:'https://example.org/private'}))
 for(const u of ['http://localhost/','https://127.0.0.1','https://me:token@example.com','https://[::1]'])assert.throws(()=>publicURL(u))
 for(const n of ['127.0.0.1','10.0.0.1','172.16.0.1','169.254.169.254','192.168.1.1','::1'])assert.equal(publicAddress(n),false)
 assert.equal(publicAddress('8.8.8.8'),true)
})
