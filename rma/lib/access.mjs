import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {check} from './project.mjs'

// A grant only belongs to the currently unlocked workspace and current project.
// Neither the grant nor a tool for changing it is exposed to the model.
export function accessControl(){
 let grant
 function clear(){grant=null}
 function view(p){
  return grant&&grant.root===p.root?{mode:'full',id:grant.id}:{mode:'standard'}
 }
 function change(p,b){
  if(b.mode==='standard'){clear();return}
  check(b.mode==='full'&&b.intent==='enable-auto-delivery'&&b.root===(p.root||'')&&b.rev===p.rev,'请在当前工程选择权限。')
  check(!p.edits.length||p.demo,'请先处理原有草稿，或开新任务。')
  grant={id:randomUUID(),root:p.root}
 }
 function begin(p,b){
  const access=view(p)
  check(b.grant===access.id,'当前权限已改变，请刷新。')
  return access.mode==='full'&&!b.resume&&(!p.edits.length||p.demo)
 }
 return {view,clear,change,begin}
}

// The draft journal is already durable when this is entered. Never convert
// a successful disk write into a "no changes" result due to a later UI error.
export function autoDeliver(p,output,m){
 const log=(result,fields={})=>m.timeline.push({type:'delivery',mode:'full',result,at:Date.now(),...fields})
 if(!m.changes)return
 const unresolved=p.verify().playability?.filter(t=>!t.complete)||[]
 if(unresolved.length){log('held',{reason:'route',issues:unresolved.map(t=>t.stop)});return false}
 if(m.state!=='已完成'){
  log('held',{reason:m.state})
  return
 }
 try{
  const dest=p.demo?p.exportFiles(output,p.rev):p.apply(output,p.rev)
  m.folder=path.join('output',path.basename(dest))
  m.delivery=p.demo?'已导出':'已写入'
  if(!p.demo)m.content=m.content.replace(/已暂存 (\d+) 项 · 结构核对通过 · 未写入工程/,'已写入 $1 项 · 结构核对通过 · 已备份')
   .replace(' staged · Structure checked · Not applied',' applied · Structure checked · Backed up')
   .replace(' 件の変更案 · 構造チェック済み · 未反映',' 件を適用 · バックアップ済み')
   .replace('개 초안 · 구조 확인 · 미적용','개 적용 · 백업 완료')
  log(m.delivery,{folder:m.folder,changes:m.changes})
  return true
 }catch(e){
  log('held',{reason:e.message})
  m.state='有异常'
  m.content+='\n\n自动交付失败，草稿已保留。'+e.message
  return false
 }
}
