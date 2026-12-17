import {owner} from './accounts.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {check,hash} from './project.mjs'

const norm=s=>s.normalize('NFC').toLowerCase()
function stem(s){
 check(typeof s==='string'&&s.length<=180,'请填写笔记标题。')
 const name=s.trim().replace(/\.md$/i,'')
 const parts=name.split('/')
 check(parts.length<=12&&parts.every(v=>v&&v===v.trim()&&!/^[.]|[.]$|[<>:"\\|?*#\[\]\x00-\x1f]|^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(v)),'请使用「目录/标题」格式。')
 return name
}
function properties(body){
 const head=body.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
 const tags=new Set(),aliases=[]
 if(head){
  let key
  for(const line of head[1].split(/\r?\n/)){
   const pair=line.match(/^(tags?|aliases?):\s*(.*)$/i)
   if(pair)key=pair[1].toLowerCase()
   else if(!/^\s*-\s+/.test(line))key=null
   if(!key)continue
   for(let value of (pair?pair[2]:line.replace(/^\s*-\s+/, '')).replace(/^\[|\]$/g,'').split(',')){
    value=value.trim().replace(/^["']|["']$/g,'')
    if(value)key.startsWith('tag')?tags.add(value.replace(/^#/,'')):aliases.push(value)
   }
  }
 }
 const text=body.slice(head?.[0].length||0).replace(/(?:\x60{3}|~~~)[\s\S]*?(?:\x60{3}|~~~)|\x60[^\x60\n]*\x60|<!--[\s\S]*?-->/g,' ')
 for(const m of text.matchAll(/(?:^|[\s，。；（(])#([\p{L}\p{N}_/-]+)/gu))tags.add(m[1])
 const out=new Set()
 for(const m of text.matchAll(/\[\[([^\]\n]+?)\]\]/g)){
  const name=m[1].split(/[|#]/)[0].trim().replace(/\.md$/i,'')
  if(name)out.add(name)
 }
 return {aliases,tags:[...tags],out:[...out]}
}
function ensure(dir){
 if(!fs.existsSync(dir))fs.mkdirSync(dir)
 check(!fs.lstatSync(dir).isSymbolicLink()&&fs.realpathSync(dir)===dir,'知识库不能通过链接目录访问。')
 return dir
}
export function vault(home,p){
 const store=owner(),record='vault-'+hash(p.root||'demo')
 const account=store?.get(record,{folders:[],notes:[]})
 const dir=store?'work/notes':ensure(path.join(ensure(path.join(fs.realpathSync(home),'Vaults')),p.root?'Project-'+hash(p.root).slice(0,20):'Demo'))
 const folders=[]
 const docs=new Map(),titles=new Map(),skipped=[]
 let bytes=0
 function walk(folder,prefix='',depth=0){
  for(const f of fs.readdirSync(folder,{withFileTypes:true})){
   if(f.name.startsWith('.')||f.isSymbolicLink()||f.name==='node_modules')continue
   const file=path.join(folder,f.name)
   if(f.isDirectory()&&depth<11){folders.push(prefix+f.name);walk(file,prefix+f.name+'/',depth+1);continue}
   if(!f.isFile()||!f.name.toLowerCase().endsWith('.md'))continue
   const name=prefix+f.name.slice(0,-3)
   try{
    const size=fs.statSync(file).size
    check(size<=256000&&bytes+size<=25000000&&docs.size<4000,'超过索引预算')
    const data=fs.readFileSync(file)
    index(name,data)
   }catch{skipped.push(name)}
  }
 }
 function index(name,data){
  bytes+=data.length
  const body=data.toString('utf8').replace(/^\uFEFF/,'')
  const {tags,aliases,out}=properties(body)
  const key=norm(name)
  check(!docs.has(key),'重名')
  docs.set(key,{name,body,tags,aliases,out,revision:hash(data),links:[],backlinks:[],missing:[],ambiguous:[]})
  for(const title of [name.split('/').at(-1),...aliases]){
   const k=norm(title)
   if(!titles.has(k))titles.set(k,new Set())
   titles.get(k).add(key)
  }
 }
 if(store){
  folders.push(...account.folders)
  for(const row of account.notes)index(row.name,Buffer.from(row.body))
 }else walk(dir)
 function keepFolder(name){
  if(!name)return
  const parts=stem(name).split('/')
  check(parts.length<=11,'目录层级超过 11 层。')
  for(let i=1;i<=parts.length;i++){
   const folder=parts.slice(0,i).join('/')
   if(!folders.includes(folder))folders.push(folder)
  }
 }
 function commit(notes){
  check(notes.length<=4000&&notes.reduce((n,v)=>n+Buffer.byteLength(v.body),0)<=25000000,'超过索引预算')
  store.save(record,{folders:folders.sort(),notes})
 }
 function exportNotes(base){
  const dest=path.join(base,'Notes-'+randomUUID())
  fs.mkdirSync(dest,{recursive:true})
  for(const folder of folders)fs.mkdirSync(path.join(dest,stem(folder)),{recursive:true})
  for(const d of docs.values())fs.writeFileSync(path.join(dest,stem(d.name)+'.md'),d.body,{flag:'wx'})
  return dest
 }
 const docsFor=name=>{
  const k=norm(name)
  if(docs.has(k))return [docs.get(k)]
  return [...(titles.get(k)||[])].map(v=>docs.get(v))
 }
 for(const d of docs.values()){
  for(const ref of d.out){
   const hits=docsFor(ref)
   if(!hits.length)d.missing.push(ref)
   else if(hits.length>1)d.ambiguous.push(ref)
   else if(!d.links.includes(hits[0].name)){
    d.links.push(hits[0].name)
    hits[0].backlinks.push(d.name)
   }
  }
 }
 function read(name){
  check(typeof name==='string','请指定笔记。')
  const hits=docsFor(name.replace(/\.md$/i,''))
  check(hits.length===1,hits.length?'存在同名笔记，请指定目录。':'没有找到这篇笔记。')
  return hits[0]
 }
 function search(query='',offset=0){
  const q=norm(query.trim()).split(/\s+/).filter(Boolean)
  const hits=[]
  for(const d of docs.values()){
   const title=norm([d.name,...d.aliases].join(' ')),text=norm(d.body)
   const tags=d.tags.map(t=>'#'+norm(t))
   if(!q.every(k=>k.startsWith('#')?tags.includes(k):title.includes(k)||text.includes(k)||tags.some(t=>t.includes(k))))continue
   const pos=Math.max(0,text.indexOf(q[0]||'')-38)
   const preceding=d.body.slice(0,Math.max(0,text.indexOf(q[0]||''))).split(/\r?\n/)
   const titleLine=preceding.findLastIndex(s=>/^#{1,6}\s+/.test(s))
   hits.push({name:d.name,line:preceding.length,section:titleLine>=0?preceding[titleLine]:undefined,tags:d.tags,related:d.backlinks.length,snippet:d.body.slice(pos,pos+128),score:q.filter(k=>title.includes(k)).length})
  }
  hits.sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name,'zh'))
  return {count:hits.length,matches:hits.slice(offset,offset+60),next:offset+60<hits.length?offset+60:null,skipped:skipped.length}
 }
 function save({name,body,revision}){
  const n=stem(name)
  check(typeof body==='string'&&body.length<=40000,'编辑器最多保存 40000 字。')
  if(store){
   const old=docs.get(norm(n))
   check(revision?old?.revision===revision:!old,revision?'笔记已变化。':'同名笔记已存在。')
   keepFolder(n.split('/').slice(0,-1).join('/'))
   commit([...account.notes.filter(x=>norm(x.name)!==norm(n)),{name:n,body}])
   return n
  }
  const parts=n.split('/'),file=parts.pop()+'.md'
  let dest=dir
  for(const part of parts)dest=ensure(path.join(dest,part))
  dest=path.join(dest,file)
  const matches=()=>fs.existsSync(dest)&&fs.lstatSync(dest).isFile()&&fs.statSync(dest).size<=256000&&revision===hash(fs.readFileSync(dest))
  if(!revision){
   check(!docs.has(norm(n))&&!fs.existsSync(dest),'同名笔记已存在。')
   fs.writeFileSync(dest,body,{flag:'wx'})
  }else{
   check(matches(),'笔记已在别处修改，请保留当前内容并重新打开。')
   const tmp=dest+'.'+randomUUID()+'.tmp'
   fs.writeFileSync(tmp,body,{flag:'wx'})
   try{check(matches(),'笔记已变化。');fs.renameSync(tmp,dest)}finally{fs.rmSync(tmp,{force:true})}
  }
  return n
 }
 function excerpt({name,line=1,lines=80}){
  const {body,...meta}=read(name),all=body.split(/\r?\n/)
  check(line>=1&&line<=all.length,'起始行越界。')
  const end=Math.min(all.length,line-1+Math.min(lines,200))
  return {...meta,line,end,next:end<all.length?end+1:null,body:all.slice(line-1,end).join('\n')}
 }
 function mkdir(name){
  const folder=stem(name)
  if(store){keepFolder(folder);commit(account.notes);return folder}
  check(folder.split('/').length<=11,'目录层级超过 11 层。')
  let dest=dir
  for(const part of folder.split('/'))dest=ensure(path.join(dest,part))
  return folder
 }
 function move({name,folder,revision}){
  const d=read(stem(name))
  check(d.revision===revision,'笔记已有外部修改。')
  if(store&&folder)keepFolder(folder)
  const dest=(folder?(store?stem(folder):mkdir(folder))+'/':'')+d.name.split('/').at(-1)
  check(dest.length<=180&&!docs.has(norm(dest)),'目标已存在或路径过长。')
  const from=path.join(dir,d.name+'.md'),to=path.join(dir,dest+'.md')
  if(!store)check(fs.realpathSync(from)===from&&fs.lstatSync(from).isFile()&&hash(fs.readFileSync(from))===revision,'笔记已变动。')
  const updates=[]
  for(const row of docs.values()){
   if(!row.links.includes(d.name))continue
   const next=row.body.replace(/(\[\[)([^\n|#\]]+)(?=[|#\]])/g,(whole,open,target)=>norm(target.trim().replace(/\.md$/i,''))===norm(d.name)?open+dest:whole)
   if(next!==row.body){
    check(next.length<=40000,'存在太长的关联笔记，请在 Obsidian 中移动。')
    updates.push({row,next})
   }
  }
  if(store){
   const changed=new Map(updates.map(x=>[x.row.name,x.next]))
   commit(account.notes.map(x=>({name:x.name===d.name?dest:x.name,body:changed.get(x.name)??x.body})))
   return dest
  }
  fs.copyFileSync(from,to,fs.constants.COPYFILE_EXCL)
  const written=[]
  try{
   check(hash(fs.readFileSync(to))===revision,'移动时笔记已变化。')
   for(const {row,next} of updates){
    const target=row===d?dest:row.name
    save({name:target,body:next,revision:row.revision})
    written.push({name:target,body:row.body,revision:hash(next)})
   }
   check(hash(fs.readFileSync(from))===revision,'移动时笔记已变化。')
   fs.unlinkSync(from)
  }catch(e){
   for(const old of written.reverse())try{save(old)}catch{}
   if(fs.existsSync(to)&&hash(fs.readFileSync(to))===revision)fs.unlinkSync(to)
   throw e
  }
  return dest
 }
 return {dir,read,search,save,exportNotes,excerpt,mkdir,move,folders,names:[...docs.values()].map(d=>d.name)}

}
