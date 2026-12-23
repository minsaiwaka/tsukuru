export function classify(trace,text){
 const tools=new Set(trace.map(t=>t.tool))
 const used=(...keys)=>keys.some(s=>tools.has(s))
 const labels=[]
 if(used('web_search','web_read'))labels.push('联网查证')
 if(used('inspect_picture'))labels.push('画面分析')
 if(used('generate_picture'))labels.push('图片生成')
 if(used('transcribe_dialogue'))labels.push('对白转写')
 if(used('voice_line'))labels.push('角色配音')
 if(used('semantic_notes'))labels.push('语义检索')
 if(used('live_cues','live_walk','live_state','live_input','live_quest','live_start'))labels.push('实时试玩')
 if(used('draft_quest','draft_battle_quest'))labels.push('支线任务')
 if(used('simulate_events'))labels.push('事件推演')
 if(used('review_events','draft_event','revise_event','draft_link'))labels.push('事件制作')
 if(used('draft_hud','draft_plugin'))labels.push('插件开发')
 if(used('draft_scene'))labels.push('剧情制作')
 if(used('draft_pixel','draft_character'))labels.push('像素美术')
 if(used('draft_document'))labels.push('制作文档')
 if(used('draft_ui'))labels.push('界面设计')
 if(used('draft_battle_quest','draft_encounter','draft_learning'))labels.push('战斗设计')
 if(used('draft_actor'))labels.push('人物设定')
 if(used('growth_scenario','actor_stats','draft_curve','balance_report'))labels.push('数值设计')
 if(used('asset_catalog'))labels.push('素材清单')
 if(used('music_audit'))labels.push('音频引用')
 if(used('vault_search','vault_read'))labels.push('知识库')
 if(used('review_layers','pathfind','journey','inspect_cell','revise_tile','trace_quest','event_contact','revise_page'))labels.push('地图通行')
 if(used('audit'))labels.push('工程检查')
 else{
  if(used('sprites'))labels.push('素材检查')
  if(used('plugins'))labels.push('插件检查')
 }
 if(used('recall_project'))labels.push('工程记忆')
 if(used('search_project','dialogue_search'))labels.push('台词检索')
 if(used('switch_refs','database','references'))labels.push('数据与开关')
 if(used('engine','knowledge','engine_compare'))labels.push('引擎资料')
 if(!labels.length&&used('inspect_map'))labels.push('地图与事件')
 if(!labels.length){
  if(used('verify'))labels.push('草稿核对')
  else if([...tools].some(s=>!['project','read_skill','update_plan','recall_project','read_result'].includes(s)))labels.push('扩展工具')
  else if(/进度|草稿|上次/.test(text))labels.push('任务进度')
  else labels.push('对话与咨询')
 }
 return labels
}
export function indexTasks(sid,record){
 const list=[]
 for(const m of record.messages){
  if(m.role!=='assistant'||!m.taskId||m.owner!==sid)continue
  const {taskId,started,ms,provider,state,title,labels,usage,delivery,changes,readings,trace}=m
  list.push({sid,id:taskId,root:record.root,project:record.title,started,ms,provider,state,title,labels,usage,delivery,changes,tools:trace.length,errors:trace.filter(t=>t.error).length,models:[...new Set(readings.map(r=>r.model))]})
 }
 return list
}
