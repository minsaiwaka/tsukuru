import {installed} from './platform.mjs'
import {execFile} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import {promisify} from 'node:util'
const execute=promisify(execFile)
export async function editorWindow(child,title,action){
 if(!child?.pid||child.exitCode!==null||!title)throw Error('编辑器没有载入目标工程，请检查 Steam 和工程文件。')
 const helper=fileURLToPath(new URL('editor.ps1',import.meta.url))
 const pw=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
 try{
  const {stdout}=await execute(pw,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',helper,String(child.pid),action],{
   env:{...process.env,TSUKURU_EDITOR_EXE:installed.editor,TSUKURU_EDITOR_TITLE:title},windowsHide:true,timeout:16500})
  return JSON.parse(stdout.replace(/^\uFEFF/,''))
 }catch{throw Error('未确认 MV 工程窗口或绿色试玩按钮。检查 Steam、弹窗与工具栏。')}
}
