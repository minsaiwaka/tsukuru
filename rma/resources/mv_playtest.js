/*:
 * @plugindesc Tsukuru • MV playtest telemetry. Local test only.
 * @help Enable only for local test play. No upload and no save data edits.
 */
(function(){
 'use strict';
 if(!Utils.isNwjs()||!Utils.isOptionValid('test'))return;
 var fs=require('fs'),base=__LIVE_DIR__,active=__LIVE_COPY__;
 // Chromium suspends requestAnimationFrame on the hidden NW.js test window.
 if(active) SceneManager.requestUpdate=function(){
  if(!this._stopped)setTimeout(this.update.bind(this),1000/60);
 };
 var step=0,queue=[],last='',error='',steps=[],stamp=Date.now(),next=0;
 var loader=ResourceHandler.createLoader;
 ResourceHandler.createLoader=function(url,retry,resign,interval){
   return loader.call(this,url,retry,function(){error='Resource: '+url;if(resign)resign()},interval)
 };
 var originalCatch=SceneManager.catchException;
 SceneManager.catchException=function(e){error=String(e.stack||e).slice(0,600);originalCatch.apply(this,arguments)};
 var publishFailures=0,seen='',eventPages={},result='ready';
 // Observe actual calls. Never read event text, formulas or plugin arguments.
 var trace=[],seq=0;
 function record(fn,fields){
  var item={seq:++seq,frame:window.Graphics?Graphics.frameCount:0,map:window.$gameMap?$gameMap._mapId:0,fn:fn};
  for(var k in fields)item[k]=fields[k];
  trace.push(item);
  if(trace.length>60)trace.shift();
  return item;
 }
 function observe(type,method,before,after){
  var proto=window[type]&&window[type].prototype,baseFn=proto&&proto[method];
  if(typeof baseFn!=='function')return;
  proto[method]=function(){
   var row,r;
   try{var fields=before.call(this,arguments);if(fields)row=record(type+'.'+method,fields)}catch(ignore){}
   try{r=baseFn.apply(this,arguments)}
   catch(e){if(row)row.threw=true;throw e}
   try{if(row&&after)after.call(this,row,r)}catch(ignore){}
   return r;
  };
 }
 observe('Game_Event','start',function(){return {event:this._eventId,page:this._pageIndex+1,trigger:this._trigger}},function(row){row.started=!!this._starting});
 observe('Game_Interpreter','executeCommand',function(){
  var c=this._list&&this._list[this._index];
  if(c&&c.code)return {event:this._eventId,line:this._index+1,code:c.code,depth:this._depth}
 },function(row,ok){row.wait=this._waitMode||'';row.yielded=ok===false});
 observe('Game_Player','moveStraight',function(a){return {d:a[0],from:[this.x,this.y]}},function(row){row.to=[this.x,this.y]});
 observe('Game_Player','reserveTransfer',function(a){return {to:[a[0],a[1],a[2]]}});
 observe('Game_Player','performTransfer',function(){if(this._transferring)return {to:[this._newMapId,this._newX,this._newY]}},function(row){row.landed=[$gameMap._mapId,this.x,this.y]});
 observe('Game_Map','setup',function(a){return {target:a[0]}});
 observe('Game_Variables','setValue',function(a){if(typeof a[1]==='number')return {id:a[0],value:a[1]}});
 observe('Game_SelfSwitches','setValue',function(a){return {key:a[0],on:!!a[1]}});
 observe('Game_Event','setupPage',function(){return {event:this._eventId,page:this._pageIndex+1}});
 observe('Game_Switches','setValue',function(a){return {id:a[0],requested:!!a[1]}},function(row){row.on=!!this._data[row.id]});
  var cues=[],cueId=0,lastMap=0,sourceEvent=0,sourcePage=0,face='',watching={},priorAudio={},idle=false,needsControl=true,black=false,paused=false,movie=false;
 function cue(type,data){
  var c={seq:++cueId,type:type,frame:Graphics.frameCount,mapId:window.$gameMap?$gameMap.mapId():0,eventId:sourceEvent,page:sourcePage};
  for(var k in data)c[k]=data[k];
  cues.push(c);
  if(cues.length>120)cues.shift()
 }
 var setupInterpreter=Game_Interpreter.prototype.setup;
 Game_Interpreter.prototype.setup=function(list,id){
  setupInterpreter.apply(this,arguments);
  if(window.$gameMap&&this===$gameMap._interpreter){
   sourceEvent=id||0;var ev=$gameMap.event(id);
   sourcePage=ev?ev._pageIndex+1:0;
   idle=false;needsControl=true;cue('event',{trigger:ev?ev._trigger:null})
  }
 };
 var loadFace=Window_Message.prototype.drawMessageFace;
 Window_Message.prototype.drawMessageFace=function(){
  loadFace.apply(this,arguments);
  face=$gameMessage.faceName();if(face)cue('face',{name:face,index:$gameMessage.faceIndex()})
 };
 var endMsg=Window_Message.prototype.terminateMessage;
 Window_Message.prototype.terminateMessage=function(){face='';paused=false;return endMsg.apply(this,arguments)};
 var ani=Sprite_Base.prototype.startAnimation;
 Sprite_Base.prototype.startAnimation=function(data){
  ani.apply(this,arguments);
  if(data)cue('animation',{id:data.id,name:data.name})
 };
 function pictures(scene,w){
  var container=scene._spriteset&&scene._spriteset._pictureContainer;
  var list=[];
  if(!container)return list;
  container.children.forEach(function(sprite){
   var pic=sprite.picture&&sprite.picture();
   if(!pic||list.length>=16)return;
   var b=sprite.bitmap,ready=!!(b&&b.isReady()&&b.width&&b.height);
   var ww=ready?Math.round(b.width*sprite.scale.x):0,hh=ready?Math.round(b.height*sprite.scale.y):0;
   var x=Math.round(sprite.x-sprite.anchor.x*ww),y=Math.round(sprite.y-sprite.anchor.y*hh);
   var l=Math.min(x,x+ww),r=Math.max(x,x+ww),t=Math.min(y,y+hh),bottom=Math.max(y,y+hh);
   var ok=!!(ready&&sprite.visible&&sprite.opacity>0&&r>0&&l<Graphics.width&&bottom>0&&t<Graphics.height&&ww&&hh);
   var exposed=0,masked=0;
   if(ok&&w){
    var raw=b._context&&b._context.getImageData(0,0,b.width,b.height).data;
    for(var i=0;i<24;i++)for(var j=0;j<32;j++){
     var u=(i+.5)/24,v=(j+.5)/32,px=x+ww*u,py=y+hh*v;
     if(px<0||px>=Graphics.width||py<0||py>=Graphics.height)continue;
     if(raw&&raw[(Math.floor(v*b.height)*b.width+Math.floor(u*b.width))*4+3]<24)continue;
     if(px>=w.x&&px<w.x+w.width&&py>=w.y&&py<w.y+w.height)masked++;
     else exposed++
    }
   }
   list.push({id:sprite._pictureId,name:pic.name(),x:x,y:y,width:ww,height:hh,opacity:sprite.opacity,visible:ok,exposed:exposed,masked:masked})
  });
  return list
 }
 function samplePerformance(){
  var scene=SceneManager._scene;
  if(!scene||!window.$gameMap||!window.$gameScreen)return;
  ['bgm','bgs','me'].forEach(function(kind){
   var am=AudioManager,buffer=am['_'+kind+'Buffer'];
   var meta=am['_current'+kind[0].toUpperCase()+kind.slice(1)];
   var playing=!!(buffer&&buffer.isPlaying&&buffer.isPlaying());
   var name=meta?meta.name:'',state=playing?name+'|on':'off';
   if(priorAudio[kind]!==state){
    if(playing||priorAudio[kind])cue(playing?'audio':'audio_stop',{channel:kind,name:name,playing:playing,volume:buffer?buffer.volume:0});
    priorAudio[kind]=state
   }
  });
  var video=!!(Graphics.isVideoPlaying&&Graphics.isVideoPlaying());
  if(video!==movie){movie=video;cue(movie?'movie':'movie_end',{})}
  if(!(scene instanceof Scene_Map)||!SceneManager._sceneStarted){idle=false;return}
  var map=$gameMap.mapId(),w=scene._messageWindow;
  if(lastMap!==map){lastMap=map;idle=false;needsControl=true;cue('map',{x:$gamePlayer.x,y:$gamePlayer.y})}
  var light=$gameScreen.brightness();
  if(!black&&light===0){black=true;cue('black',{})}
  if(black&&light===255){black=false;cue('lit',{})}
  var imgs=$gameScreen._pictures||[];
  for(var i=1;i<=Math.min(100,Math.max(imgs.length,1));i++){
   var img=imgs[i],old=watching[i];
   if(!img){if(old){cue('erase',{id:i,name:old.name});delete watching[i]}continue}
   if(!old||old.name!==img.name()){
    watching[i]=old={name:img.name(),moving:false};
    cue('show',{id:i,name:img.name(),x:img.x(),y:img.y()})
   }
   if(old.moving!==(img._duration>0)){
    old.moving=img._duration>0;
    cue(old.moving?'motion':'motion_end',{id:i,name:img.name(),x:img.x(),y:img.y(),opacity:img.opacity()})
   }
  }
  var pause=!!(w&&w.isOpen()&&(w.pause||w.isAnySubWindowActive()));
  if(pause&&!paused){
   cue('dialogue',{face:face,brightness:light,rect:[w.x,w.y,w.width,w.height],pictures:pictures(scene,w)})
  }
  paused=pause;
  var free=!!(!scene.isBusy()&&!$gameMap.isEventRunning()&&!$gamePlayer.isMoving()&&!$gamePlayer.isTransferring()&&$gamePlayer.canMove()&&!$gameMessage.isBusy());
  if(free&&!idle&&needsControl){needsControl=false;cue('control',{brightness:light,transparent:$gamePlayer.isTransparent(),pictures:pictures(scene,null)})}
  idle=free
 }
 var updateScene=SceneManager.updateScene;
 SceneManager.updateScene=function(){
  updateScene.apply(this,arguments);
  try{samplePerformance()}catch(e){error='presentation: '+String(e).slice(0,130)}
 };

 var endBattle=BattleManager.endBattle;
 BattleManager.endBattle=function(result){
  cue('battle_end',{outcome:['win','escape','lose'][result],troopId:$gameTroop._troopId});
  return endBattle.apply(this,arguments)
 };
 var command=null,executed=false,begin=0,stable=0,note='',probe=null,pulse='',pulseFrames=0;
 var inputUpdate=SceneManager.updateInputData;
 SceneManager.updateInputData=function(){
  if(pulse){
   Input._currentState[pulse]=pulseFrames>0;
   if(--pulseFrames<0)pulse='';
  }
  inputUpdate.call(this);
 };
 function press(name){if(!pulse){pulse=name;pulseFrames=1}}
 function currentWindow(s){
  var names=['_choiceWindow','_enemyWindow','_actorWindow','_skillWindow','_itemWindow','_actorCommandWindow','_partyCommandWindow','_commandWindow'];
  for(var i=0;i<names.length;i++){
   var w=s[names[i]]||(s._messageWindow&&s._messageWindow[names[i]]);
   if(w&&w.visible&&w.active&&w.isOpen()&&typeof w.processOk==='function')return {name:names[i],w:w}
  }
 }
 function windowInfo(v){
  if(!v)return null;
  var w=v.w;
  return {name:v.name,index:w.index(),options:(w._list||w._data||[]).slice(0,48).map(function(o,i){
   return {index:i,id:o&&o.id,symbol:o&&o.symbol,enabled:o&&o.enabled}
  }),count:w.maxItems()};
 }
 function measure(x,y){
  var m=$gameMap;
  if(!m.isValid(x,y))throw Error('out of map');
  return {mapId:m.mapId(),x:x,y:y,tiles:m.layeredTiles(x,y),stack:m.allTiles(x,y),region:m.regionId(x,y),
   counter:m.isCounter(x,y),terrain:m.terrainTag(x,y),shadow:$dataMap.data[m.width()*(4*m.height()+y)+x],
   events:m.eventsXy(x,y).map(function(e){return {id:e.eventId(),page:e._pageIndex+1,z:e.screenZ(),priority:e._priorityType,trigger:e._trigger,through:e.isThrough(),tile:e.tileId()}}),
   directions:[2,4,6,8].map(function(d){
    var xx=m.roundXWithDirection(x,d),yy=m.roundYWithDirection(y,d);
    return {d:d,exit:m.isPassable(x,y,d),enter:m.isValid(xx,yy)&&m.isPassable(xx,yy,10-d),pass:$gamePlayer.canPass(x,y,d)}
   })};
 }
 function commandTick(s,hero,map){
  if(!command||result!=='acting')return;
  var op=command.action,win=currentWindow(s),msg=s._messageWindow;
  if(Date.now()-begin>25000){result='timed_out';return}
  if(!SceneManager._sceneStarted||SceneManager.isSceneChanging()||pulse){stable=0;return}
  if(!executed){
   if(op==='close'){
    result='finished';setTimeout(function(){window.close()},250);return
   }
   if(op==='probe'){
    if(!(s instanceof Scene_Map))throw Error('probe needs Scene_Map');
    probe=measure(command.x,command.y);result='finished';return
   }
   if(op==='new_game'){
    if(!(s instanceof Scene_Title))throw Error('not at title');
    if(!win)return;
    win.w.selectSymbol('newGame');
    if(win.w.currentSymbol()!=='newGame')throw Error('newGame unavailable');
    win.w.processOk();
   }else if(op==='select'){
    if(!win)return;
    if(!command.window||command.window!==win.name)throw Error('window mismatch '+win.name);
    var i=command.symbol&&win.w.findSymbol?win.w.findSymbol(command.symbol):command.index;
    if(!(i>=0&&i<win.w.maxItems()))throw Error('option unavailable');
    win.w.select(i);
    if(!win.w.isCurrentItemEnabled())throw Error('option disabled');
    win.w.processOk();
   }else if(op==='ok'||op==='cancel'){
    if(op==='ok'&&s instanceof Scene_Map&&(!hero.canMove()||hero.isMoving())&&!win&&!(msg&&msg.pause))return;
    press(op);
   }else if(op!=='advance')throw Error('invalid input');
   executed=true;stable=0;return
  }
  if(msg&&msg.pause&&!win){
   if(op==='advance'){press('ok');stable=0;return}
  }else if(!win){
   if(!(s instanceof Scene_Map)||map.isEventRunning()||hero.isTransferring()||hero.isMoving()||!hero.canMove()||$gameMessage.isBusy()){stable=0;return}
  }
  if(++stable>=2)result='finished'
 }
 function send(){
  try{
   var hero=window.$gamePlayer, map=window.$gameMap;
   var scene=SceneManager._scene;
   var info={engineVersion:Utils.RPGMAKER_VERSION,trace:trace,timestamp:Date.now(),revision:__REV__,copy:active,scene:scene?scene.constructor.name:'Boot',error:error,request:seen,steps:steps,status:result};
   info.frame=Graphics.frameCount;info.halted=!!SceneManager._stopped;if(info.halted&&!error)error='Game stopped: '+(Graphics._errorPrinter||{}).innerText;info.realX=hero&&hero._realX;info.controls=!!active;info.cues=cues;info.canMove=idle;
   if(active&&scene){
    if(fs.existsSync(base+'/request.json')){
     var q=JSON.parse(fs.readFileSync(base+'/request.json','utf8'));
     if(q.id&&q.id!==seen&&q.at>stamp&&Date.now()-q.at<5000){
      seen=q.id;queue=(q.moves||[]).slice(0,32);steps=[];command=q.control;executed=false;stable=0;note='';probe=null;
      result=command?'acting':'moving';next=0;begin=last=Date.now()
     }
    }
    try{commandTick(scene,hero,map)}catch(e){result='invalid';note=String(e).slice(0,180)}
    info.window=windowInfo(currentWindow(scene));
    info.messagePaused=!!(scene._messageWindow&&scene._messageWindow.pause);
    info.probe=probe;info.note=note;info.pid=process.pid;
    info.gold=window.$gameParty?$gameParty.gold():0;
    info.hp=window.$gameParty&&$gameParty.leader()?$gameParty.leader().hp:null;
   }
   if(hero&&map&&map.mapId()&&window.$dataMap){
    info.mapId=map.mapId(); info.x=hero.x;info.y=hero.y;info.dir=hero.direction();info.moving=hero.isMoving();info.eventRunning=map.isEventRunning();
    info.events=map.events().slice(0,150).map(function(e){return [e.eventId(),e.x,e.y,e._pageIndex+1]});
    info.switches=[];var arr=$gameSwitches._data||[];
    for(var i=1;i<arr.length;i++){if(arr[i])info.switches.push(i)}
    info.variables={};var vs=$gameVariables._data||[];
    info.variableCount=$dataSystem.variables.length-1;info.nonNumeric=[];
    for(var j=1;j<=info.variableCount;j++){
     var value=$gameVariables.value(j);
     if(typeof value!=='number'||!isFinite(value)) info.nonNumeric.push(j);
     else if(value!==0) info.variables[j]=value;
    }
    if(active&&scene instanceof Scene_Map){
     if(result==='moving'&&Date.now()-last>14000){queue=[];result='timed_out'}
     if(result==='moving'&&queue.length===0&&map.isEventRunning()&&!hero.isTransferring()&&!hero.isMoving()&&command==null&&steps.length&&Date.now()>=next&&scene instanceof Scene_Map&&scene._messageWindow&&scene._messageWindow.pause)result='triggered';
     if(result==='moving'&&!hero.isMoving()&&!hero.isTransferring()&&hero.canMove()&&Date.now()>=next){
      if(queue.length===0){result='finished'}
      else{
       var d=queue.shift(),x=hero.x,y=hero.y;
       if([2,4,6,8].indexOf(d)<0){result='invalid'}
       else{
        hero.moveStraight(d);
        info.x=hero.x;info.y=hero.y;info.dir=hero.direction();info.moving=hero.isMoving();
        steps.push([map.mapId(),x,y,d,hero.x,hero.y]);
        if(hero.x===x&&hero.y===y){result=map.isAnyEventStarting()?'triggered':'blocked';queue=[]}
        next=Date.now()+150;
       }
      }
     }
    }
   }
   info.request=seen;info.status=result;info.steps=steps;
   try{
    fs.writeFileSync(base+'/state.tmp',JSON.stringify(info));
    fs.renameSync(base+'/state.tmp',base+'/state.json');
    publishFailures=0
   }catch(io){
    if((io.code!=='EPERM'&&io.code!=='EBUSY'&&io.code!=='EACCES')||++publishFailures>=6)throw io
   }
  }catch(e){error=String(e).slice(0,240)}
 }
 window.addEventListener('error',function(ev){error=String(ev.message||'Runtime error').slice(0,240)});
 setInterval(send,150);
})();
