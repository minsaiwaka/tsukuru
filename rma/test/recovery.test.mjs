import test from 'node:test'
import assert from 'node:assert/strict'
import {streamReply} from '../lib/stream.mjs'
import {Project} from '../lib/project.mjs'
import {archivePreview} from '../lib/diff.mjs'
const line=obj=>'data: '+JSON.stringify(obj)+'\r\n\r\n'
const chunk=(delta,finish_reason=null)=>line({choices:[{delta,finish_reason}]})
const part=(i,fn,args)=>({index:i,id:'c'+i,function:{name:fn,arguments:args}})
test('interleaved SSE arguments and final usage survive split UTF-8 frames',async()=>{
 const data=chunk({tool_calls:[part(0,'inspect_map','{"map'),part(1,'knowledge','{"query":"传')]})+
 chunk({tool_calls:[part(1,'','送"}'),part(0,'','Id":1}')]},'tool_calls')+
 line({choices:[],usage:{total_tokens:89}})+'data: [DONE]\r\n'
 const stream=new ReadableStream({start(controller){for(const byte of Buffer.from(data))controller.enqueue(Uint8Array.of(byte));controller.close()}})
 const usages=[]
 const res=await streamReply(new Response(stream),()=>{},r=>usages.push(r))
 const tools=res.choices[0].message.tool_calls
 assert.equal(tools.length,2)
 assert.equal(JSON.parse(tools[0].function.arguments).mapId,1)
 assert.equal(JSON.parse(tools[1].function.arguments).query,'传送')
 assert.equal(usages.length,1)
 assert.equal(usages[0].usage.total_tokens,89)
})
test('an interrupted tool stream must not be executed',async()=>{
 const stream=chunk({tool_calls:[part(0,'draft_hud','{}')]})+'data: [DONE]\r\n'
 await assert.rejects(streamReply(new Response(stream),()=>{},()=>{}),/未完整结束/)
})
test('visible stream omits reasoning fields',async()=>{
 const e=[]
 const stream=chunk({reasoning_content:'PRIVATE'})+chunk({content:'已完成'},'stop')
 await streamReply(new Response(stream),x=>e.push(x),()=>{})
 assert.deepEqual(e,[{type:'delta',text:'已完成'}])
})
test('review difference is limited to the selected event, unaffected commands retained',()=>{
 const p=new Project()
 p.revise({mapId:1,eventId:1,type:'text',oldText:'晚报已经卖完了。',text:'明早再来。'})
 p.revise({mapId:1,eventId:2,type:'transfer',toMap:2,toX:8,toY:9})
 const diff=archivePreview(p,0)
 assert.equal(diff.changes.length,1)
 assert.match(diff.changes[0].before,/晚报/)
 assert.match(diff.changes[0].after,/明早/)
 assert.equal(archivePreview(p,1).changes.length,1)
 assert.throws(()=>archivePreview(p,-1))
})

