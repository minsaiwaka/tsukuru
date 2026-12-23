import {check} from './project.mjs'

const topics=[
 ['project','工程与制作范围','001_001','01_02',/工程结构|项目规划|新建项目|从零|整款|全流程|new project|vertical slice|新規プロジェクト|새 프로젝트/iu,
  '先确定版本、范围和最小可玩流程。把开场、目标、一次挑战、结果和返回标题连成一段能测试的体验。',
  '读 project 与游戏标题、起点、地图、现有角色、插件和草稿。把世界设定、ID 约定、明确禁改区域分开，缺口才询问。',
  '需要多个会话时提议 plan_production。每阶段写清交付物及能验证它的工具。检查版本和备份后只改当前阶段。'],
 ['maps','地图与通路','002_004','01_07_03',/地图|图块|地形|传送|通行|城镇|迷宫|map\b|tileset|transfer|マップ|通行|맵|이동/iu,
  '从玩家目标反推入口、目标、回程和关键交互站位。明确地标、视线方向、主通路及支路尽头的探索回报。查尺寸、循环、图块组、通行位、固定事件与区域。',
  '通行要看出发格和目标格相反方向。星标层继续向下，视觉覆盖和阻挡分开。传送落点避开门和角色。',
  '用 pathfind 或 journey 检查站位往返。新增门用 draft_link。单向或条件门单独核对触发页、方向、淡入、封路和绕行。'],
 ['test','试玩与回归','003_001','01_06',/测试|试玩|复现|回归|验收|playtest|debug|テスト|디버그|검증/iu,
  '记录复现前提、起点、输入、期望状态。静态检查、事件解释器推演与实际游戏运行分开报告。',
  '验证新开局、旧存档、重复访问、相反分支、进入和离开场景。仅在用户要求实走且连接有效时操作试玩副本。',
  '用 live_state 核对地图、事件页、变量、开关与执行轨迹。标明哪些需要编辑器战斗测试、存读档或手动操作。'],
 ['actors','人物、职业与成长','004_003','01_08_02',/人物|职业|成长|角色属性|等级|actor|class\b|level|職業|직업|레벨/iu,
  '先看初始队伍、职业、初始与最高等级、能力曲线、装备和特性。找共享职业的所有角色，明确调整范围。',
  '用 actor_stats 对比关键等级的八项基础能力。用 balance_report 比较同等级同属性。不把基础值当作战斗最终值。',
  '修改后以 actor 或 stat 登记的期望复核。复查初始形象、装备可用性、升级节点以及旧存档是否需要迁移。'],
 ['inventory','物品、装备与状态','004_004','01_08_04',/道具|装备|物品|武器|防具|状态效果|药水|item\b|equip|weapon|state\b|装備|アイテム|장비|아이템/iu,
  '区分消耗品、贵重物品、武器防具和状态。核查目标范围、使用场景、消耗和成功率。',
  '关联商店价格、敌人掉落、角色装备槽、职业许可、状态抗性与解除时机。检查物品效果引用的公共事件。',
  '检查满血、倒下、重复获得和数量不足。缺少对应写入工具时给出具体表、记录编号、字段和验证方法。'],
 ['skills','技能与习得','004_006','01_08_03',/技能习得|学会|习得|技能类型|招式|魔法|法术|skill\b|スキル|스킬/iu,
  '先查 Skills、Classes 与 Actors。区分随等级习得、特性追加、技能类型许可、封印和插件提供的菜单。',
  '用 review_game 的 party 范围查角色、等级、技能类型、MP 与装备要求。按要求使用 draft_learning 登记现有技能的习得等级。',
  '检查目标前一级和目标等级。核对技能类型出现在菜单、战斗场合、武器限制和资源。旧存档需另测，不能据此推断已补学。'],
 ['battle','敌人、敌群与遭遇','005_001','01_08_07',/战斗|遇敌|敌群|敌人|怪物|刷怪|遭遇|battle|boss|troop|encounter|enemy|戦闘|敵|エンカウント|전투|적군/iu,
  '按地图、区域 ID、平均步数查遭遇。全域和匹配区域的条目共同计算权重。用 review_game 的 battle 范围获得各区域概率。',
  '按 Troops → Enemies → Skills 核查出场、行动条件、评分、消耗和奖励。核对战斗事件的条件及执行跨度。瞬间执行注意重复触发。',
  '只为存在的敌群新增遭遇，用 draft_encounter 指定区域和权重。复查新增前后概率、无怪区域及资源消耗。战斗平衡需实测。'],
 ['events','事件页与剧情','006_004','01_09_03',/支线|事件|任务链|开关|变量|剧情|对话|event|quest|dialog|switch|イベント|会話|이벤트|퀘스트/iu,
  '列出前置、触发、状态改变、后果和再次访问。最高编号且全部条件满足的页生效，没有匹配页时事件不出现。',
  '跨事件状态用开关或变量，单个事件进度优先独立开关。通过 impact 查现有读写和脚本盲区，避免抢占已用编号。',
  '检查优先级、触发方式、分支闭合与奖励重复。用 simulate_events 验证提前触发、正常推进、再次交付和回访。'],
 ['automation','公共事件与自动执行','006_007','01_08_11',/公共事件|自动执行|并行|卡死|黑屏|autorun|parallel|common event|自動実行|並列|자동 실행|병렬/iu,
  '区分主动调用、自动执行和并行事件。查启用开关、调用源、返回路径和公共事件嵌套。',
  '自动执行必须有明确的退出状态。退出事件处理、临时消除与持久关闭触发条件的效果不同。并行轮询要看等待和重复副作用。',
  '用 review_game 的 events 范围定位页或公共事件。回到同一地图并重读存档，复核移动、菜单、透明度、画面色调和控制权。'],
 ['assets','美术、声音与界面','004_010','01_11_01',/行走图|像素|立绘|图标|音乐|音效|语音|音频|美术|界面|素材|UI\b|sprite|audio|BGM|asset|画像|素材|캐릭터|음악/iu,
  '先读工程同类素材、使用目录和实际引擎版本。行走图看文件名前缀、帧布局和角色索引，区分头像、侧视战斗和静态图片。',
  '单人行走图为三列四行，方向为下左右上。八人图按四组横向两组纵向分布。检查每帧锚点、透明边缘和步态。',
  '查音频文件引用、实际可用格式、资源许可与部署依赖。用 sprites、asset_catalog、music_audit 核对文件，再检查窗口缩放、文字截断与触控。'],
 ['plugin','插件与版本','011_001','01_05',/插件|脚本|兼容|报错|plugin|script|プラグイン|플러그인/iu,
  '查实际启用状态、文件名、加载顺序、依赖和参数。MV 字符串命令与 MZ 的注册命令处理不同。',
  '用 engine 对照工程方法、原型覆盖及调用顺序。不要执行未知脚本。区分语法通过、实际启用、兼容旧存档和运行验证。',
  '检查插件读取的外部文件。先测最小复现，再按原顺序逐一恢复，核对新旧存档与缺少可选插件时的行为。扩展通常在依赖的核心插件之后加载，参数字符串需按声明还原类型。'],
 ['opening','开场与交还控制','007_001','01_09_03',/开场|序章|序幕|片头|新游戏|opening|intro\b|オープニング|오프닝/iu,
  '从 System 出生图、坐标、队伍、初始透明度和开场事件查起。尽早让玩家知道目标和下一步能做什么。',
  '列出暗场、淡入、人物可见性、移动路线等待、自动执行终止条件和操作权恢复。需要重访时设计完成页。',
  '先用 review_game 查出生和自动执行。再实际新开局，检查第一步、第一次交互、再次返回与跳过演出后的状态。'],
 ['ending','结局与回访','008_001','01_10_12',/结局|片尾|通关|结尾|ending|credits|エンディング|엔딩/iu,
  '列出结局分支与互斥条件，区分单个存档与全局解锁。明确通关标记、存档时点和是否允许自由探索。检查提前到达和重复触发。',
  '确认图片编号、字幕清除、淡出、声音停止和返回标题或后日谈的出口。跳过演出同样需要清理。',
  '分支各自回归。重读临近结局存档并检查通关奖励只发一次。'],
 ['release','发布检查','009_001','01_05',/发布|打包|部署|交付检查|上架|发售|release|deploy|配布|デプロイ|배포/iu,
  '用 review_game 的 release 范围配合 audit、sprites、plugins 和 music_audit 核对静态问题。记录动态引用和未验证项。',
  '核对初始位置、正式队伍、调试道具、开场与结局、插件依赖、素材授权和文件名大小写。排除未使用文件前单独检查动态加载。',
  '在干净的游戏副本测试新档、旧档、全流程、各结局、存读档、输入设备和分辨率。只对实际运行过的目标平台给出结论。'],
 ['composition','场景构图与引导','002_004','01_07_03',/构图|美术|明度|配色|前景|视觉引导|环境叙事|composition|silhouette|art direction|構図|구도/iu,
  '先用实际视口做灰阶草图，标出出生点、目标、出口和返回地标。主路留负空间，交互对象用轮廓、明度或动作形成焦点。',
  '分出地面、墙体、可互动道具、前景。接触阴影贴脚，长直重复纹理做节奏变化。用同一光向、色板和像素密度统一角色与背景。',
  '在原生倍率、缩小预览和低对比情况下检查。玩家从四向经过时分别看脚底、头部与门口标记，确认道具不被消息窗或前景长期遮挡。'],
 ['layers','绘制层与通行','002_004','01_07_03',/图层|碰撞|星标|柜台|遮挡|穿透|碰壁|collision|tile layer|counter|衝突|レイヤー|충돌|레이어/iu,
  '选一对相邻格，先预测双方能否互走。inspect_cell 自上而下核对有效的图块事件、3 到 0 层和首个非星标。4 层阴影与 5 层区域单独查。',
  '对照双向通行位、同层非穿透事件和载具。区分绘制 z、同层脚底排序、前景遮挡与可走边界。自动图块拼接检查边角邻接。',
  '修复时只改变已定位的层或页。用同一站位复测进出、面朝、转角、折返，再切换开关复测。插件改写的碰撞查实机 probe。'],
 ['spritesheet','角色动作与切帧','004_010','01_11_01',/行走图|角色动画|四方向|四视图|逐帧|走路|walk cycle|spritesheet|歩行|걷기/iu,
  '明确视角、帧宽高、足底和头身。先设计静止剪影与辨识色块，按下、左、右、上画中立姿态。非对称配饰随转身换边。',
  '按接触、支撑、换脚拆动作，观察左右手脚反相。单角色 $ 文件为三列四行，普通合集是三乘四帧的八组角色。不要混淆步行动画和设定四视图。',
  '按引擎节拍循环左右脚，检查脚底漂移、残边、空帧和抖动。用实际地面和门框测试遮挡，复核 ! 前缀带来的贴地变化。'],
 ['portrait','立绘与消息构图','006_004','01_10_08',/立绘|头像|表情|脸图|portrait|bust|立ち絵|초상화/iu,
  '区分 101 的脸图索引与图片立绘。asset_catalog 查尺寸，inspect_map 核对说话人、消息窗位置和分支。闭合连续对白后再退场。',
  '先给文字和选项留位置，再算人物眼睛、手势与画框的关系。stage_portrait 使用空闲槽和首条 101 行，保持原台词。核对 231、232、等待和 235。',
  'review_scene 查占槽和清理。实机按 show、motion_end、dialogue.portrait、erase、control.absent 检查。采样只能证明部分可见，另看面部、表情与文本归属。'],
 ['staging','过场与操作权','007_001','01_10_10',/过场|镜头|黑屏|转场|演出|淡入|淡出|cutscene|fade|演出|연출/iu,
  '每个镜头只传达一个主要变化。列出进入条件、角色位置及朝向、动作、玩家能看到的反馈和下一次可输入点。先排关键姿势再定间隔。',
  '按依赖决定并行或等待。移动车道要能通过，检查两条路线相互堵住的情况。传送、淡入淡出与屏幕色调分别恢复。跳过也要执行结束状态。',
  '用实机帧号核对消息出现前的动作、黑场持续与恢复。检查透明度、方向锁、穿透、跟随队伍、叠图和输入是否恢复，重进场景复查。'],
 ['triggers','触发与状态分支','006_004','01_09_03',/触发|事件页|交互|机关|谜题|接触|触碰|trigger|interaction|puzzle|接触|트리거/iu,
  '写出未接、进行、完成、已结算各状态的最高有效页。切换条件逐个反例测试，包含独立开关、物品消耗、队员变化和变量临界值。',
  '固定起点、朝向和按键。区分脚下确认、面前确认、隔柜台、踩入、碰壁以及事件主动碰玩家。事件页优先级、穿透与移动路线分别取证。',
  'trace_quest 给出可达站位。实机验证抢先抵达、错误方向、取消、重试和二次结算。任务提示和奖励要与玩家此时已知的信息相符。'],
 ['sound','环境声与反馈','007_001','01_10_11',/环境声|背景音|音轨|音效|消音|bgs|soundscape|audio cue|環境音|환경음/iu,
  '按场景列出现有音频的用途与开始、恢复、停止条件。区分环境循环、背景音乐、短促音效与乐句。关键提示同时提供文字或画面变化。',
  '用 music_audit、review_scene 逐项核对资源、音量和事件。地图切换、战斗、重复进场和静音分别检查。不要只凭文件存在断定播放成功。',
  '实机 audio 只验支持的通道、播放缓冲和音量。区分设备实际发声、混音听感与运行记录。逐段检查突然截断、叠加与该停未停。'],
 ['onboarding','教学与可读性','003_001','01_10_01',/教学|新手|可读性|引导|易用性|无障碍|onboarding|accessibility|チュートリアル|튜토리얼/iu,
  '设计一次安全练习，让玩家从场景和人物得知目标，先尝试再反馈。每次只引入一条新规则，下一处给玩家独立运用的机会。',
  '用图形、位置和文字共同表达关键状态，避免仅靠颜色或声音。长文本在四种语言下分别检查字号、换行、头像占宽与选项溢出。',
  '从新档检查首次移动、错误操作、撤销、重试、返回和读档。记录卡住时最后看见的反馈。从玩家能看到的信息判断下一步是否合理。']
]
export const guideTool={name:'rm_guide',description:'查询指定制作环节的操作顺序、验收重点及当前版本官方资料，省略 topic 列目录。',
 parameters:{type:'object',properties:{topic:{type:'string',enum:topics.map(t=>t[0])}},additionalProperties:false}}
// The help trees differ across engines. Keep the manual and worked examples distinct.
const base='https://rpgmakerofficial.com/product/'
const lessons={
 events:['逐页列出所有成立条件，再从最大页号向前找第一张成立页。用 review_events 查永远被后页覆盖的分支。以一次性宝箱为例，开箱后切独立开关 A，离图再回并二次交互，比较道具差额。'],
 triggers:['柜台交互要区分人物前方格和再前一格。用 inspect_cell 核对柜台标志、优先级和朝向，用 trace_quest 复现按键。'],
 layers:['先用 review_layers 查图层占用与初始可达格。星标控制前景显示，下方图块仍可能挡路。逐格比较入口、出口与人物同层的阻挡事件。'],
 staging:['由同一控制事件安排角色进场、移动等待、对白和退场。不要让多个并行事件争用相同的角色或图片编号。检查中途跳过、读档和再次入场。'],
 automation:['自动执行期间玩家可能无法行动。列出正常、取消、失败各出口，检查是否都能关掉启用条件。并行处理重复执行时另查等待和重复发奖。'],
 actors:['用 growth_scenario 比较关键等级与前后一级，记录共用职业的角色和曲线回落点。先在副本调整，再用相同装备和敌群对照。'],
 skills:['伤害公式可能读取变量。检查变量初始值、第一次使用、重复使用、切换角色与读档。不执行未知公式。'],
 battle:['分别使用新手、预期和高等级队伍。用 growth_scenario 估算基础攻防和攒钱次数。在敌群的战斗测试中固定装备与技能，记录实战回合、消耗、奖励和失败分支。'],
 release:['分别列出编辑器能识别的引用和插件运行时拼接的文件名。对比完整包与排除未使用文件的副本，在干净目录回归开场、转场、战斗和结局。'],
 project:['可先用 game_plan 得到适用于本工程的阶段清单，再按实际范围取舍，用 plan_production 提议可验收的计划。'],
}
const blog='https://www.rpgmakerweb.com/blog/'
const extra={
 opening:['Basic Anatomy of a Cutscene',blog+'basic-anatomy-of-a-cutscene'],
 staging:['Cutscene Basics',blog+'cutscene-basics'],
 skills:['Variable Affected Skills',blog+'variable-affected-skills'],
 automation:['Watch the Clock',blog+'watch-the-clock-time-based-events']
}
const classic={
 XP:base+'products/rpgxp/tokucho/index.html',
 VXAce:base+'products/rpgvxace/lecture/006_002/index.html'
}
function legacyGuide(version,key,title,steps){
 const xp=version==='XP'
 const source=xp?['RPG Maker XP · Map layers','https://store.rpgmakerofficial.com/ja/products/rpg-maker-xp']:
  ['VX Ace · 変数について',base+'products/rpgvxace/lecture/006_005a/']
 const specific={
  layers:[xp?'XP 使用三个地图图层。逐层检查优先级和方向限制，不能把图块优先级当作 MV 星标。':'VX Ace 有三个图块层，另有阴影与区域。核对区域遇敌、地形和双向通行。','用 review_layers 查初始可达区，再到问题格用 inspect_cell 比较四个方向。'],
  spritesheet:[xp?'XP 每张角色图四列四行。检查行走序列、朝向和脚底对齐。':'VX Ace 检查单人图与八人图的列数、方向、文件名前缀和脚底位置。','用 sprites 检查图像尺寸，再在编辑器逐帧预览。'],
  test:['在当前工程另存副本。对照初始位置与事件页，按 F12 进入试玩。','需要实测时用 rgss_playtest 检查开局或出生地图的指定 NPC，逐字对照回执。'],
  events:['先按开关、变量及独立开关确认哪一页生效，再核对图像、触发与穿透。','用 review_events 找到条件遮蔽和缺失的传送目标。离开地图再返回，验证奖励不会重复。'],
  automation:['检查自动执行页每条分支的结束条件。并行页检查等待、开关重置和重复发奖。'],
  assets:['用 sprites 核对行走图。分别清点工程文件与 RTP 依赖，在独立环境复测。'],
  maps:['确认起点、目标与回程。用 inspect_cell 检查双向通行和碰撞，用 journey 验证静态往返。'],
  plugin:['先记录 RGSS 脚本顺序、版本和存档依赖。在独立副本逐项复现。'],
  release:['执行 audit、sprites 和 verify。检查 RTP 依赖与素材授权，在干净环境从新档和旧档分别试玩。'],
  actors:['记录角色和职业的对应关系。在编辑器对比初期、中期、终期的能力与技能习得。'],
  battle:['在编辑器核对敌群、行动条件、遇敌范围和权重。比较正常战斗、逃跑、失败、重试后的状态与奖励。'],
  skills:['在编辑器核对技能习得、消耗、使用场合和效果，在不同等级、装备与状态下分别测试。']
 }
 const usable=steps.filter(x=>!/[a-z]+_[a-z]+|MV|MZ|插件|引擎方法|图块事件/.test(x))
 const instructions=specific[key]||usable
 const sources=[[xp?'RPG Maker XP':'VX Ace · イベントとは？',classic[version]],source]
 if(!xp)sources.push(['Learn to RPG Maker II','https://steamcommunity.com/sharedfiles/filedetails/?id=311501514'])
 return {key,summary:title,steps:instructions.length?instructions:['在编辑器中检查相关设置，并在独立副本中验证。'],version,manual:classic[version],sources}
}
export function guide(p,topic){
 if(!topic)return {topics:topics.map(([key,title])=>({key,title})),summary:topics.length+' 个制作环节'}
 const row=topics.find(t=>t[0]===topic)
 check(row,'找不到该制作环节。')
 const [key,title,,ref,,...steps]=row
 const version=p.version
 if(classic[version])return legacyGuide(version,key,title,steps)
 const mz=version==='MZ'
 const doc=id=>base+(mz?'MZ_help-en/':'MV_Help/page/')+id+'.html'
 const chapter=key==='release'?(mz?'01_11_03':'01_11_04'):key==='layers'?'01_08_10':ref
 const manual=doc(chapter)
 const sources=[['RPG Maker '+version+' · '+title,manual]]
 if(['layers','maps','composition'].includes(key))sources.push(['Editing Map Designs',doc('01_07_01')])
 if(['events','triggers'].includes(key))sources.push(['Map Event System',doc('01_09_01')])
 if(extra[key])sources.push(extra[key])
 if(key==='layers'&&mz)steps.unshift('编辑器第 1–4 层对应工程数据的 L0–L3。局部修订先选定目标层，避免自动模式改变其他层。')
 if(key==='test'&&mz)steps[2]='在 MZ 编辑器中手动试玩。用 F9 调出调试窗口核对开关和变量，保存复现路线与状态。'
 return {key,summary:title,steps,examples:lessons[key]||[],version,manual,sources}
}
export function workshopHint(text,version='MV'){
 const selected=[...topics.slice(14),...topics.slice(0,14)].filter(t=>t[4].test(text)).slice(0,3)
 if(!selected.length)return ''
 return '\n本轮制作要点。按与任务的关联程度使用，完整流程与资料链接见 rm_guide。\n'+selected.map(([key])=>{
  const item=guide({version},key)
  return key+' '+item.summary+' · '+item.steps.concat(item.examples||[]).join(' ')
 }).join('\n')
}
