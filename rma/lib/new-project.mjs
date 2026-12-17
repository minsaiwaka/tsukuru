import path from 'node:path'
import fs from 'node:fs'
import {installed} from './platform.mjs'
import {encodePlugins} from './plugin-file.mjs'
export function newMV(folder,language='zh-CN'){
 const src=installed.stock
 const dir=path.resolve(folder)
 if(!fs.existsSync(path.join(src,'data','Map001.json')))throw Error('本机 MV NewData 模板不存在。')
 if(!path.isAbsolute(folder)||fs.existsSync(dir)||dir.toLowerCase().startsWith(src.toLowerCase()+path.sep))throw Error('新工程须使用尚不存在的绝对路径。')
 fs.mkdirSync(dir)
 const read=n=>JSON.parse(fs.readFileSync(path.join(src,'data',n+'.json'),'utf8').replace(/^\uFEFF/,''))
 const save=(n,v)=>fs.writeFileSync(path.join(dir,'data',n+'.json'),JSON.stringify(v))
 for(const name of ['data','fonts','icon','img','index.html','js','package.json','audio/se','audio/bgs']){
  fs.cpSync(path.join(src,name),path.join(dir,name),{recursive:true,errorOnExist:true,force:false,filter:f=>{
   if(fs.lstatSync(f).isSymbolicLink())return false
   if(name==='audio/bgs'&&path.extname(f))return /^(City|Drips|Night|Quake|River|Sea|Storm[12]|Wind)\.ogg$/.test(path.basename(f))
   if(name==='audio/se'&&path.extname(f))return /\.ogg$/i.test(f)
   return true
  }})
 }
 for(const name of ['audio/bgm','audio/me','img/pictures','movies'])fs.mkdirSync(path.join(dir,name),{recursive:true})
 const m=read('Map001'),sys=read('System')
 Object.assign(m,{events:[null],data:Array(m.width*m.height*6).fill(0),note:'<TsukuruBlank>'})
 for(const k of ['titleBgm','battleBgm','victoryMe','defeatMe','gameoverMe'])sys[k].name=''
 for(const k of ['boat','ship','airship'])if(sys[k]){sys[k].startMapId=0;sys[k].bgm.name=''}
 Object.assign(sys,{gameTitle:'Tsukuru',title1Name:'',title2Name:'',partyMembers:[1],optSideView:false})
 if(language==='zh-CN'){
  sys.locale='zh_CN'
  sys.terms.commands=['战斗','逃跑','攻击','防御','物品','技能','装备','状态','整队','保存','结束游戏','选项','武器','防具','重要物品','装备','最强装备','卸下全部','新游戏','继续',null,'返回标题','取消',null,'购买','出售']
  sys.terms.basic=['等级','Lv','生命','HP','魔力','MP','特技','TP','经验','EXP']
  sys.terms.params=['最大生命','最大魔力','攻击','防御','魔攻','魔防','敏捷','幸运','命中','闪避']
  Object.assign(sys.terms.messages,{victory:'%1获胜！',emerge:'%1出现了！',escapeStart:'%1尝试撤退。',escapeFailure:'撤退失败！',partyName:'%1一行',defeat:'%1战败。',obtainGold:'获得 %1%2。',obtainExp:'获得 %1 点%2。',actorDamage:'%1受到 %2 点伤害！',enemyDamage:'%1受到 %2 点伤害！',actorNoHit:'%1避开了攻击。',enemyNoHit:'%1避开了攻击。',actorNoDamage:'%1毫发无损。',enemyNoDamage:'%1毫发无损。',criticalToActor:'致命一击！',criticalToEnemy:'击中要害！',saveMessage:'保存到哪个位置？',loadMessage:'载入哪个存档？',file:'存档',alwaysDash:'始终冲刺',commandRemember:'记住指令',bgmVolume:'音乐音量',bgsVolume:'环境音量',meVolume:'乐句音量',seVolume:'音效音量'})
  const skills=read('Skills'),states=read('States')
  Object.assign(skills[1],{name:'攻击',message1:'发动攻击！'})
  Object.assign(skills[2],{name:'防御',message1:'进行防御。'})
  Object.assign(states[1],{name:'倒下',message1:'倒下了。',message2:'被击倒了。'})
  save('Skills',skills);save('States',states)
 }
 save('Map001',m);save('System',sys)
 fs.writeFileSync(path.join(dir,'Game.rpgproject'),'RPGMV 1.6.1')
 fs.writeFileSync(path.join(dir,'js/plugins.js'),encodePlugins([]))
 return dir
}
