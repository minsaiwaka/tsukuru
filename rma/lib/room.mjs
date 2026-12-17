import {obj,uint,pos} from './journey.mjs'
import {worldAction} from './world.mjs'
import {traceQuest} from './quest-run.mjs'
const list=(items,maxItems)=>({type:'array',items,maxItems})
const rectangle=obj({x:uint,y:uint,w:pos,h:pos,tile:pos})
const prop=obj({x:uint,y:uint,tile:pos})
export const roomTool={name:'draft_room',description:'对一个未布置的单色底图整图搭建室内场景。自选可走地面 floor 与阻挡墙体 wall，画四周一格边墙。zones 是地面或分隔墙的矩形列表。props 为物件的左上角和部件组首 ID，自动绘齐全部部件。保留现有事件与传送口。只适用可读取图块索引的 MV 工程。',parameters:obj({mapId:pos,floor:pos,wall:pos,zones:list(rectangle,60),props:list(prop,90)})}
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
export function parts(p,id){
 const tiles=new Map(),pieces=new Map(),ground=[],walls=[]
 for(let offset=0;offset<1232;offset+=80){
  const page=worldAction(p,'tileset_catalog',{tilesetId:id,offset})
  for(const [tile,sheet,name,flag] of page.rows){
   if(!tile||!name||/transparent/i.test(name))continue
   if(sheet==='A4'&&flag===15)walls.push([tile,name])
   if(['A2','A5'].includes(sheet)&&flag===0)ground.push([tile,name])
   if(!sheet.startsWith('A'))tiles.set(tile,{name,sheet,flag})
  }
  if(!page.next)break
 }
 for(const [id,t] of tiles){
  const together=k=>tiles.get(k)?.name===t.name&&tiles.get(k)?.sheet===t.sheet
  let w=1,h=1
  while(w<4&&(id%8)+w<8&&together(id+w))w++
  while(h<4&&(id%128)+8*h<128&&Array.from({length:w},(_,i)=>i).every(i=>together(id+h*8+i)))h++
  const cells=[]
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const tile=id+y*8+x,part=tiles.get(tile)
   cells.push({tile,x,y,flag:part.flag});tiles.delete(tile)
  }
  pieces.set(id,{w,h,name:t.name,cells})
 }
 return {pieces,ground,walls}
}
export function roomBrief(p,mapId){
 const m=p.get(mapId)
 const {pieces,ground,walls}=parts(p,m.tilesetId)
 const positions=m.events.filter(Boolean).map(e=>[e.x,e.y,e.name])
 const reserved=reservedCells(p,mapId)
 return {mapId,name:p.label(mapId),width:m.width,height:m.height,positions,reserved,ground,walls,
  objects:[...pieces].map(([id,v])=>[id,v.name,v.w,v.h])}
}
function reservedCells(p,id){
 const m=p.get(id),pts=[]
 if(p.system.startMapId===id)pts.push([p.system.startX,p.system.startY])
 for(const e of m.events)if(e)pts.push([e.x,e.y])
 for(const [,map] of p.maps)for(const e of map.events)if(e)for(const page of e.pages)for(const c of page.list){
  const x=c.parameters
  if(c.code===201&&x[0]===0&&x[1]===id)pts.push([x[2],x[3]])
 }
 return pts
}
export function draftRoom(p,a,proof){
 const id=a.mapId,m=p.get(id),n=m.width*m.height
 check(p.version==='MV'&&p.root&&m.width>=5&&m.height>=5,'需要至少 5×5 的本机 MV 地图。')
 check(m.data.slice(0,n).every(t=>t===m.data[0])&&!m.data.slice(n,n*4).some(Boolean),'该图已有布景，保留原图。局部修改用 draft_tiles。')
 const {pieces,ground,walls}=parts(p,m.tilesetId)
 const floors=new Set(ground.map(([id])=>id)),barriers=new Set(walls.map(([id])=>id))
 check(floors.has(a.floor)&&barriers.has(a.wall),'底面或墙体不在清单内。')
 const rectangles=[]
 const rect=(x,y,w,h,tile,layer=0)=>rectangles.push({x,y,w,h,tile,layer})
 rect(0,0,m.width,m.height,a.floor)
 rect(0,0,m.width,1,a.wall);rect(0,m.height-1,m.width,1,a.wall)
 rect(0,1,1,m.height-2,a.wall);rect(m.width-1,1,1,m.height-2,a.wall)
 const held=new Set(reservedCells(p,id).map(([x,y])=>x+y*m.width))
 const cells=new Set(),skipped=[]
 for(const r of a.zones){
  if(!floors.has(r.tile)&&!barriers.has(r.tile)||r.x+r.w>m.width||r.y+r.h>m.height){skipped.push(r);continue}
  rect(r.x,r.y,r.w,r.h,r.tile)
 }
 for(const row of held)rect(row%m.width,Math.floor(row/m.width),1,1,a.floor)
 for(const r of a.props){
  const item=pieces.get(r.tile)
  if(!item||r.x+item.w>m.width||r.y+item.h>m.height||item.cells.some(c=>{const k=r.x+c.x+(r.y+c.y)*m.width;return held.has(k)||cells.has(k)})){
   skipped.push(r);continue
  }
  for(const c of item.cells){
   const x=r.x+c.x,y=r.y+c.y
   cells.add(x+y*m.width)
   rect(x,y,1,1,c.tile,2)
  }
 }
 check(cells.size>0,'没有可放置的完整部件。请核对物件首 ID 和占用区域。')
 const overlay=Object.assign(Object.create(Object.getPrototypeOf(p)),p,{maps:new Map(p.maps),edits:p.edits.slice()})
 const {revision}=worldAction(p,'map_grid',{mapId:id})
 const result=worldAction(overlay,'draft_tiles',{mapId:id,rectangles,revision})
 if(proof?.length){
  const r=traceQuest(overlay,{steps:proof})
  check(r.complete,'本次没有落图。站位或通路受阻，调整布局。'+r.stop)
 }
 Object.assign(p,{maps:overlay.maps,painted:overlay.painted,edits:overlay.edits,rev:overlay.rev,focus:id,route:null})
 return {mapId:id,summary:p.label(id)+' · 物件占格 '+cells.size+' · 跳过 '+skipped.length+' 项',skipped,grid:result.grid}
}
