import {createInterface} from 'node:readline/promises'
import {Writable} from 'node:stream'
import {accountBase,resetAccount} from '../lib/accounts.mjs'

if(!process.stdin.isTTY||!process.stdout.isTTY){
 console.error('请直接从 config 目录运行 reset.cmd。')
 process.exit(1)
}
let masked=false
const output=new Writable({write(chunk,_enc,cb){if(!masked)process.stdout.write(chunk);cb()}})
const rl=createInterface({input:process.stdin,output,terminal:true,historySize:0})
async function secret(label){
 process.stdout.write(label+'（输入不回显） ')
 masked=true
 try{return await rl.question('')}finally{masked=false;process.stdout.write('\n')}
}
try{
 console.log('Tsukuru · 本地账户恢复\n关闭 Tsukuru 后继续。请妥善保管新恢复码。')
 const id=await rl.question('账户 ID  ')
 const code=await secret('恢复码')
 const password=await secret('新密码，至少 15 个字符')
 if(await secret('确认密码')!==password)throw Error('密码不一致。')
 const next=await resetAccount(accountBase,id,code,password)
 console.log('重置完成。原恢复码与免密登录已失效。\n请保存新恢复码，仅显示一次。\n'+next)
}catch{
 console.error('重置失败，请检查 ID、恢复码及两次输入的密码。')
 process.exitCode=1
}finally{rl.close()}
