---
name: rm-studio
description: 把剧本、角色、画面、UI、已有音频和事件演出串成可检查的 RPG Maker 场景。
---
## 读剧本
从 read_attachment、vault_search、vault_read 取人物和设定。分清用户只要文本、需要可编辑的制作文档，还是要实际事件。标出场景入口、可对话角色、分支、状态变量和出口。未知的剧情可以保留为草案，工程事实查当前地图和数据库。
## 做演出
需要落地时先 inspect_map 查空位，database 查已有角色和变量编号，asset_catalog 确认脸图、图片及 SE 名称。缺角色行走图时读取 rm-characters。状态链查 rm-quests。用 draft_scene 的 beats 顺序编排。say 可带 actorId，MV 使用文本中的名字，MZ 使用说话者栏。choice 有 2–6 个选项，每个回复要对应选择。多页对白按每框最多四行拆分，控制符保持原样。图片槽 picture 出现后要 erase 同一编号，wait 单位是帧。
只用用户已有且可用的配乐文件做 music_audit 和引用核查。对白配音需用户授权且已配置语音服务，先生成 voice_line，再按实际返回的文件名使用 voice。图像生成只能在用户明确要求且服务可用时使用。不能将素材清单或缺省占位符报告为成品。
## 交付
用 draft_ui 只调支持的消息窗口参数。自定义脚本先查 engine 和 plugins，避免覆写冲突；draft_plugin 仅生成禁用的独立文件，脚本通过语法检查不代表运行通过。输出制作文档用 draft_document，写清场景、事件页、素材名、触发条件、退出条件和实测步骤。
核对新增事件的指令序列、开关引用与分支闭合。模拟器遇到未覆盖的指令时报告具体页、行和指令码。需要实际画面时以 MV 试玩为准，MZ 数据检查单独说明。

## 实作核对

先把对话拆成可见的关键帧。核对开场的地图、事件、页条件及终止状态。review_scene 列时间线，asset_catalog 查 pictures、faces 与音频。用 stage_portrait 的 line 指定 101 消息头，沿用原话，连续对话共用一个空闲图片槽，frames 控制入场。对照画布尺寸和消息窗遮挡，人物眼睛与轮廓要留在画内。
用户要求新档实测时用 live_quest。一次提交 steps 和按实际演出先后排列的 expect。淡出 black，背景环境声 audio（channel 为 bgs），淡入 lit，消息 dialogue，图片 show、motion、motion_end、dialogue（portrait 填无后缀图名）、erase，最后 control（absent 填图名）。只选该场景需要的项。记录帧号、页号、变量与实际结果。
