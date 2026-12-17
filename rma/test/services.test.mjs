import test from 'node:test'
import assert from 'node:assert/strict'
import {libraryPaths,systemPaths} from '../lib/platform.mjs'
import {serviceSpec,providers,kinds} from '../lib/services.mjs'
import {mediaPayload,decodeMedia,requestService} from '../lib/media-network.mjs'
import {convert,preflight,checkName} from '../lib/media-files.mjs'
import {serviceBindings} from '../lib/media.mjs'
import {Project} from '../lib/project.mjs'
import {encodePixels} from '../lib/pixels.mjs'
import {classify} from '../lib/tasks.mjs'
import http from 'node:http'

const spec=(provider,kind)=>serviceSpec(kind,{provider,key:'unit-test',model:'manual-test',voice:'test-voice'})
const png=encodePixels({palette:['#556677'],rows:['11','.1']}).image
function speechFixture(){
 const b=Buffer.alloc(3244)
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8)
 b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22)
 b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34)
 b.write('data',36);b.writeUInt32LE(b.length-44,40)
 return b
}
const wav=speechFixture()
test('Windows Steam VDF on multiple disks, Chinese folders and coherent installation overrides',()=>{
 const external='E:\\游戏 文件\\steamapps\\common\\RPG Maker MV'
 const text='"libraryfolders"\r\n{\n "path" "E:\\\\游戏 文件"\n"2" "F:\\\\Games"\n"123" "234"\n"path" "\\\\network"\n}'
 assert.deepEqual(libraryPaths(text),['E:\\游戏 文件','F:\\Games'])
 const r=systemPaths({},'C:\\Steam',()=>text,f=>f.startsWith(external)||f==='C:\\Steam\\steamapps\\common\\RPG Maker MV\\nwjs-win-test\\game.exe')
 assert.equal(r.binary,external+'\\nwjs-win-test\\game.exe')
 assert.equal(r.stock,external+'\\NewData')
 assert.equal(r.editor,external+'\\RPGMV.exe')
 const manual=systemPaths({RMA_MV_HOME:'F:\\MV',RMA_MV_RUNTIME:'G:\\NW.exe'},'',()=>'',()=>false)
 assert.deepEqual(manual,{editor:'F:\\MV\\RPGMV.exe',binary:'G:\\NW.exe',stock:'F:\\MV\\NewData'})
})
test('14 reference rows have the advertised adapter combinations, plus six extra routes',()=>{
 const expected={deepseek:'110110',anthropic:'110000',openai:'111111',gemini:'111001',minimax:'111010',glm:'110111',qwen:'111111',kimi:'110000',doubao:'111001',ernie:'110000',mimo:'110110',cowagent:'111111',linkai:'111111',compatible:'111111'}
 assert.equal(Object.keys(providers).length,20)
 for(const [id,bits] of Object.entries(expected)){
  assert.equal(['chat',...kinds].map(k=>Number(!!providers[id].features[k])).join(''),bits,id)
 }
 for(const [id,row] of Object.entries(providers))for(const kind of kinds){
  if(!row.features[kind]){assert.throws(()=>spec(id,kind));continue}
  const s=serviceSpec(kind,{provider:id,key:'unit',model:'test',voice:'sample',endpoint:id==='compatible'?'http://localhost:1234/v1':''})
  assert.ok(s.url.href&&!s.url.href.includes('undefined'),id+kind)
  const body=mediaPayload(s,{text:'sample',inputs:['sample'],data:kind==='vision'?png:wav})
  assert.ok(body)
 }
})
test('vision transports encode the supplied PNG and normalize textual output',()=>{
 for(const [id,raw] of Object.entries({
  deepseek:{choices:[{message:{content:'ok'}}]},
  anthropic:{stop_reason:'end_turn',content:[{type:'text',text:'ok'}]},
  responses:{status:'completed',output:[{type:'message',content:[{type:'output_text',text:'ok'}]}]},
  gemini:{candidates:[{finishReason:'STOP',content:{parts:[{text:'ok'}]}}]}
 })){
  const s=spec(id,'vision')
  const body=mediaPayload(s,{data:png,text:'test'})
  assert.ok(JSON.stringify(body).includes(png.toString('base64')))
  assert.equal(decodeMedia(s,raw),'ok')
 }
 assert.throws(()=>mediaPayload(spec('openai','vision'),{data:wav,text:'test'}))
})
test('ASR multipart, DeepSeek fixed endpoints, Qwen and MiMo dialogue envelopes',()=>{
 const ds=spec('deepseek','asr')
 assert.equal(ds.url.pathname,'/v1/tools/asr')
 assert.equal(mediaPayload(ds,{data:wav}).get('model'),null)
 assert.equal(mediaPayload(spec('openai','asr'),{data:wav}).get('file').type,'audio/wav')
 assert.deepEqual(mediaPayload(spec('deepseek','tts'),{text:'你好'}),{text:'你好',voice_id:'test-voice',format:'wav'})
 const q=serviceSpec('asr',{provider:'qwen',model:'qwen3-fixture',key:'unit'})
 assert.ok(mediaPayload(q,{data:wav}).input.messages[0].content[0].audio.startsWith('data:audio/wav;'))
 assert.equal(decodeMedia(q,{output:{choices:[{message:{content:[{text:'对白'}]}}]}}),'对白')
 assert.deepEqual(decodeMedia(spec('mimo','tts'),{choices:[{message:{audio:{data:wav.toString('base64')}}}]}),wav)
 assert.deepEqual(decodeMedia(spec('minimax','tts'),{data:{audio:wav.toString('hex')}}),wav)
})
test('image payloads, inline images, storage links, vector order and malformed responses',()=>{
 const data=png.toString('base64')
 assert.deepEqual(decodeMedia(spec('gemini','image'),{candidates:[{content:{parts:[{inlineData:{data}}]}}]}),png)
 assert.deepEqual(decodeMedia(spec('minimax','image'),{data:{image_base64:[data]}}),png)
 assert.equal(decodeMedia(spec('qwen','image'),{output:{choices:[{message:{content:[{image:'https://example.com/file'}]}}]}}).link,'https://example.com/file')
 const a=spec('openai','embedding')
 assert.deepEqual(decodeMedia(a,{data:[{index:1,embedding:[2]},{index:0,embedding:[3]}]}),[[3],[2]])
 assert.throws(()=>decodeMedia(a,{data:[{index:0,embedding:[1]},{index:0,embedding:[2]}]}))
 assert.throws(()=>decodeMedia(a,{data:[{index:0}]}))
 assert.deepEqual(decodeMedia(spec('doubao','embedding'),{data:{embedding:[0,1]}}),[[0,1]])
 assert.deepEqual(decodeMedia(spec('gemini','embedding'),{embedding:{values:[1,2]}}),[[1,2]])
 assert.throws(()=>decodeMedia(spec('openai','image'),{data:[]}))
})
test('tool authorization, local token isolation and Windows file name collision checks',()=>{
 const bindings=serviceBindings(Object.fromEntries(kinds.map(kind=>[kind,{agent:kind!=='tts',key:'unit',provider:'openai',model:'manual-model'}])))
 assert.deepEqual(Object.keys(bindings),['inspect_picture','generate_picture','semantic_notes'])
 assert.throws(()=>serviceSpec('vision',{provider:'deepseek',model:'custom-id',endpoint:'https://example.com/test'}))
 assert.throws(()=>serviceSpec('image',{provider:'local',model:'x',endpoint:'https://example.com'}))
 assert.throws(()=>serviceSpec('image',{provider:'openai',key:'test',endpoint:'https://example.com?k=1'}))
 const p=new Project()
 p.extra.set('img/pictures/Hero.png',png)
 for(const bad of ['hero','CON','lpt1','../Hi','A.jpg',''])assert.throws(()=>checkName(p,'image',bad))
 assert.deepEqual(checkName(p,'tts','挨拶_01'),['audio/se/挨拶_01.ogg','audio/se/挨拶_01.m4a'])
 assert.ok(classify([{tool:'voice_line'}],'test').includes('角色配音'))
})
test('Windows FFmpeg transcodes silence to both game formats and a 16 kHz transcription stream',async t=>{
 try{await preflight('tts')}catch(e){t.skip(e.message);return}
 await preflight('image');await preflight('asr')
 const [pic,ogg,m4a,audio]=await Promise.all([convert(png,'png'),convert(wav,'ogg'),convert(wav,'m4a'),convert(wav,'wav')])
 assert.equal(pic.readUInt32BE(16),2)
 assert.equal(ogg.toString('ascii',0,4),'OggS')
 assert.equal(m4a.toString('ascii',4,8),'ftyp')
 assert.equal(audio.readUInt32LE(4),audio.length-8)
 assert.equal(audio.readUInt32LE(24),16000)
 assert.ok((await convert(m4a,'wav')).length>3000)
 assert.ok((await convert(ogg,'wav')).length>3000)
})
test('a failed paid media request is attempted once with no silent fallback or fabricated token count',async t=>{
 let n=0
 const srv=http.createServer((req,res)=>{n++;req.resume();res.writeHead(429);res.end()})
 await new Promise(r=>srv.listen(0,'127.0.0.1',r))
 t.after(()=>srv.close())
 const s=serviceSpec('image',{provider:'compatible',model:'sample',endpoint:'http://127.0.0.1:'+srv.address().port+'/v1'})
 const events=[]
 await assert.rejects(requestService(s,{text:'a picture'},null,e=>events.push(e)),/HTTP 429/)
 assert.equal(n,1)
 assert.equal(events.at(-1).reading.total,null)
})

test('Explorer is limited to existing reviewed export directories',async t=>{
 const {exportDirectory}=await import('../lib/platform.mjs')
 const {default:fs}=await import('node:fs')
 const {default:path}=await import('node:path')
 const {tmpdir}=await import('node:os')
 const tmp=fs.mkdtempSync(path.join(tmpdir(),'tsukuru-reveal-'))
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}))
 const base=path.join(tmp,'exports')
 const child=path.join(base,'Patch-2026-01-01T10-20-00.000Z-001122')
 fs.mkdirSync(child,{recursive:true})
 assert.throws(()=>exportDirectory(base,child))
 fs.writeFileSync(path.join(child,'review.json'),'{}')
 assert.equal(exportDirectory(base,child),fs.realpathSync(child))
 assert.throws(()=>exportDirectory(base,tmp))
 assert.throws(()=>exportDirectory(base,'explorer.exe'))
})
test('a text reply stays text, including the inherited String.link method',async t=>{
 const srv=http.createServer((req,res)=>{req.resume();res.end(JSON.stringify({text:'车站在西门'}))})
 await new Promise(r=>srv.listen(0,'127.0.0.1',r))
 t.after(()=>srv.close())
 const s=serviceSpec('asr',{provider:'compatible',model:'sample',endpoint:'http://127.0.0.1:'+srv.address().port+'/v1'})
 assert.equal(await requestService(s,{data:wav},null,()=>{}),'车站在西门')
})