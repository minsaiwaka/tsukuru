import test from 'node:test'
import assert from 'node:assert/strict'
import {Project} from '../lib/project.mjs'
import {reviewGame,odds,ratedActions} from '../lib/systems.mjs'
import {guide,workshopHint} from '../lib/curriculum.mjs'
import {impact} from '../lib/impact.mjs'
import {archivePreview} from '../lib/diff.mjs'
import {defineGoals,evaluateGoals} from '../lib/goals.mjs'
import {captureProof,drift} from '../lib/ledger.mjs'

function fixture(){
 const p=new Project()
 const enemy={id:1,name:'寄生体',actions:[{skillId:1,conditionType:0,rating:5}],params:[56,5]}
 const troop={id:1,name:'警报',members:[{enemyId:1,hidden:false}],pages:[]}
 p.db={...p.db,Skills:[null,{id:1,name:'电击',mpCost:2,stypeId:1}],Enemies:[null,enemy],Troops:[null,troop,{...troop,id:2}]}
 p.originalDb={...p.db}
 const m=p.get(1)
 m.encounterList=[{troopId:1,weight:6,regionSet:[]}]
 m.encounterStep=30
 m.data[5*m.width*m.height+100]=7
 return p
}
const order={variableId:1,troopId:1,gold:30,intro:{mapId:1,x:1,y:1,text:'夜班开始。'},
 giver:{mapId:1,x:10,y:8,name:'护士'},target:{mapId:2,x:8,y:7,name:'寄生体'},
 offer:'检查病房。',reminder:'去病房。',before:'隔离中。',challenge:'开战',win:'胜利',lose:'请重试',escape:'撤退',complete:'结算',after:'再见'}
for(const version of ['MV','MZ'])test(version+' battle quest uses native battle branches, loss retry, escape and once-only settlement',()=>{
 const p=fixture();p.version=version
 const a=p.run('draft_battle_quest',order)
 assert.deepEqual(a.simulation.pages,[1,1,2,2,2,2,2,3,3,4])
 const {giver:g,target:e}=a
 const sim=p.run('simulate_events',{steps:[g,{...e,outcome:'lose'},g,{...e,outcome:'win'},g,g]})
 assert.deepEqual(sim.steps.map(t=>t.page),[1,2,2,2,3,4])
 assert.equal(sim.steps[1].recover,true)
 assert.equal(sim.goldDelta,30)
 assert.equal(p.run('simulate_events',{steps:[g,e]}).complete,false)
 const intro=p.get(1).events[a.intro.eventId]
 assert.equal(intro.pages[0].trigger,3)
 assert.equal(intro.pages[1].conditions.selfSwitchValid,true)
 assert.equal(intro.pages[0].list.find(c=>c.code===101).parameters.length,version==='MV'?4:5)
 assert.equal(reviewGame(p,{scope:'events'}).counts.warn,0)
 assert.equal(p.verify().maps.length,2)
 assert.ok(impact(p,{kind:'skill',id:1,depth:5,direction:'in'}).rows.some(r=>r.from==='event:2/1'&&r.relation==='battle'))
})
test('incomplete enemy configuration or occupied last tile never leaks a partial quest',()=>{
 const p=fixture(),rev=p.rev
 assert.throws(()=>p.run('draft_battle_quest',{...order,troopId:20}))
 assert.throws(()=>p.run('draft_battle_quest',{...order,target:order.giver}))
 assert.equal(p.edits.length,0)
 assert.equal(p.rev,rev)
 assert.equal(p.get(1).events.length,3)
})
test('map and region overlap count together and updates preserve unrelated event evidence',()=>{
 const p=fixture(),state={before:0}
 const args={mapId:1,troopId:2,weight:2,region:7}
 defineGoals(state,p,[{kind:'encounter',...args}])
 assert.equal(evaluateGoals(p,state).met,0)
 p.run('draft_encounter',args)
 assert.equal(evaluateGoals(p,state).met,1)
 assert.deepEqual(odds(p.get(1),7).map(t=>t.percent),[75,25])
 assert.deepEqual(odds(p.get(1),0).map(t=>t.percent),[100])
 assert.match(archivePreview(p,0).changes[0].after,/troopId/)
 const proof=captureProof(p,0)
 p.run('draft_event',{...order.giver,type:'npc',text:'你好'})
 assert.deepEqual(drift(p,proof),[])
 assert.throws(()=>p.run('draft_encounter',{...args,region:8}))
 assert.throws(()=>p.run('draft_encounter',args))
})
test('level checks distinguish learning and command availability',()=>{
 const p=fixture(),state={before:0},args={classId:1,skillId:1,level:5}
 defineGoals(state,p,[{kind:'learning',...args}])
 p.run('draft_learning',args)
 assert.equal(evaluateGoals(p,state).met,1)
 const check=level=>p.run('review_game',{scope:'party',actorId:1,level})
 assert.equal(check(4).party[0].skills[0].byLevel,false)
 assert.equal(check(5).party[0].skills[0].byLevel,true)
 assert.equal(check(5).counts.warn,1)
 p.db.Classes[1].traits=[{code:41,dataId:1}]
 assert.equal(check(5).counts.warn,0)
 assert.throws(()=>p.run('draft_learning',args))
})
test('always-on common and map events, missing troop skill, instant battle loops and plugin order are visible',()=>{
 const p=fixture()
 p.get(1).events[1].pages[0].trigger=3
 p.common=[null,{id:1,trigger:1,switchId:1,list:[]}]
 p.db.Troops[1].pages=[{span:2,conditions:{turnValid:true},list:[]}]
 p.db.Enemies[1].actions[0].skillId=22
 p.pluginList='var $plugins=[{"name":"YEP_X_ActSeqPack1","status":true}];'
 p.version='MV'
 const report=p.run('review_game',{scope:'release'})
 for(const phrase of ['自动执行','关闭触发','缺少技能','瞬间','YEP_BattleEngineCore'])assert.ok(report.issues.some(i=>i.issue.includes(phrase)),phrase)
})
test('zero and low ratings, gated enemy actions are not counted as valid unconditional attacks',()=>{
 const actions=[6,5,4,3,0].map((rating,i)=>({skillId:i+1,rating,conditionType:0}))
 assert.deepEqual(ratedActions({actions:[...actions,{rating:9,conditionType:1}]}).map(a=>a.weight),[3,2,1])
})
test('workflow library routes localized intents and keeps version-specific references',()=>{
 const p=fixture()
 assert.equal(guide(p).topics.length,22)
 for(const term of ['战斗','戦闘','전투','battle'])assert.match(workshopHint(term),/battle/)
 p.version='MZ'
 assert.match(guide(p,'battle').manual,/MZ_help-en/)
 assert.equal(workshopHint('hello'),'')
})


test('literal newlines split safely while preserving actor codes and message identity',()=>{
 const p=fixture()
 const event=p.run('draft_event',{mapId:1,type:'npc',x:10,y:7,name:'护士',text:'病人\\n已出院\\n\\N[1]'})
 const loc={mapId:1,eventId:event.eventId,page:1}
 const prev=p.run('review_story',loc)
 assert.equal(prev.errors,0)
 assert.equal(prev.samples[0].text,'病人\n已出院\n\\N[1]')
 const state={before:1},required={...loc,phrase:'出院',present:true}
 defineGoals(state,p,[{kind:'story',...required}])
 const args={...loc,line:1,oldText:prev.samples[0].text,text:'\\N[1]\n出院了。\n今天\n回家\n吃饭'}
 assert.throws(()=>p.run('revise_dialogue',{...args,text:'删除所有控制符'}))
 p.run('revise_dialogue',args)
 assert.equal(p.run('review_story',{...loc,checks:[required]}).boxes,2)
 assert.equal(evaluateGoals(p,state).met,1)
 assert.throws(()=>p.run('revise_dialogue',args))
 assert.equal(p.run('review_story',{...loc,checks:[{...required,present:false}]}).errors,1)
})


test('MV release check catches missing boot assets and ignores actor name escapes',async t=>{
 const {default:fs}=await import('node:fs'),{default:os}=await import('node:os'),{default:path}=await import('node:path')
 const p=fixture(),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'TsukuruArt-'))
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}))
 p.root=fs.realpathSync(tmp)
 p.version='MV'
 fs.mkdirSync(path.join(tmp,'js'))
 fs.writeFileSync(path.join(tmp,'js','rpg_sprites.js'),'')
 p.get(1).events[1].pages[0].list=[{code:101,parameters:['',0,0,2]},{code:401,parameters:['\\N[1]']},{code:0,parameters:[]}]
 const report=reviewGame(p,{scope:'release'})
 assert.equal(report.dialogue.errors,0)
 for(const name of ['Shadow1','Loading'])assert.ok(report.issues.some(s=>s.issue.includes(name+'.png')))
})
