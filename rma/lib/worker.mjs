import {parentPort,workerData} from 'node:worker_threads'
try{
 const {run}=await import(workerData.url)
 const result=await run(workerData.args,workerData.state)
 if(result===undefined||JSON.stringify(result).length>240000)throw Error('请返回小于 240000 字符的 JSON。')
 parentPort.postMessage({result})
}catch(e){parentPort.postMessage({error:e.message||String(e)})}
