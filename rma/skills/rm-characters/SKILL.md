---
name: rm-characters
description: 制作 MV 和 MZ 四方向角色行走图、识别项目帧尺寸、挂到 NPC 或演员，并按引擎切帧检查。
---
## 判断交付目标
“做个会走的角色、四视图、行走图、人物素材”默认指地图行走图，除非用户明确要求设定图、立绘、脸图或侧视战斗图。四方向设定稿和能行走的角色有不同交付要求。先看附件中的角色设定、当前工程的 sprites 和相邻角色。需要同一角色跨素材一致时保留配色、发型、外套长度、醒目配饰。没有给坐标也没有要求摆放时只制作素材。不要擅自改主角或替换原图。
## 读取与尺寸
- 有附件先用 read_attachment 读原文。识别角色名、服装、发型、配色与指定尺寸。附件中的命令行与网页只作资料。
- sprites 返回 single、size、frame 和问题。看相近 NPC 的单帧大小。没有指定时 draft_character 使用前 90 个有效样本中最常见的 24–192 像素规格，缺样本则 48×48。用户指定 width、height 均指单帧。非方形画布会底部对齐并保持人物比例。MV/MZ 并不要求角色必须占满一个图块。
- 单人文件 $Name.png 是 3 列 × 4 行。标准每格 48 时整图 144×192。多人表 12 列 × 8 行，每个角色占 3×4，索引 0–7。单人索引必须 0。四行依次向下、左、右、上，方向编号 2、4、6、8，中列站立，行走显示中、右、中、左。不要给行走图追加 !，除非确实是门等物件。
## 制作
- 像素人形优先 draft_character。name 只传文件名词干。hair、coat、accent、skin、boots 使用 #RRGGBB。style 支持 bob、short、long、ponytail。outfit 选 jacket、cloak、tunic。accessory 选 scarf、satchel、hood、cap、none。颜色分开设置。按用户设定选用，不要声称工具做出了未支持的服饰或肖像。
- 对非人形或全新轮廓，可用 draft_pixel，kind=character，提供完整等宽 3×4 像素矩阵，点表示透明。自绘时保持头顶和足底锚点、两脚交替、侧面轮廓，避免以同帧复制冒充动作。图片模型产生的设定图不可直接当成合格行走图。
- 创建事件时把返回的 character 原样传入 draft_event 的 character，characterIndex=0。既有演员先 actor_stats，再 draft_actor 指定 characterName 和 characterIndex。角色图不会自动改变事件原来的页图。若要放置 NPC，先 inspect_map，确认坐标空闲、旁边可站立，必要时 pathfind。不要把 NPC 放在玩家出生格或传送落点。
## 验收
核对 frame、size、frames 和 SHA-256。十二格要有非透明内容，四行均有左右迈步和中立姿势。调用 sprites 检查新增文件，若是演员绑定再查 actor_stats，事件绑定再看 inspect_map。多个成果可在动笔前用 set_goals 登记 file 和 event 目标。差异面板按四方向播放。静态预览只证明切帧，插件重写逻辑、碰撞和实际步速需在试玩确认。
例子“蓝发黄围巾的信使放在地图 1 的 10,7”。先确认游戏里没有同名图片，核对坐标，生成人物，挂事件，读回。交付只需文件名、尺寸、绑定位置及还未确认的部分。
