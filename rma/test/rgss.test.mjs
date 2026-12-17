import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {Project} from '../lib/project.mjs'
import {definitions,invoke} from '../lib/agent.mjs'
import {identify,capabilities} from '../lib/engines.mjs'
import {unpack,pack,object,table,string} from '../lib/marshal.mjs'
import {archivePreview} from '../lib/diff.mjs'
import {fileStamp} from '../lib/live.mjs'
import {profiles} from '../lib/rgss-native.mjs'

function grid(x,y,z,cells){
 const raw=Buffer.alloc(20+x*y*z*2)
 ;[z>1?3:y>1?2:1,x,y,z,cells.length].forEach((v,i)=>raw.writeUInt32LE(v,4*i))
 cells.forEach((c,i)=>raw.writeUInt16LE(c,20+i*2))
 return {tag:'u',name:'Table',raw}
}
function seed(t,v){
 const base=mkdtempSync(path.join(tmpdir(),'rgss-fixture-'))
 t.after(()=>rmSync(base,{recursive:true,force:true}))
 const root=path.join(base,'Test'),xp=v==='XP'
 mkdirSync(path.join(root,'Data'),{recursive:true})
 const {marker,ext}=profiles[v]
 writeFileSync(path.join(root,marker),v)
 writeFileSync(path.join(root,'Game.ini'),'[Game]\nTitle=Test\n')
 const put=(name,obj)=>writeFileSync(path.join(root,'Data',name+ext),pack(obj))
 const hash=pairs=>({tag:'{',pairs:new Map(pairs)})
 put('MapInfos',hash([[1,object('RPG::MapInfo',{'@name':string('Map')})]]))
 put('System',object('RPG::System',{'@start_map_id':1,'@start_x':1,'@start_y':1}))
 put('CommonEvents',[null])
 const ts=xp?{'@passages':grid(3,1,1,[0,0,15]),'@priorities':grid(3,1,1,[5,0,1])}:{'@flags':grid(3,1,1,[16,0,15])}
 put('Tilesets',[null,object('RPG::Tileset',{'@id':1,...ts})])
 const cells=Array(9*(xp?3:4)).fill(0)
 cells.fill(1,0,9);cells[19]=2
 if(!xp)cells[27]=0x301
 put('Map001',object('RPG::Map',{'@width':3,'@height':3,'@tileset_id':1,'@events':hash([]),'@data':grid(3,3,xp?3:4,cells),'@custom':string('keep me')}))
 return {root,base}
}
test('Marshal 4.8 handles signed fixnums, links, binary strings, ivars and malformed input',()=>{
 const str=string('森の家')
 const x=[-65537,-256,-124,-123,0,122,123,255,256,65536,str,str,string(Buffer.from([0,255]),false)]
 const r=unpack(pack(x))
 assert.deepEqual(r.slice(0,10),x.slice(0,10))
 assert.equal(r[10],r[11])
 assert.deepEqual(pack(r),pack(x))
 assert.throws(()=>unpack(Buffer.from([4,8,64,9])),/link/)
 assert.throws(()=>unpack(Buffer.from([4,8,91,6])),/count/)
 assert.throws(()=>unpack(Buffer.from([4,8,85])),/unsupported/)
})
test('detector rejects ambiguous roots',()=>{
 assert.throws(()=>identify(['Game.rxproj','Game.rvproj2']))
 assert.equal(identify(['GAME.RVPROJ2']),'VXAce')
 assert.equal(identify(['Game.rxproj']),'XP')
})
for(const v of ['XP','VXAce']){
 test(v+' loads map, projects collision, applies event and restores text in the native format',async t=>{
  const {root,base}=seed(t,v)
  const p=new Project(root)
  assert.equal(p.version,v)
  assert.deepEqual(capabilities(p).actions,['openEditor','start'])
  const tools=definitions([],p).map(t=>t.name)
  assert.ok(tools.includes('rgss_playtest')&&!tools.includes('rgss_create')&&!tools.includes('draft_plugin'))
  assert.equal(p.run('inspect_cell',{mapId:1,x:1,y:1}).directions.find(r=>r.d===8).pass,false)
  const e=await invoke(p,[],'draft_event',{mapId:1,type:'npc',name:'Gate',text:'Open?',repeatText:'Yes.',x:1,y:2})
  assert.equal(e.file,'Data/Map001'+profiles[v].ext)
  assert.ok(archivePreview(p,0).changes.length>0)
  const backup=p.apply(base,p.rev)
  const from=name=>readFileSync(path.join(backup,name,e.file))
  assert.notDeepEqual(from('before'),from('after'))
  const raw=unpack(from('after')).fields
  assert.equal(raw['@custom'].raw.toString(),'keep me')
  assert.equal(table(raw['@data']).dims[2],v==='XP'?3:4)
  const next=new Project(root)
  assert.equal(next.get(1).events[1].pages[1].conditions.selfSwitchValid,true)
  assert.equal(next.get(1).events[1].pages[0].list[1].parameters[0],'Open?')
  next.run('revise_event',{mapId:1,eventId:1,page:1,line:2,type:'text',oldText:'Open?',text:'Hello!'})
  next.apply(base,next.rev)
  assert.equal(new Project(root).get(1).events[1].pages[0].list[1].parameters[0],'Hello!')
 })
 test(v+' detects concurrent changes and limits native tile layers',async t=>{
  const {root,base}=seed(t,v),p=new Project(root)
  const a={mapId:1,x:1,y:1,layer:3,before:0,after:1}
  assert.throws(()=>p.run('revise_tile',a))
  if(v==='VXAce'){
   assert.equal(p.get(1).data[45],3)
   assert.equal(p.get(1).data[36],1)
   p.run('revise_tile',{...a,x:0,y:0,layer:5,before:3,after:8})
   p.apply(base,p.rev)
   const n=new Project(root)
   assert.equal(n.get(1).data[45],8)
   assert.equal(n.get(1).data[36],1)
  }else assert.throws(()=>p.run('revise_tile',{...a,layer:5}))
  const q=new Project(root),stamp=fileStamp(q)
  q.run('revise_tile',{...a,layer:0,before:1,after:2})
  writeFileSync(path.join(root,q.mapFile(1)),'changed externally')
  assert.notEqual(fileStamp(q),stamp)
  assert.throws(()=>q.apply(base,q.rev),/源工程/)
  await assert.rejects(invoke(q,[],'rgss_save',{}))
 })
}
