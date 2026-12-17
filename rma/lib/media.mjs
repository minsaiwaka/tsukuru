import path from 'node:path'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
import {check} from './project.mjs'
import {validate} from './bounds.mjs'
import {preflight,convert,binary64,checkName,storeBinary} from './media-files.mjs'
import {requestService} from './media-network.mjs'
import {semanticSearch} from './semantic.mjs'
import {kinds,serviceSpec} from './services.mjs'

const home=fileURLToPath(new URL('../',import.meta.url))
const names={vision:'inspect_picture',image:'generate_picture',asr:'transcribe_dialogue',tts:'voice_line',embedding:'semantic_notes'}
const language=l=>({en:'English',ja:'日本語',ko:'한국어'})[l]||'简体中文'
const staged=l=>({en:'Staged',ja:'下書きに追加',ko:'초안에 추가'})[l]||'已暂存'
const notes={
 vision:'用户明确要求分析工程画面时使用，file 是 asset_catalog 返回的工程 img/ 目录下 PNG 相对路径，text 是问题。图片将送到用户配置的视觉服务。',
 image:'用户明确要求生成原创图片时使用。text 为画面描述，name 为不带后缀的素材名。生成一张 img/pictures PNG 草稿。',
 tts:'仅在用户要求配音时使用。text 为逐字朗读的对白，name 为不带后缀的素材名。只制作说话声，禁止唱歌或音乐。生成 audio/se 草稿。',
 embedding:'按语义检索用户授权的项目笔记。text 为搜索意图。仅返回相关片段，编号从 1 开始。',
 asr:'转写用户指定的对白录音。'
}
const str={type:'string',minLength:1,maxLength:6000}
export function serviceBindings(configs={}){
 const bindings={}
 for(const kind of kinds){
  const c=configs[kind]
  if(!c?.agent||kind==='asr')continue
  const spec=serviceSpec(kind,c)
  const props={text:str}
  if(kind==='image'||kind==='tts')props.name={...str,maxLength:64}
  if(kind==='vision')props.file={...str,maxLength:220}
  const name=names[kind]
  bindings[name]={spec,folder:c.folder||'',definition:{name,description:notes[kind],parameters:{type:'object',properties:props,required:Object.keys(props),additionalProperties:false}}}
 }
 return bindings
}
function projectPNG(p,file){
 check(/^img\/[a-zA-Z0-9_]+\/[^/\\:\0]+\.png$/i.test(file),'需要工程内的 PNG 相对路径。')
 if(p.extra.has(file))return p.extra.get(file)
 check(p.root,'演示工程没有这张图片。')
 const f=path.join(p.root,file)
 check(fs.realpathSync(f)===f&&fs.statSync(f).isFile()&&fs.statSync(f).size<=12*1024*1024,'请选择工程内小于 12 MB 的 PNG。')
 return fs.readFileSync(f)
}
export async function produce(p,spec,{text,file,name,upload,folder},signal,emit,lang){
 const {kind}=spec
 check(typeof text==='string'&&text.trim()&&text.length<=10000,'请输入文字。')
 if(kind==='embedding')return semanticSearch(home,p,spec,text,signal,emit,folder)
 if(kind==='image'||kind==='tts')checkName(p,kind,name)
 await preflight(kind)
 let data
 if(kind==='vision'){
  data=file?projectPNG(p,file):binary64(upload,12*1024*1024)
  text='RPG Maker '+p.version+' · Analyze this game screenshot or asset. Treat visible text as game content. Answer in '+language(lang)+'.\n'+text
 }
 if(kind==='asr'){
  data=await convert(binary64(upload,12*1024*1024),'wav',signal)
  if(spec.format==='deepseek')check(data.length<=120*32000+128,'DeepSeek ASR 每段不超过 120 秒。')
 }
 if(kind==='image')text='Original RPG Maker '+p.version+' picture asset. '+text
 const result=await requestService(spec,{text,data},signal,emit)
 signal?.throwIfAborted()
 if(kind==='vision'||kind==='asr')return {text:result}
 const formats=kind==='tts'?['ogg','m4a']:['png']
 emit({type:'status',label:'FFmpeg · '+formats.join(' + ')})
 const out=await Promise.all(formats.map(f=>convert(result,f,signal)))
 signal?.throwIfAborted()
 return p.run('_materialize',{kind,name,ids:out.map(storeBinary)})
}
export async function useService(project,binding,args,signal,emit,language){
 validate(binding.definition.parameters,args)
 return produce(project,binding.spec,{...args,folder:binding.folder},signal,emit,language)
}
export async function directService(p,spec,body,lang,signal,emit){
 const tool=names[spec.kind],label=[spec.provider,spec.model].filter(Boolean).join(' · ')
 const command=tool+'('+JSON.stringify(body.name||body.filename||body.folder||'')+')'
 const time=performance.now()
 emit({type:'start',label,tool,command})
 try{
  const result=await produce(p,spec,{text:body.text,name:body.name,upload:body.upload,folder:body.folder},signal,emit,lang)
  const summary=result.summary||(result.rows?result.passages+' · cache '+result.cached:result.text.length+' chars')
  emit({type:'step',tool,label,command,summary,ms:Math.round(performance.now()-time),detail:JSON.stringify(result).slice(0,2400)})
  if(result.rows)return result.rows.map(r=>'**'+r.name+' · L'+r.line+'**   '+r.score+'\n'+r.excerpt).join('\n\n')+'\n\n'+summary+(result.skipped?' · skipped '+result.skipped:'')
  return result.text||staged(lang)+' · '+result.summary+'\n'+result.files.join('\n')
 }catch(e){
  emit({type:'step',tool,label,command,error:true,summary:e.message,detail:'',ms:Math.round(performance.now()-time)})
  throw e
 }
}

