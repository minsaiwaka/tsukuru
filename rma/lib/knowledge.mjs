import {installed} from './platform.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {check,hash} from './project.mjs'
const rea=JSON.parse(fs.readFileSync(new URL('../vendor/mv-index.json',import.meta.url),'utf8'))
export function reaLookup(symbol){
 const key=symbol.replace('.prototype.','.')
 const hit=rea.methodIndex[key]
 if(!Array.isArray(hit))return null
 const [file,start,end]=hit
 return {file,start,end,sha256:rea.files[file]}
}
const source=JSON.parse(fs.readFileSync(new URL('../vendor/references.json',import.meta.url),'utf8'))
export const system=fs.readFileSync(new URL('../SYSTEM.md',import.meta.url),'utf8')
const aliases=[['传送','command201'],['对话','command101'],['行走图','Game_CharacterBase.prototype.pattern'],['选择','command102'],['独立开关','Game_SelfSwitches'],['通行','checkPassage'],['碰撞','canPass'],['事件页','findProperPageIndex'],['存档','makeSaveContents'],['插件命令','command356'],['战斗','BattleManager'],['窗口','Window_Base'],['图块','Tilemap'],['伤害','evalDamageFormula'],['场景','SceneManager'],['数据库','loadDatabase'],['开关','Game_Switches'],['变量','Game_Variables'],['插件','PluginManager'],['移动','moveStraight'],['自动执行','checkEventTriggerAuto']]
const files=Object.entries(source).map(([name,body])=>({name,lines:body.split(/\r?\n/)}))
export function knowledge({query,file,line=1}){
 if(file){
  const d=files.find(f=>f.name===file);check(d,'请指定搜索返回的完整文件名。')
  check(Number.isInteger(line)&&line>=1,'行号从 1 开始。')
  return {file,line,lines:d.lines.slice(line-1,line+54).join('\n').slice(0,5800)}
 }
 check(typeof query==='string'&&query.trim(),'请提供查询词。')
 const word=query.trim(),expanded=aliases.find(([x])=>word.includes(x))?.[1]||word
 const k=(/^\d+$/.test(word)?'command'+word:expanded).toLowerCase()
 const hits=[]
 for(const d of files){
  let best,score=-1
  const fn=d.name.toLowerCase().includes(k)
  for(const [i,s] of d.lines.entries()){
   const u=s.toLowerCase()
   if(!u.includes(k))continue
   const rank=(fn?5:0)+(u.includes(k+' = function')||u.includes('function '+k+'(')?15:0)+(u.includes('prototype.')?2:0)+(u.includes('.'+k+' ')?1:0)
   if(rank>score){best=i;score=rank}
  }
  if(best!==undefined||fn){
   const at=best??0
   hits.push({score,file:d.name,line:at+1,fragment:d.lines.slice(at,at+9).join('\n').slice(0,640)})
  }
 }
 return {scope:'历史 MV 引擎及社区 MV/MZ 参考。具体以当前工程为准。',keyword:k,matches:hits.sort((a,b)=>b.score-a.score).slice(0,7)}
}
function safe(root,rel){
 const f=path.join(root,rel);check(fs.realpathSync(f)===f&&fs.statSync(f).size<12000000,'只读工程内常规文件。')
 return fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'')
}
export function engine(p,{symbol}){
 check(typeof symbol==='string'&&/^[A-Za-z_$][\w.$]{2,119}$/.test(symbol),'请提供类或方法标识符。')
 if(p.demo)return knowledge({query:symbol})
 const out=[];let version=null
 const prefix=p.version==='MV'?'rpg_':'rmmz_'
 const main=['core','managers','objects','scenes','sprites','windows'].map(x=>'js/'+prefix+x+'.js')
 for(const file of main.concat(p.plugins.map(x=>'js/plugins/'+x))){
  if(!fs.existsSync(path.join(p.root,file)))continue
  const body=safe(p.root,file)
  if(file===main[0])version=body.match(/RPGMAKER_VERSION\s*=\s*['"]([^'"]+)/)?.[1]
  if(!body.includes(symbol))continue
  const lines=body.split(/\r?\n/)
  const i=lines.findIndex(x=>x.includes(symbol)&&/function|=>|class /.test(x))
  const n=i<0?lines.findIndex(x=>x.includes(symbol)):i
  const plugin=file.startsWith('js/plugins/')
  out.push({file,line:n+1,...(plugin?{note:'插件静态命中，需核对是否启用及实际覆盖。'}:{excerpt:lines.slice(n,n+11).join('\n').slice(0,760)})})
  if(out.length>=28)break
 }
 return {engine:p.version,version,symbol,matches:out}
}
export const tables='Actors Classes Skills Items Weapons Armors Enemies Troops States Animations Tilesets CommonEvents MapInfos Switches Variables'.split(' ')
export function database(p,{table,id,keyword=''}){
 check(tables.includes(table),'未知表。')
 const labels=['Switches','Variables'].includes(table)
 const rows=labels?p.system[table.toLowerCase()]:(p.db[table]??(p.demo?[]:JSON.parse(safe(p.root,'data/'+table+'.json'))))
 check(Array.isArray(rows),'数据表格式不符。')
 const result=rows.map((r,i)=>r?{id:i,name:labels?r:r.name}:null).filter(r=>r&&(!id||r.id===id)&&r.name?.includes(keyword))
 if(id&&!labels&&result.length){
  const {list,pages,note,...entry}=rows[id]
  return {table,entry}
 }
 return {table,count:result.length,rows:result.slice(0,100)}
}

export function engineCompare(p,{symbol}){
 check(!p.demo&&p.version==='MV','请先载入 MV 工程。')
 const dir=path.resolve(installed.stock)
 check(fs.existsSync(path.join(dir,'js','rpg_core.js')),'没有找到 MV 安装目录的 NewData。')
 const base={root:fs.realpathSync(dir),version:'MV',plugins:[]}
 const ref=reaLookup(symbol)
 if(ref&&!symbol.includes('.prototype.')&&/^(Game_|Scene_|Window_|Sprite_|Spriteset_)/.test(symbol))symbol=symbol.replace('.','.prototype.')
 const actual=engine(p,{symbol}),stock=engine(base,{symbol})
 const reference=ref&&{...ref,evidence:rea.evidence,projectMatches:fs.existsSync(path.join(p.root,ref.file))&&fs.realpathSync(path.join(p.root,ref.file))===path.join(p.root,ref.file)&&hash(fs.readFileSync(path.join(p.root,ref.file)))===ref.sha256}
 const files=[...new Set([...stock.matches,...actual.matches].map(m=>m.file).filter(f=>f.startsWith('js/rpg_')))]
 const digest=(r,f)=>fs.existsSync(path.join(r,f))?hash(safe(r,f).replace(/\r\n/g,'\n')):null
 const comparison=files.map(file=>{
  const a=digest(p.root,file),b=digest(base.root,file)
  return {file,sameSource:!!a&&a===b,projectHash:a,stockHash:b}
 })
 return {symbol,actual,stock,reference,comparison,enabled:p.pluginsReport().enabled,scope:'文本命中。哈希忽略 BOM 与 CRLF，命中不证明调用。'}
}
