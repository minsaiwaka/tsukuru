/*:
 * @target MV MZ
 * @plugindesc [Tsukuru] F7 toggles tile coordinates during playtest.
 * @help Enable in Plugin Manager. In playtest press F7 on the map.
 */
(function(){
  'use strict';
  if (!Utils.isOptionValid('test')) return;
  var enabled = false, prior = Scene_Map.prototype.update;
  window.addEventListener('keydown', function(e){
    if(e.keyCode===118 && !e.repeat){ enabled=!enabled; e.preventDefault(); }
  });
  Scene_Map.prototype.update=function(){
    prior.apply(this, arguments);
    if (!this._tsukuruHUD && enabled){
      this._tsukuruHUD=new Sprite(new Bitmap(332,38));
      this._tsukuruHUD.x=12;this._tsukuruHUD.y=12;
      this.addChild(this._tsukuruHUD);
    }
    var s=this._tsukuruHUD;
    if(!s)return;
    s.visible=enabled;
    if(!enabled)return;
    var label='Map '+$gameMap.mapId()+'   X '+$gamePlayer.x+'   Y '+$gamePlayer.y+'   R '+$gameMap.regionId($gamePlayer.x,$gamePlayer.y);
    if(label===s._last)return;
    s._last=label;
    s.bitmap.clear(); s.bitmap.fillRect(0,0,332,38,'rgba(20,30,32,0.88)');
    s.bitmap.fontSize=18;s.bitmap.drawText(label,10,0,312,38,'left');
  };
})();