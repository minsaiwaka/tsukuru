import {crc32,deflateSync} from 'node:zlib'
import {check} from './project.mjs'

function uint(n){const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
function chunk(tag,data){
 const bytes=Buffer.concat([Buffer.from(tag),data])
 return Buffer.concat([uint(data.length),bytes,uint(crc32(bytes))])
}
// An explicit pixel grid produces an RGBA PNG without executing generated code.
export function encodePixels({palette,rows,scale=1,kind='picture'}){
 check(Array.isArray(palette)&&palette.length>0&&palette.length<=15&&palette.every(c=>/^#[0-9a-fA-F]{6}$/.test(c)),'需要 1–15 个 #RRGGBB 色值。')
 check(Number.isInteger(scale)&&scale>=1&&scale<=8,'像素倍率需为 1–8。')
 check(rows.length&&rows.length<=192&&rows[0]?.length&&rows[0].length<=192&&rows.every(r=>r.length===rows[0].length&&/^[.0-9A-F]+$/i.test(r)),'像素行要等宽，最多 192 × 192。')
 const width=rows[0].length*scale,height=rows.length*scale
 if(kind==='character')check(rows[0].length%3===0&&rows.length%4===0,'单人行走图需按 3 列 4 行绘制。')
 const colors=palette.map(c=>Buffer.from(c.slice(1)+'ff','hex'))
 const raw=Buffer.alloc((width*4+1)*height)
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const id=rows[Math.floor(y/scale)][Math.floor(x/scale)]
  if(id==='.'||id==='0')continue
  const rgb=colors[parseInt(id,16)-1]
  check(rgb,'像素索引 '+id+' 超出了 '+palette.length+' 色的色板。第 '+(1+Math.floor(y/scale))+' 行，第 '+(1+Math.floor(x/scale))+' 列。')
  rgb.copy(raw,y*(width*4+1)+1+x*4)
 }
 return {image:rgbaPNG(width,height,raw),width,height}
}
export function rgbaPNG(width,height,raw){
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([uint(width),uint(height),Buffer.from([8,6,0,0,0])])),
  chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])
}
