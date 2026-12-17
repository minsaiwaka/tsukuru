// Offline integration. Loads stock MV from this PC into a private test copy.
// Does not ship stock game data or start any user game.
import {Project} from '../rma/lib/project.mjs'
import {play,status} from '../rma/lib/live.mjs'
import {installed} from '../rma/lib/platform.mjs'
import {once} from 'node:events'
import {setTimeout as pause} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import assert from 'node:assert/strict'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'TsukuruEngine-'))
const game=path.join(dir,'Game'),result=path.join(dir,'check.json')
const from=fileURLToPath(new URL('screens/',import.meta.url))
const example=fs.existsSync(path.join(from,'live-task.json'))?'live':'simulated'
const entry=JSON.parse(fs.readFileSync(path.join(from,example+'-task.json'),'utf8'))
const pick=name=>JSON.parse(entry.trace.find(t=>t.tool===name&&!t.error).command.slice(name.length+1,-1))
let child
try{
 fs.mkdirSync(game)
 for(const f of ['js','data','fonts','icon','img','index.html','package.json'])fs.cpSync(path.join(installed.stock,f),path.join(game,f),{recursive:true})
 fs.writeFileSync(path.join(game,'Game.rpgproject'),'RPGMV 1.6.1')
 fs.writeFileSync(path.join(game,'js/plugins.js'),'var $plugins = [];')
 const code=String.raw`
 (function(){
 var done=false,fs=require('fs');
 function save(obj){if(!done){done=true;fs.writeFileSync(__RESULT__,JSON.stringify(obj));}}
 Graphics.printLoadingError=function(url){save({error:'load failed '+url})};
 Graphics.printError=function(name,msg){save({error:name+' '+msg})};
 window.addEventListener('error',function(e){save({error:e.message})});
 SoundManager.preloadImportantSounds=function(){};
 Scene_Boot.prototype.start=function(){Scene_Base.prototype.start.call(this);DataManager.setupNewGame();SceneManager.goto(Scene_Map)};
 var base=Scene_Map.prototype.update;
 Scene_Map.prototype.update=function(){
  base.apply(this,arguments);
  if(done||!this._spriteset||!$gameMap.event(3))return;
  try{
   var actor=$gameMap.event(3),sprite=this._spriteset._characterSprites.filter(function(s){return s._character===actor})[0];
   if(!sprite||!sprite.bitmap||!sprite.bitmap.isReady())return;
   var cuts=[];
   [2,4,6,8].forEach(function(d){
    actor.setDirection(d);
    [0,1,2].forEach(function(f){actor.setPattern(f);sprite.updateFrame();var r=sprite._frame;cuts.push([d,f,r.x,r.y,r.width,r.height])});
   });
   var visits=[];
   function talk(id){
    var e=$gameMap.event(id);
    e.refresh();
    var page=e._pageIndex+1;
    if(page===0){visits.push([id,0,0,0]);return}
    var runner=new Game_Interpreter();
    runner.setup(e.list(),e.eventId());
    var lines=[];
    for(var i=0;i<20&&runner.isRunning();i++){
     runner.update();
     if($gameMessage.hasText()){lines.push($gameMessage.allText());$gameMessage.clear()}
    }
    if(runner.isRunning())throw Error('interpreter timeout');
    visits.push([id,page,$gameVariables.value(1),$gameParty.gold()]);
    return lines.join(' ');
   }
   var text=talk(3);[2,1,1,2,2,1,1].forEach(talk);
   save({engine:Utils.RPGMAKER_VERSION,name:actor.characterName(),image:[sprite.bitmap.width,sprite.bitmap.height],text:text,cuts:cuts,visits:visits})
  }catch(ex){save({error:ex.message})}
 };
 })();`.replace('__RESULT__',JSON.stringify(result))
 fs.appendFileSync(path.join(game,'js/main.js'),'\n'+code)
 const mapFile=path.join(game,'data/Map001.json')
 const room=JSON.parse(fs.readFileSync(mapFile,'utf8').replace(/^\uFEFF/,''))
 room.events=[null]
 fs.writeFileSync(mapFile,JSON.stringify(room))
 const p=new Project(game)
 const item=p.run('draft_character',pick('draft_character'))
 assert.deepEqual(fs.readFileSync(path.join(from,example+'-Courier.png')),p.extra.get(item.file))
 p.run('draft_quest',{variableId:1,giver:{name:'委托人',mapId:1,x:5,y:7},target:{name:'收件人',mapId:1,x:7,y:7},
  offer:'转交这封信',reminder:'信送到了吗',contact:'已收',complete:'多谢',after:'再见',gold:45})
 const npc=p.run('draft_event',pick('draft_event'))
 assert.equal(npc.eventId,3)
 console.log('Source',example,'PNG byte match',item.sha256)
 console.log('Staged',p.verify().maps)
 child=play(p,{hidden:true})
 for(let i=0;i<100&&!fs.existsSync(result)&&child.exitCode===null;i++){
  await pause(150)
  if(i%25===10){const v=status(p);console.log(v?.scene,v?.error,v?.mapId)}
 }
 assert.ok(fs.existsSync(result),'no NW.js test result')
 const v=JSON.parse(fs.readFileSync(result,'utf8'))
 console.log('MV result',JSON.stringify(v))
 assert.ok(!v.error,v.error)
 assert.equal(v.name,'$Courier')
 assert.match(v.text,/给钟楼的信/)
 assert.deepEqual(v.image,[144,192])
 assert.deepEqual(v.cuts,Array.from({length:12},(_,i)=>[2+2*Math.floor(i/3),i%3,48*(i%3),48*Math.floor(i/3),48,48]))
 assert.deepEqual(v.visits.slice(1).map(v=>v[1]),[0,1,2,1,2,3,4])
 assert.deepEqual(v.visits.slice(1).map(v=>v[3]),[0,0,0,0,0,45,45])
 console.log('PASS MV runtime. 12 frame rectangles, dialogue, quest progression, one reward.')
}finally{
 if(child&&child.exitCode===null){const end=once(child,'exit');child.kill();await end}
 fs.rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:300})
}
