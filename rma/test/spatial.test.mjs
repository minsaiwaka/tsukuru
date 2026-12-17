import assert from 'node:assert/strict'
import test from 'node:test'
import {Project} from '../lib/project.mjs'
import {invoke} from '../lib/agent.mjs'
import {attempt,confirm,inspectCell,eventMove,buildMap,snapshot} from '../lib/spatial.mjs'
import {verifyCues} from '../lib/presentation.mjs'
import {retainChecks} from '../lib/playback.mjs'
import {recordEvidence} from '../lib/policy.mjs'
import {readPlugins,encodePlugins} from '../lib/plugin-file.mjs'
import {guide,workshopHint} from '../lib/curriculum.mjs'

function empty(){
 const p=new Project()
 const m=p.get(1)
 m.events=[null]
 m.data.fill(0);m.data.fill(1,0,m.width*m.height)
 p.tiles[1].flags=[16,0,15,16|15,128|15,2,4]
 p.system.startX=2;p.system.startY=3
 const tile=(x,y,id,z=0)=>m.data[(z*m.height+y)*m.width+x]=id
 const npc=(x,y)=>{const row=p.add({mapId:1,name:'A',x,y,type:'npc',text:'Test'});return p.get(1).events[row.eventId]}
 return {p,m,tile,npc,g:o=>buildMap(p,1,snapshot(p,o))}
}
test('star overlay is visible without replacing the underlying entry mask, shadow or region',()=>{
 const {p,tile}=empty()
 tile(3,3,3,3);tile(3,3,5,1);tile(3,3,8,4);tile(3,3,46,5)
 const v=inspectCell(p,{mapId:1,x:3,y:3})
 assert.equal(v.first.tileId,5)
 assert.equal(v.region,46);assert.equal(v.shadow,8)
 assert.equal(v.draw.at(-1).z,4)
 assert.equal(v.directions.find(t=>t.d===4).exit,false)
 const d=inspectCell(p,{mapId:1,x:2,y:3}).directions.find(t=>t.d===6)
 assert.equal(d.exit,true);assert.equal(d.enter,false);assert.equal(d.pass,false)
})
test('counter checks here, front and beyond in engine order',()=>{
 const {tile,g,npc}=empty()
 tile(3,3,4,2)
 npc(4,3)
 assert.equal(confirm(g(),2,3,6).action,'counter')
 npc(3,3)
 assert.equal(confirm(g(),2,3,6).hits[0].id,2)
 npc(2,3).pages[0].priorityType=0
 assert.equal(confirm(g(),2,3,6).action,'here')
})
test('same-level collision starts touch, below uses step, event approach uses its own trigger',()=>{
 const {g,npc}=empty()
 const page=npc(3,3).pages[0]
 page.trigger=2
 assert.equal(attempt(g(),2,3,6).action,'bump')
 assert.equal(eventMove(g(),g().all.get(1),4,{x:2,y:3}).starts,true)
 page.through=true
 assert.equal(attempt(g(),2,3,6).hits.length,0)
 page.priorityType=0
 assert.equal(attempt(g(),2,3,6).hits[0].id,1)
 page.through=false;page.image.tileId=2
 assert.equal(g().cell(3,3).first.eventId,1)
 assert.equal(attempt(g(),2,3,6).hits.length,0)
})
test('a condition on every channel must match before a higher nonblocking page replaces a blocker',()=>{
 const {npc,g}=empty()
 const e=npc(3,3),page=structuredClone(e.pages[0])
 page.through=true
 Object.assign(page.conditions,{actorValid:true,actorId:2,itemValid:true,itemId:1,switch1Valid:true,switch1Id:1,selfSwitchValid:true,selfSwitchCh:'B',variableValid:true,variableValue:2,variableId:1})
 e.pages.push(page)
 const on={actors:[2],items:[{id:1,count:1}],switches:[1],selfSwitches:[{mapId:1,eventId:1,channel:'B'}],variables:[{id:1,value:2}]}
 assert.equal(g(on).all.get(1).index,2)
 for(const field of Object.keys(on))assert.equal(g({...on,[field]:[]}).all.get(1).index,1)
})
test('exact page and layer changes preserve unrelated fields and reject stale originals',async()=>{
 const {p,npc}=empty()
 const e=npc(3,3),before={priorityType:1,trigger:0,through:false}
 const a={mapId:1,eventId:1,page:1,before,after:{...before,trigger:1}}
 await invoke(p,[],'revise_page',a)
 await assert.rejects(invoke(p,[],'revise_page',a),/原始/)
 assert.deepEqual(p.get(1).events[1].pages[0].list,e.pages[0].list)
 const region={mapId:1,x:4,y:3,layer:5,before:0,after:12}
 await invoke(p,[],'revise_tile',region)
 await assert.rejects(invoke(p,[],'revise_tile',region),/旧值/)
 assert.equal(p.verify().maps[0].cells,1)
 p.get(1).data[0]=2
 assert.throws(()=>p.verify(),/未声明/)
})
test('a nearby action is insufficient when the requested page or interaction cannot be reached',async()=>{
 const {p,npc,tile}=empty()
 npc(4,3)
 const run=extra=>invoke(p,[],'trace_quest',{steps:[{mapId:1,eventId:1,...extra}]})
 assert.ok((await run({})).complete)
 assert.equal((await run({page:2})).complete,false)
 for(const [x,y] of [[4,2],[3,3],[4,4],[5,3]])tile(x,y,2)
 assert.equal((await run({})).complete,false)
})
test('scene proof needs audible buffer, visible portrait, elapsed frames and released control',()=>{
 const cues=[{seq:1,frame:12,type:'audio',channel:'bgs',volume:.4,playing:true},{seq:2,frame:21,type:'dialogue',brightness:255,pictures:[{name:'Test',visible:true,exposed:3}]},{seq:3,frame:60,type:'control',brightness:255,pictures:[]}]
 const expect=[{type:'audio',channel:'bgs'},{type:'dialogue',portrait:'Test',minFrames:8},{type:'control',absent:'Test'}]
 assert.ok(verifyCues({cues},{expect}).complete)
 for(const mutate of [r=>r[0].volume=0,r=>r[0].playing=false,r=>r[1].pictures[0].exposed=0,r=>r[1].frame=14,r=>r[2].transparent=true,r=>r[2].pictures=r[1].pictures]){
  const v=structuredClone(cues);mutate(v)
  assert.equal(verifyCues({cues:v},{expect}).complete,false)
 }
 assert.throws(()=>verifyCues({cues,stale:true},{expect}))
})
test('removing failed assertions never earns a live receipt, corrected order can pass',()=>{
 const s={evidence:[]},p={edits:[]},a={mode:'editor',steps:[{mapId:1,eventId:1}],expect:[{type:'lit'},{type:'black'}]}
 retainChecks(s,a,{started:true,complete:false,summary:'failed'})
 const r=retainChecks(s,{...a,expect:a.expect.slice(0,1)},{started:true,complete:true,summary:'one'})
 assert.equal(r.complete,false)
 recordEvidence(s,'live_quest',r,{},'a',p)
 assert.equal(s.evidence.length,0)
 const repaired=retainChecks(s,{...a,expect:a.expect.slice().reverse()},{started:true,complete:true,summary:'both'})
 assert.ok(repaired.complete);assert.deepEqual(Object.values(s.playStatus),[''])
})
test('plugin manifest keeps an independent declaration line for the Windows MV editor',()=>{
 const source=encodePlugins([{name:'A',status:false,parameters:{}}])
 assert.ok(readPlugins(source).standard)
 assert.equal(readPlugins('var $plugins = [];').standard,false)
 assert.ok(source.includes('var $plugins =\n[\n'))
})
test('art and event teaching are routed to specific workflow checks',()=>{
 for(const [keyword,topic] of [['碰撞','layers'],['立绘','portrait'],['过场','staging'],['事件页','triggers'],['环境声','sound']]){
  assert.ok(workshopHint(keyword).includes(topic))
  assert.equal(guide({version:'MV'},topic).steps.length,3)
 }
})
test('demo mode refuses native playback and mass map replacement',async()=>{
 const p=new Project()
 await assert.rejects(invoke(p,[],'live_quest',{mode:'editor',steps:[{mapId:1,eventId:1}]}),/MV/)
 await assert.rejects(invoke(p,[],'draft_world',{title:'Test',start:{mapId:1,x:2,y:2},party:[1],maps:[{width:12,height:8,name:'A',tilesetId:1,floor:1}]}),/空白/)
})


test('batch painting on an existing map is versioned by layer content and replays across a new session',async()=>{
 const {p}=empty(),{p:other}=empty()
 const grid=await invoke(p,[],'map_grid',{mapId:1})
 const args={mapId:1,revision:grid.revision,rectangles:[{x:0,y:0,w:3,layer:4,tile:7}]}
 const first=await invoke(p,[],'draft_tiles',args)
 assert.notEqual(first.revision,args.revision)
 await assert.rejects(invoke(p,[],'draft_tiles',args),/revision/)
 assert.equal((await invoke(other,[],'draft_tiles',args)).revision,first.revision)
 await invoke(p,[],'revise_tile',{mapId:1,x:2,y:0,layer:4,before:7,after:3})
 assert.equal(p.verify().maps[0].cells,3)
 assert.deepEqual(p.get(1).events,other.get(1).events)
})
test('production checks distinguish older playtests from the current map',async()=>{
 const {productionReview}=await import('../lib/production-review.mjs')
 const {p}=empty()
 p.newWorld=true
 const a=productionReview(p,{sessions:[{complete:true,revision:0,steps:[[1,1,'win']],expect:[]} ]},'实测战斗和立绘')
 assert.ok(a.gaps.some(s=>s.includes('立绘')))
 assert.ok(!a.gaps.some(s=>s.includes('战斗')))
 const b=productionReview(p,{sessions:[{complete:true,revision:2,steps:[[1,1,'win']]}]},'实测战斗')
 assert.ok(b.gaps.some(s=>s.includes('战斗')))
})

test('repeated atlas queries switch a new project to map drawing, then release normal tools',async()=>{
 const {focusStage,workshop}=await import('../lib/workshop.mjs')
 const {p,tile}=empty()
 p.maps.delete(2);p.newWorld=true
 const s={groups:Array.from({length:3},()=>({message:{tool_calls:[{function:{name:'tileset_catalog'}}]}}))}
 assert.equal(focusStage(p,s),'layout')
 const view=workshop(p,s,'layout',['draft_tiles','tileset_catalog','project'].map(name=>({name})))
 assert.deepEqual(view.offered.map(t=>t.name),['draft_tiles','project'])
 assert.match(view.hint,/revision/)
 tile(1,1,2)
 assert.equal(focusStage(p,s),undefined)
})
