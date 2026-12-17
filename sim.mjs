import {Project} from './rma/lib/project.mjs'
import {runAgent,active,catalog} from './rma/lib/agent.mjs'
import {createServer} from 'node:http'
import {once} from 'node:events'
import assert from 'node:assert/strict'
let counter=0,turns=[]
const mock=createServer(async(req,res)=>{
 let body=''
 for await(const c of req)body+=c
 const msg=JSON.parse(body)
 const actions=turns.shift()
 if(actions)for(const [name] of actions)assert(msg.tools.find(t=>t.function.name===name))
 const message=actions?{role:'assistant',content:null,tool_calls:actions.map(([name,args])=>({type:'function',id:'c'+(++counter),function:{name,arguments:JSON.stringify(args)}}))}:{role:'assistant',content:'模拟响应已结束。'}
 res.end(JSON.stringify({choices:[{finish_reason:actions?'tool_calls':'stop',message}]}))
})
mock.listen(0,'127.0.0.1')
await once(mock,'listening')
const p=new Project(),items=active(catalog(),{})
const update=state=>['update_plan',{items:[{title:'创建角色和剧情',state}]}]
async function run(text,batches){
 console.log('SCENARIO',text,'[MOCK HTTP + REAL TOOLS]')
 turns=batches
 const result=await runAgent({project:p,items,text,provider:'local',model:'mock',endpoint:'http://127.0.0.1:'+mock.address().port,emit:e=>{if(e.type==='step')console.log(e.error?'ERROR':'OK',e.command.slice(0,120),e.summary)}})
 assert.equal(turns.length,0)
 console.log(result)
}
try{
 await run('01 修复已有错误',[[['audit',{}],['inspect_map',{mapId:1,eventId:2}]],[['revise_event',{mapId:1,eventId:2,type:'transfer',toMap:2,toX:8,toY:9}]]])
 assert.equal(p.scan().errors,0)
 await run('02 角色、职业与剧情',[[update('running'),['draft_actor',{cloneFrom:1,actorId:2,name:'阿舟'}],['draft_curve',{classId:1,param:'atk',levelFrom:1,levelTo:3,from:10,to:16}]],[['actor_stats',{actorId:2,levels:[2]}],['draft_scene',{mapId:1,name:'道别',x:14,y:7,beats:[{type:'say',actorId:2,text:'回头见。'},{type:'switch',id:1,value:1}]}]],[update('done')]])
 assert.equal(p.db.Classes[1].params[2][2],13)
 assert.equal(p.get(1).events.at(-1).pages[0].list[2].code,121)
 await run('03 美术、UI、脚本、制作文档与音频引用',[[['draft_pixel',{name:'Lamp',kind:'picture',palette:['#989828'],rows:['.1.','111','.1.']}],['draft_ui',{fontSize:22}],['draft_plugin',{name:'MyMemo',source:'(function(){})();'}]],[['asset_catalog',{kind:'pictures'}],['music_audit',{}],['draft_document',{title:'第一幕',content:'北门外的旅人向阿舟告别。'}]]])
 assert.equal(p.outputs().size,7)
 console.log('PASS 3/3',Array.from(p.outputs().keys()))
}finally{mock.closeAllConnections();mock.close()}
