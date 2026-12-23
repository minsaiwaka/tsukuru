// Keep the standard tools visible. On overflow or with many extensions, route
// by task vocabulary, pinned plan tools and recent calls. Only enabled tools exist here.
import {check} from './project.mjs'
const common=['game_plan','search_project','review_layers','review_events','review_story','review_game','rm_guide','impact','read_attachment','web_search','web_read','project','inspect_map','references','database','verify','read_skill','audit']
const families=[
 [/新建|从零|空白|独立|创作|制作|设计|关卡|地图|图块|blank|from scratch|new project|tilemap|新規|신규/iu,'tileset_catalog map_grid draft_room draft_world draft_tiles draft_effects draft_foe draft_actor draft_character draft_pixel draft_battle_quest live_quest'],
 [/美术|立绘|演出|过场|音效|音轨|音频|背景音|动画|对白|开场|剧情|对话|portrait|cutscene|sprite|picture|bgm|bgs|立ち絵|연출/iu,'stage_portrait revise_costume revise_picture review_scene review_story inspect_cell sprites asset_catalog music_audit live_cues live_quest live_start live_input live_state draft_scene'],

 [/场景|scene|劇情|シーン|장면/iu,'draft_event draft_document draft_scene'],
 [/任务|关卡|页|事件|柜台|碰撞|通行|遮挡|开关|穿透|图块|图层|接触|触发|门|走|npc|map|quest|collision|layer|event|trigger|door|接触|通行|イベント|충돌|이벤트/iu,'inspect_cell trace_quest event_contact revise_page revise_tile journey pathfind draft_link draft_event simulate_events'],
 [/本机|实机|验证|试玩|实测|实走|实际|编辑器|测试|接管|控制|runtime|editor|playtest|test|テスト|테스트/iu,'live_quest live_start live_input live_state live_walk trace_quest inspect_cell'],
 [/行走图|角色|地图|任务|图片|剧情|游戏|脚本|素材|测试|关卡|map|quest|sprite|test|game|npc/iu,'draft_actor draft_pixel draft_character draft_event revise_event simulate_events select_tools pathfind sprites'],
 [/外星人|战斗|遇敌|魔法|习得|关卡|战败|敌群|技能|戦闘|전투|battle|skill|enemy|troop|encounter/iu,'draft_battle_quest draft_link journey draft_encounter draft_learning actor_stats balance_report sprites'],
 [/行走图|四视图|四方向|歩行|보행|sprite|character/iu,'sprites draft_character draft_event draft_actor'],
 [/支线|任务链|委托|quest|クエスト|퀘스트/iu,'draft_quest journey simulate_events references database sprites'],
 [/双向|往返|门口|传送|transfer|転送|전송/iu,'draft_link journey simulate_events pathfind'],
 [/npc|event|dialog|story|choice|talk|传送|台词|事件|对白|对话|剧情|开关|变量|会話|台詞|イベント|転送|대사|이벤트|전송/iu,'draft_event revise_event revise_dialogue draft_scene draft_document'],
 [/map|route|walk|passab|地图|实走|试玩|路径|通行|地图|マップ|経路|맵|경로/iu,'journey pathfind live_state live_walk revise_event'],
 [/actor|stat|class|hero|balance|角色|人物|属性|职业|等级|数值|成长|能力|職業|成長|캐릭터|능력/iu,'growth_scenario actor_stats balance_report draft_actor draft_curve'],
 [/plugin|engine|script|window|\bui\b|界面|引擎|脚本|插件|报错|窗口|プラグイン|ウィンドウ|플러그인/iu,'engine engine_compare plugins draft_plugin draft_ui draft_hud knowledge'],
 [/asset|picture|sprite|pixel|image|素材|美术|图片|立绘|行走图|像素|画面|画像|絵|그림|이미지/iu,'asset_catalog sprites draft_character draft_pixel inspect_picture generate_picture'],
 [/audio|bgm|music|voice|声音|配音|音效|音乐|音声|음악|음성/iu,'music_audit asset_catalog voice_line'],
 [/vault|note|knowledge|history|知识|笔记|设定|资料|文档|ノート|設定|메모|노트/iu,'vault_search vault_read semantic_notes draft_document knowledge']
]
export const discovery={
 name:'select_tools',description:'按目录载入本轮未展开的工具，下一轮使用。仅可选择列表内的名称。',
 parameters:{type:'object',properties:{names:{type:'array',minItems:1,maxItems:10,items:{type:'string',minLength:1,maxLength:64}}},required:['names'],additionalProperties:false}
}
export function selectTools(s,names,defs){
 check(names.every(k=>defs.has(k)),'仅可选择已启用工具。')
 s.pinned=[...new Set([...names,...(s.pinned||[])])].slice(0,12)
 return {loaded:names}
}
export function routeTools(tools,session,text,state){
 if(!tools.length)return {offered:[],hint:''}
 const sessionNames=new Set(session.map(t=>t.name))
 const regular=tools.filter(t=>!sessionNames.has(t.name))
 if(!state.recovery&&regular.length<=66)return {offered:tools.filter(t=>t.name!==discovery.name),hint:''}
 const wanted=new Set([...sessionNames,...common,...(state.assignment?.requires||[]),...(state.pinned||[])])
 for(const step of state.plan)if(step.state!=='done')for(const tool of step.requires||[])wanted.add(tool)
 for(const g of state.groups.slice(-2))for(const call of g.message.tool_calls)wanted.add(call.function.name)
 for(const [match,group] of families)if(match.test(text))for(const tool of group.split(' '))wanted.add(tool)
 for(const t of regular)if(text.includes(t.name))wanted.add(t.name)
 const more=regular.filter(d=>!wanted.has(d.name))
 const offered=tools.filter(t=>wanted.has(t.name))
 const hint=more.length?'\n以下已启用工具需先由 select_tools 载入名称。'+more.map(t=>t.name).join('、'):''
 return {offered,hint}
}
