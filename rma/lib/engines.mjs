// Project detection and capabilities live here, not in the navigation.
import * as rgss from './rgss-play.mjs'
import * as mv from './live.mjs'
export const engines=[
 {version:'MV',label:'RPG Maker MV',marker:'.rpgproject',adapter:mv},
 {version:'MZ',label:'RPG Maker MZ',marker:'.rmmzproject'},
 {version:'VXAce',label:'RPG Maker VX Ace',marker:'.rvproj2',adapter:rgss},
 {version:'XP',label:'RPG Maker XP',marker:'.rxproj',adapter:rgss}
]
export function identify(files){
 const found=engines.filter(e=>files.some(s=>s.toLowerCase().endsWith(e.marker)))
 if(!found.length&&files.some(s=>/\.rvproj$/i.test(s)))throw Error('RPG Maker VX 尚未适配。VX Ace 工程使用 .rvproj2。')
 if(!found.length&&files.some(s=>/^RPG_RT\.(?:lmt|ldb)$/i.test(s)))throw Error('RPG Maker 2000 / 2003 尚未适配。')
 if(!found.length&&files.some(s=>/\.pgmmv$/i.test(s)))throw Error('不支持 Pixel Game Maker MV / アクションゲームツクールMV。')
 if(found.length!==1)throw Error('请选择含单一工程入口的目录。支持 '+engines.map(e=>e.marker).join('、')+'。')
 return found[0].version
}
export function capabilities(p){
 const e=engines.find(e=>e.version===p.version)
 const adapter=p.demo?null:e?.adapter
 return {label:e?.label||p.version,actions:['openEditor','link','play','status','walk','input','start'].filter(k=>typeof adapter?.[k]==='function')}
}
export function runtime(p,action,...args){
 const adapter=!p.demo&&engines.find(e=>e.version===p.version)?.adapter
 if(!adapter?.[action]){
  if(action==='status')return null
  throw Error('当前工程没有可用的运行时连接。')
 }
 return adapter[action](p,...args)
}
