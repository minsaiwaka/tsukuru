import {start,walk,input,status} from './live.mjs'
import {traceQuest} from './quest-run.mjs'
import {mapTools} from './map-tools.mjs'
import {cuesTool,verifyCues} from './presentation.mjs'
import {obj,uint} from './journey.mjs'
const last=new WeakMap()
export function recentPlay(p){
 const st=status(p)
 if(st)return st
 const r=last.get(p)
 if(r?.rev===p.rev)return r.state
}
export function retainChecks(state,args,run){
 if(!run.started)return run
 const key=JSON.stringify([args.mode,args.steps.map(t=>[t.mapId,t.eventId,t.outcome,t.choices])])
 const refs=state.playChecks??={}
 const checks=(args.expect||[]).map(t=>JSON.stringify(Object.fromEntries(Object.entries(t).sort())))
 const prev=refs[key]||[]
 const available=checks.slice()
 const absent=prev.filter(t=>{
  const i=available.indexOf(t)
  if(i<0)return true
  available.splice(i,1)
  return false
 })
 refs[key]=prev.concat(available)
 if(absent.length){
  run.omitted=absent.map(t=>JSON.parse(t))
  run.complete=false
  run.summary+=' · 遗漏既有检查 '+absent.length+' 项，需保留断言并按帧序排列'
 }
 state.playStatus??={}
 state.playStatus[key]=run.complete?'':run.summary
 if(run.complete){
  for(const old of Object.keys(state.playStatus)){
   if(!state.playStatus[old])continue
   const [mode,steps]=JSON.parse(old)
   if(mode!==args.mode||steps.length>args.steps.length||JSON.stringify([mode,args.steps.slice(0,steps.length).map(t=>[t.mapId,t.eventId,t.outcome,t.choices])])!==old)continue
   const remaining=checks.slice()
   if(refs[old].every(test=>{
    const index=remaining.indexOf(test)
    if(index<0)return false
    remaining.splice(index,1)
    return true
   }))state.playStatus[old]=''
  }
 }
 return run
}
const steps=mapTools.find(t=>t.name==='trace_quest').parameters.properties.steps
export const playbackTool={name:'live_quest',description:'从新游戏在本机 MV 副本实际步行并交互，核对每步事件页、变量、金币与演出后自动关闭。mode=editor 启动真实编辑器。steps 只列需要玩家触发的事件。expect 为整段有序演出断言，音效用 audio，立绘用 dialogue.portrait，退场用 control.absent。战斗指定 outcome 及按行动顺序排列的 skills（技能 ID，0 普攻，省略数组时默认最多 24 次普攻），实际胜负由引擎决定。仅在用户要求试玩时使用。',
 parameters:obj({mode:{type:'string',enum:['editor','runtime']},steps:{...steps,maxItems:12},expect:cuesTool.parameters.properties.expect,skills:{type:'array',items:uint,maxItems:48}},['mode','steps'])}
const ensure=(ok,message)=>{if(!ok)throw Error(message)}
export async function playback(p,a,signal,progress){
 ensure(!p.demo&&p.version==='MV','需要本机 MV 工程。')
 ensure(!status(p)?.copy,'已有试玩，请先检查 live_state。')
 last.delete(p)
 const plan=traceQuest(p,{steps:a.steps})
 if(!plan.complete)return {complete:false,started:false,summary:plan.summary,reason:plan.stop,failed:plan.failed}
 const rows=plan.steps.filter(t=>t.route)
 const result={complete:false,started:false,mode:a.mode,steps:[],total:rows.length}
 let now,owned=false,skillIndex=0
 const check=()=>ensure(!now.error&&!now.stale,now.error||'试玩版本不一致。')
 async function send(action,args={}){
  now=await input(p,{action,...args},signal,progress)
  check()
  ensure(now.status==='finished',[action,now.status,now.note].filter(Boolean).join(' '))
 }
 async function interact(row,requested,prior){
  let choice=0,skill,combat=false
  await send('advance')
  for(let i=0;i<120;i++){
   const w=now.window
   if(now.messagePaused||(!w&&now.scene==='Scene_Battle')){await send('advance');continue}
   if(!w)break
   let selection
   if(w.name==='_choiceWindow'){
    const index=requested.choices?.[choice++]
    ensure(index!==undefined,'遇到未指定的选项。')
    selection={index}
   }else{
    ensure(row.battle&&now.scene==='Scene_Battle','出现未规划的战斗或窗口 '+w.name)
    combat=true
    if(w.name==='_partyCommandWindow')selection={symbol:row.battle.outcome==='escape'?'escape':'fight'}
    else if(w.name==='_actorCommandWindow'){
     skill=a.skills?a.skills[skillIndex++]:skillIndex++<24?0:undefined
     ensure(skill!==undefined,'技能序列用尽，战斗尚未结束。')
     selection={symbol:skill?'skill':'attack'}
    }else if(w.name==='_skillWindow'){
     const option=w.options.find(t=>t.id===skill)
     ensure(option,'当前技能列表没有 #'+skill)
     selection={index:option.index}
    }else if(w.name==='_enemyWindow')selection={index:0}
    else throw Error('需要手动指定 '+w.name)
   }
   await send('select',{window:w.name,...selection})
  }
  ensure(now.scene==='Scene_Map'&&!now.window&&now.canMove,'操作权没有交还玩家。')
  ensure(choice===(requested.choices?.length||0),'选项次数不符。')
  const battle=now.cues.findLast(c=>c.seq>prior&&c.type==='battle_end')
  ensure(!!row.battle===!!battle&&(!combat||battle),'战斗结束记录与预期不符。')
  if(battle)ensure(battle.outcome===row.battle.outcome&&battle.troopId===row.battle.troopId,'实际敌群或胜负与预期不符。')
  return battle
 }
 try{
  signal?.throwIfAborted()
  progress?.('启动 MV · '+a.mode)
  now=await start(p,a.mode,signal)
  owned=true
  Object.assign(result,{started:true,engine:now.engineVersion,editor:now.editor,pid:now.pid})
  await send('new_game')
  await send('advance')
  for(const [i,row] of rows.entries()){
   const step=a.steps[i],prior=now.cues.at(-1)?.seq||0
   result.attempt=i+1
   progress?.('实测 '+(i+1)+'/'+rows.length+' · 地图 '+row.mapId+' E'+row.eventId+' P'+row.page)
   for(const leg of row.route.legs){
    ensure(now.mapId===leg.mapId,'传送后地图不符。')
    let at=0
    while(at<leg.moves.length){
     const moves=leg.moves.slice(at,at+32)
     now=await walk(p,moves,signal,progress)
     check()
     ensure(['finished','blocked','triggered'].includes(now.status)&&now.steps.length,'走动中止 '+now.status)
     at+=now.steps.length
     ensure(now.status!=='triggered'||at===leg.moves.length,'途中触发了其他事件。')
    }
   }
   const loc=row.route.at
   if(['front','here','counter'].includes(row.action)){
    const actual=[now.mapId,now.x,now.y,now.dir],expected=[loc.mapId,loc.x,loc.y,loc.d]
    if(actual.some((v,i)=>v!==expected[i]))result.position={actual,expected,lastStep:now.steps?.at(-1)}
    ensure(!result.position,'互动站位或朝向与预期不符，实测 [地图,x,y,方向] '+actual+'，预期 '+expected+'。')
    await send('ok')
   }
   const battle=await interact(row,step,prior)
   const hit=now.cues.find(c=>c.seq>prior&&c.type==='event'&&c.mapId===row.mapId&&c.eventId===row.eventId)
   ensure(hit&&hit.page===row.page,'未观测到指定事件页。')
   const after=rows[i+1]?plan.steps[plan.steps.indexOf(rows[i+1])-1]:plan.steps.at(-1)
   const variables={...after.after.variables}
   for(const {id,value} of step.expect||[])variables[id]=value
   const actual={mapId:hit.mapId,eventId:hit.eventId,page:hit.page,frame:hit.frame,action:row.action,variables:{},gold:now.gold,battle}
   result.steps.push(actual)
   for(const [id,v] of Object.entries(variables)){
    ensure(Number(id)<=300,'变量超出实机采集范围。')
    actual.variables[id]=now.variables[id]??0
    ensure(actual.variables[id]===v,'V['+id+'] 实测 '+actual.variables[id]+'，预期 '+v)
   }
   if(step.expectedGold!=null)ensure(step.expectedGold===now.gold,'金币实测 '+now.gold+'，预期 '+step.expectedGold)
   actual.verified=true
  }
  if(a.expect){
   const cues=verifyCues(now,a)
   if(!cues.complete)result.timeline=now.cues.slice(-60).map(c=>[c.frame,c.type,c.eventId,c.name||c.id||c.channel]).filter(r=>r[1]!=='face')
   result.presentation={met:cues.met,total:cues.total,checks:cues.checks.map(c=>({...c.expected,passed:c.passed,frame:c.observed?.frame,volume:c.observed?.volume}))}
   ensure(cues.complete,'演出第 '+(cues.met+1)+' 项未通过。')
  }
  result.complete=true
 }catch(e){
  if(signal?.aborted)throw e
  result.reason=e.message
 }finally{
  if(owned&&now?.cues&&!now.stale)last.set(p,{rev:p.rev,state:{cues:now.cues,error:now.error,engineVersion:now.engineVersion}})
  if(owned&&status(p)?.copy){
   try{result.closed=(await input(p,{action:'close'})).status==='closed'}
   catch(e){result.closeError=e.message}
  }
 }
 const met=result.steps.filter(t=>t.verified).length
 return {...result,summary:'实机触发 '+met+'/'+rows.length+(result.presentation?' · 演出 '+result.presentation.met+'/'+result.presentation.total:'')+(result.reason?' · '+result.reason:'')}
}
