import {rgbaPNG} from './pixels.mjs'
import {check,hash} from './project.mjs'
const directions=['down','left','right','up']
const color={type:'string',description:'#RRGGBB',minLength:7,maxLength:7}
const size={type:'integer',minimum:24,maximum:192}
export const characterTool={
 name:'draft_character',description:'生成原创像素人形行走图。四方向下左右上，每方向三帧，中间站立。自动识别项目帧尺寸，或指定每帧 width/height。name 不带 $ 和后缀。返回 character 可直接用于 draft_event、draft_quest 或 draft_actor。仅支持列出的部件。',
 parameters:{type:'object',properties:{
  name:{type:'string',minLength:1,maxLength:48},hair:color,coat:color,accent:color,skin:color,boots:color,
  style:{type:'string',enum:['bob','short','long','ponytail']},outfit:{type:'string',enum:['tunic','cloak','jacket']},
  accessory:{type:'string',enum:['scarf','satchel','hood','cap','none']},width:size,height:size
 },required:['name','hair','coat','accent'],additionalProperties:false}
}
function rgb(hex){
 check(/^#[0-9a-f]{6}$/i.test(hex),'角色颜色需为 #RRGGBB。')
 return [...Buffer.from(hex.slice(1),'hex')]
}
const shade=(color,v)=>color.map(n=>Math.round(v<0?n*(1+v):n+(255-n)*v))
function frame(o,dir,phase){
 // One palette and body rig shared by all poses. The centre frame is idle.
 const data=Array.from({length:24},()=>Array(24).fill(null))
 const flip=dir==='right',side=dir==='left'||flip,back=dir==='up'
 const h=rgb(o.hair),c=rgb(o.coat),a=rgb(o.accent),b=rgb(o.boots||'#614434'),skin=rgb(o.skin||'#ffcca2')
 const lo=shade(c,-.38),hi=shade(c,.26),hairLo=shade(h,-.34),hairHi=shade(h,.33)
 const dark=[33,29,44],light=[255,247,211],eye=[53,38,51]
 const gear=o.accessory||'scarf',hood=gear==='hood',style=o.style||'bob'
 const bob=phase?1:0
 function box(x,y,w,height,color){
  for(let i=y;i<y+height;i++)for(let j=x;j<x+w;j++)if(data[i]&&j>=0&&j<24)data[i][flip?23-j:j]=color
 }
 const top=(x,y,w,height,color)=>box(x,y+bob,w,height,color)
 const foot=(x,y,w,color)=>{
  box(x,y-3,w,4,shade(b,-.4))
  box(x,y-2,w,2,color)
  box(x+(side?-1:0),y-1,w,1,shade(color,.15))
 }
 if(side){
  foot(11+phase*3,21,3,shade(b,-.28))
  foot(10-phase*3,22,3,b)
 }else{
  for(const sign of [-1,1]){
   const shift=phase*sign*(back?-1:1)
   foot((sign===1?13:8)+(shift>0?sign:0),shift<0?20:22,3,shift>0?shade(b,.23):b)
  }
 }
 const cape=o.outfit==='cloak'
 for(let y=12;y<=18;y++){
  const w=side?3:4,flare=cape&&y>=16?1:0
  top(12-w-flare,y,(w+flare)*2,1,y===18?lo:c)
  top(12-w-flare,y,1,1,hi)
  top(11+w+flare,y,1,1,lo)
 }
 if(o.outfit==='jacket')top(8,17,8,1,b)
 if(!side&&!back){top(11,14,1,4,lo);top(12,15,1,1,a);top(12,17,1,1,a)}
 if(side){
  const x=11+phase*2
  top(x,14,3,4,lo);top(x,14,2,3,c);top(x,17,3,1,a);top(x,18,2,1,skin)
 }else{
  for(const sign of [-1,1]){
   const x=(sign<0?6:16)+(phase*sign===1?sign:0),y=14+(phase*sign===1?-1:1)
   top(x,y,2,3,sign<0?hi:lo);top(x,y+3,2,1,a);top(x,y+4,2,1,skin)
  }
 }
 if(gear==='satchel'){
  for(let i=0;i<6;i++)top((back?14-i:8+i),12+i,2,1,b)
  top(back?7:13,16,4,3,b);top(back?7:13,16,4,1,a)
 }
 if(gear==='scarf'){
  top(8,12,8,2,a);top(9,12,4,1,shade(a,.32))
  top(side?14:13,14,2,3,shade(a,-.2))
  top((side?15:13)+phase,16,2,1,a)
 }
 const hair=hood?c:h,shadow=hood?lo:hairLo,shine=hood?hi:hairHi
 if(style==='ponytail'&&side&&!hood){
  top(17,6,3,3,h);top(18,8,2,4,hairLo);top(18+phase,12,2,1,h);top(17,7,1,2,a)
 }
 top(8,2,8,1,hair);top(7,3,10,2,hair);top(5,5,14,6,shadow)
 top(6,4,12,4,hair);top(7,4,5,1,shine);top(13,4,2,1,shine)
 top(7,10,10,2,shadow)
 if(back){
  top(6,7,12,3,hair);top(8,10,8,1,hair);top(8,11,1,1,hair);top(15,11,1,1,hair)
  if(style==='long'&&!hood){top(7,10,10,5,hairLo);top(8,9,7,5,h);top(10,13,3,3,hairLo)}
  if(style==='ponytail'&&!hood){top(10,7,4,1,a);top(10,8,4,5,hairLo);top(11+phase,11,2,4,h)}
 }else{
  const left=side?5:7,w=side?8:10
  top(left,7,w,4,shade(skin,-.13));top(left,8,w,3,skin)
  top(left+1,11,w-2,1,skin);top(side?7:9,12,side?4:6,1,skin)
  for(const x of side?[7]:[8,14]){
   top(x,8,2,3,eye);top(x,8,1,1,light);top(x+1,10,1,1,shade(h,.48))
  }
  if(!side){top(7,11,2,1,shade(skin,-.18));top(15,11,2,1,shade(skin,-.18))}
  top(6,6,9,1,hair);top(7,7,2,1,shadow);top(side?9:15,7,2,1,shadow);top(side?10:11,6,2,2,hair);top(side?11:12,8,1,1,shadow)
  if(side){top(12,7,5,4,hair);top(12,9,2,2,skin);top(14,9,3,3,shadow)}
  if(style!=='short'||hood){
   const len=style==='long'&&!hood?7:4
   if(!side)top(5,9,2,len,shadow)
   top(side?15:17,9,2,len,shadow)
  }
  if(!side&&gear!=='cap')top(16,6,2,1,a)
 }
 if(gear==='cap'){
  top(7,2,10,3,c);top(8,2,6,1,hi);top(5,4,14,2,c);top(side?3:6,5,12,1,lo);top(side?6:11,4,2,1,a)
 }
 const edge=data.map((row,y)=>row.map((v,x)=>v||([data[y-1]?.[x],data[y+1]?.[x],row[x-1],row[x+1]].some(Boolean)?dark:null)))
 return edge
}
export function frameSize(p,options){
 const count=new Map()
 for(const s of p.characters().sheets){
  if(s.error||!s.frame||s.frame.some(v=>v<24||v>192))continue
  const k=s.frame.join('x');count.set(k,1+(count.get(k)||0))
 }
 const key=[...count.keys()].sort((x,y)=>count.get(y)-count.get(x))[0]
 const [w,h]=(key||'48x48').split('x').map(Number)
 const width=options.width??options.height??w,height=options.height??options.width??h
 check([width,height].every(v=>Number.isInteger(v)&&v>=24&&v<=192),'帧宽高需在 24–192 像素内。')
 return {width,height,source:options.width||options.height?'explicit':key?'project':'default'}
}
export function characterSheet(p,options){
 check(/^[\p{L}\p{M}\p{N}_-]{1,48}$/u.test(options.name),'角色名仅支持文字、数字、横线、下划线。')
 const {width:w,height:h,source}=frameSize(p,options)
 const width=w*3,height=h*4,stride=width*4+1,raw=Buffer.alloc(stride*height)
 const unit=Math.min(w,h),dx=Math.floor((w-unit)/2),dy=h-unit
 const frames=[]
 for(const [j,dir] of directions.entries())for(let i=0;i<3;i++){
  const pixels=frame(options,dir,i-1)
  let count=0,bottom=-1,minX=w,maxX=-1
  for(let y=0;y<unit;y++)for(let x=0;x<unit;x++){
   const color=pixels[Math.floor((y+.5)*24/unit)][Math.floor((x+.5)*24/unit)]
   if(!color)continue
   const offset=(j*h+y+dy)*stride+(i*w+dx+x)*4+1
   raw.set([...color,255],offset);count++;bottom=y+dy;minX=Math.min(minX,x+dx);maxX=Math.max(maxX,x+dx)
  }
  check(count>0&&bottom===h-1&&minX>0&&maxX<w-1,'角色帧为空、越界或脚底未对齐。')
  frames.push({direction:dir,column:i,bottom,count})
 }
 const image=rgbaPNG(width,height,raw)
 return {image,character:'$'+options.name,frame:[w,h],size:[width,height],source,frames,sha256:hash(image)}
}
