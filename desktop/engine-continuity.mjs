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
const root=fileURLToPath(new URL('../audit6/',import.meta.url))
const use=process.argv.includes('--real-output')?'live':'simulated'
const from=path.join(root,use)
const read=n=>JSON.parse(fs.readFileSync(path.join(from,n+'.json'),'utf8'))
const walk=process.argv.includes('--walk')
const prefix=walk?'linked-':''
if(walk)assert.equal(use,'simulated')
const rooms=[null,read(prefix+'Map001'),read(prefix+'Map002')]
const sprite=fs.readFileSync(path.join(root,'simulated','$Courier.png'))
console.log('Replaying',use,'events with fixture actor. No network.')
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
  if(done||!this._spriteset||!$gameMap.event(1))return;
  try{
   var actor=$gameMap.event(1),sprite=this._spriteset._characterSprites.filter(function(s){return s._character===actor})[0];
   if(!sprite||!sprite.bitmap||!sprite.bitmap.isReady())return;
   var cuts=[];
   [2,4,6,8].forEach(function(d){
    actor.setDirection(d);
    [0,1,2].forEach(function(f){actor.setPattern(f);sprite.updateFrame();var r=sprite._frame;cuts.push([d,f,r.x,r.y,r.width,r.height])});
   });
   var visits=[];
   var rooms=[null,JSON.parse(fs.readFileSync('data/Map001.json','utf8')),JSON.parse(fs.readFileSync('data/Map002.json','utf8'))];
   function talk(mapId){
    var id=1;
    $dataMap=rooms[mapId];
    $gameMap.setup(mapId);
    var e=$gameMap.event(id);
    e.refresh();
    var page=e._pageIndex+1;
    if(page===0){visits.push([mapId,0,0,0]);return}
    var runner=new Game_Interpreter();
    runner.setup(e.list(),e.eventId());
    var lines=[];
    for(var i=0;i<20&&runner.isRunning();i++){
     runner.update();
     if($gameMessage.hasText()){lines.push($gameMessage.allText());$gameMessage.clear()}
    }
    if(runner.isRunning())throw Error('interpreter timeout');
    visits.push([mapId,page,$gameVariables.value(1),$gameParty.gold()]);
    return lines.join(' ');
   }
   var text=[2,1,1,2,2,1,1].map(talk);
   var paths=__WALK__,movement=[];
   if(paths){
    $gamePlayer.locate(7,7);
    paths.forEach(function(leg){
     if($gameMap.mapId()!==leg.mapId||$gamePlayer.x!==leg.from[0]||$gamePlayer.y!==leg.from[1])throw Error('actual '+[$gameMap.mapId(),$gamePlayer.x,$gamePlayer.y]+' expected '+[leg.mapId,leg.from]+' active '+$gameMap.isEventRunning());
     leg.moves.forEach(function(direction){
      var man=$gamePlayer;
      man.moveStraight(direction);
      if(!man.isMovementSucceeded())throw Error('blocked '+[man.x,man.y,direction]);
      for(var n=0;man.isMoving()&&n<50;n++)man.updateMove();
      man.checkEventTriggerHere([1,2]);
      if($gameMap.setupStartingEvent()){
       $gameMap._interpreter.update();
       if(!man.isTransferring())throw Error('no transfer on contact');
       $dataMap=rooms[man.newMapId()];
       man.performTransfer();
       $gameMap.updateInterpreter();
      }
      movement.push([$gameMap.mapId(),man.x,man.y]);
     })
    });
   }
   save({movement:movement,engine:Utils.RPGMAKER_VERSION,name:actor.characterName(),image:[sprite.bitmap.width,sprite.bitmap.height],text:text,cuts:cuts,visits:visits})
  }catch(ex){save({error:ex.message})}
 };
 })();`.replace('__RESULT__',JSON.stringify(result)).replace('__WALK__',JSON.stringify(walk?[...read('journey').outbound.legs,...read('journey').back.legs]:null))
 fs.appendFileSync(path.join(game,'js/main.js'),'\n'+code)
 const data=path.join(game,'data')
 const sysFile=path.join(data,'System.json')
 const sys=JSON.parse(fs.readFileSync(sysFile,'utf8').replace(/^\uFEFF/,''))
 Object.assign(sys,{startMapId:1,startX:4,startY:5,partyMembers:[1]})
 fs.writeFileSync(sysFile,JSON.stringify(sys))
 for(const n of [1,2]){
  const name='Map00'+n+'.json'
  const file=path.join(data,name)
  fs.copyFileSync(path.join(from,prefix+name),file)
  assert.deepEqual(fs.readFileSync(file),fs.readFileSync(path.join(from,prefix+name)))
 }
 if(use==='live'){
  const tileFile=path.join(data,'Tilesets.json')
  const sets=JSON.parse(fs.readFileSync(tileFile,'utf8').replace(/^\uFEFF/,''))
  sets[1].flags.splice(0,3,16,0,15)
  fs.writeFileSync(tileFile,JSON.stringify(sets))
  console.log('Using original demo passability flags for tiles 0..2')
 }
 fs.writeFileSync(path.join(game,'img/characters/$Courier.png'),sprite)
 const p=new Project(game)
 console.log('Map byte matches',p.files.get('data/Map001.json'),p.files.get('data/Map002.json'))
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
 assert.equal(v.text[1],rooms[1].events[1].pages[0].list.find(c=>c.code===401).parameters[0])
 assert.deepEqual(v.image,[144,192])
 assert.deepEqual(v.cuts,Array.from({length:12},(_,i)=>[2+2*Math.floor(i/3),i%3,48*(i%3),48*Math.floor(i/3),48,48]))
 assert.deepEqual(v.visits.map(v=>v[1]),[0,1,2,1,2,3,4])
 assert.deepEqual(v.visits.map(v=>v[3]),[0,0,0,0,0,45,45])
 if(walk){
  assert.equal(v.movement.length,read('journey').steps)
  assert.deepEqual(v.movement.at(-1),[1,7,7])
  assert.deepEqual(v.movement[read('journey').outbound.steps-1],[2,8,6])
  assert.equal(v.movement.filter(([id],i)=>id!==(v.movement[i-1]?.[0]||1)).length,2)
  console.log('PASS Game_Player.moveStraight / contact / performTransfer',v.movement.length,'steps, two transfers and return')
 }
 console.log('PASS MV runtime. 12 frame rectangles, dialogue, quest progression, one reward.')
}finally{
 if(child&&child.exitCode===null){const end=once(child,'exit');child.kill();await end}
 fs.rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:300})
}
