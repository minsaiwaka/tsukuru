<p align="center">
  <a href="README.md">English</a> &nbsp;·&nbsp; <strong>简体中文</strong> &nbsp;·&nbsp; <a href="README.ja.md">日本語</a> &nbsp;·&nbsp; <a href="README.ko.md">한국어</a>
</p>

<p align="center">
  <img src="rma/web/Tsukuru.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Tsukuru</h1>
<p align="center"><strong>面向 RPG Maker 的游戏制作 Agent</strong></p>

[下载 Windows x64](https://github.com/minsaiwaka/tsukuru/releases/download/v0.9.0/Tsukuru-0.9.0-windows-x64.exe) · [0.9.0 预览版](https://github.com/minsaiwaka/tsukuru/releases/tag/v0.9.0) · [更新日志](CHANGELOG.zh-CN.md) · [桌面构建](docs/windows.md) · [旧版 0.7.0](https://github.com/minsaiwaka/tsukuru/releases/tag/v0.7.0)

Tsukuru 可以和你一起写企划、编排剧情、搭建地图、设计角色成长、检查事件，再从新游戏开始试玩。它直接读取工程中的地图、事件页、图块组和数据库。改动先存为草稿，可以逐项查看差异、撤销或写回。

![Tsukuru 工作区与地图检视器](docs/workspace.png)

## 快速开始

1. 下载 Windows x64 程序，双击运行。桌面版内置 Python 和 Node.js，界面使用 Microsoft Edge WebView2。
2. 创建本地账户，保存恢复码。在左下角选择「简体中文」。
3. 打开「工程检查」，在「查找」中输入「晚报」。点击结果右侧的坐标，查看从出生点走到报刊亭的路线。
4. 按 **Ctrl+,** 打开「模型设置」。选择服务商，填写模型 ID 和密钥。要让 Agent 操作工程，选择支持工具调用的模型。
5. 按 **Ctrl+O** 选择自己的工程。写回前先在 RPG Maker 里保存正在编辑的内容。

演示工程、工程检查、制作流程模板和引擎资料库可以离线使用。对话、联网检索和素材服务分别配置。

## 支持范围

| RPG Maker | 工程入口 | 编辑和检查 | 试玩 |
| --- | --- | --- | --- |
| XP | `.rxproj` | 新建工程、图块、事件、对白 | 编辑器 F12，核对起点和 NPC 对话 |
| VX Ace | `.rvproj2` | 新建工程、图块、事件、对白 | 编辑器 F12，核对起点和 NPC 对话 |
| MV | `.rpgproject` | 新建工程、地图、事件、数据库、素材、插件 | 在副本中行走、操作菜单、记录任务结果 |
| MZ | `.rmmzproject` | 工程读写、地图、事件、数据库和静态检查 | 在 MZ 编辑器中手动试玩 |

**后续适配**　RPG Maker VX、RPG Maker 2003、RPG Maker 2000。

**不适用**　ACTION GAME MAKER、RPG MAKER U2U、Pixel Game Maker MV／アクションゲームツクールMV。

## 从立项到发布

打开「制作计划」，选择「载入完整制作流程」。MV 和 MZ 提供 12 个阶段，XP 和 VX Ace 提供 8 个阶段。可以删改阶段、调整顺序。打开自己的 MV、XP 或 VX Ace 工程后，还可以加入实机试玩。每行竖线右侧填写验收工具，多个工具用逗号分隔。

~~~text
写出试玩版的核心玩法、成功条件和失败后的返回点 | draft_document
核对车站入口、柜台和离站路线 | review_layers, inspect_cell
给售票员添加首次购票和再次询问的对白 | draft_event, review_events
从出生点买票，再次交谈，核对扣款次数 | trace_quest
~~~

| 制作环节 | 可以交给 Tsukuru 的任务 |
| --- | --- |
| 企划与原型 | 把「末班车前找回车票」做成十分钟的试玩流程，列出目标、阻碍和失败分支。 |
| 世界观与剧情 | 整理人物关系和分支条件。统一站名，保留原有换行、说话人和颜色控制符。 |
| 地图与关卡 | 设计入口、地标和回程。检查门口、柜台、前景遮挡、区域和传送落点。 |
| 事件与任务 | 列出领取、进行、交付和结算后的生效页。检查提前到达、取消、重试和重复领奖。 |
| 角色与战斗 | 对比关键等级的能力、装备与技能习得，估算击倒敌人和购买下一把武器的成本。 |
| 美术与演出 | 核对行走图规格、立绘位置、对话窗和音频引用，检查退场后是否交还操作权。 |
| 试玩与发布 | 回归新档、旧档、关键分支和结局。检查缺失资源、插件顺序与发布依赖。 |

阶段验收使用工具记录。暂停后可以继续，也可以在执行中补充指令。原工程被其他窗口修改后，受影响的阶段会标记为「需复核」。

## 工程检查

- **体检**　汇总传送、事件结构、行走图和插件问题。报告可导出为 JSON，也可加入对话。
- **查找与引用**　搜索地图、事件名、台词、选项、注释、公共事件和数据库名称。按开关、变量、角色或地图 ID 追踪引用。
- **事件**　检查高编号页覆盖、自动执行循环、并行处理、阻挡事件重叠和失效传送。
- **图层**　按层统计图块，核对通行标记、阴影、区域和出生点可达范围。用「工程 → 查格」检查某一格的进出方向和触发条件。
- **路线**　从新游戏起点推演到指定事件的路径，显示步数、最终站位和朝向。
- **数值（MV、MZ）**　按职业和等级对比八项基础能力。填写敌人 ID 与目标价格，估算双方所需命中次数和购买所需战斗数。基准伤害取攻击力的四倍减防御力的两倍，下限为零。装备、特性、技能公式、波动和暴击在战斗测试中核对。

演示工程里，玩家从 (9, 12) 向上走五格，再向左走一格，在 (8, 7) 朝左确认即可与报刊亭对话。

![报刊亭交互路线与朝向](docs/route.png)

## 长期记忆与草稿

| 位置 | 用途 |
| --- | --- |
| 工程约定 | 固定角色称谓、开关编号、命名规则和保留区域。 |
| 制作计划 → 长期设定 | 保存跨阶段沿用的目标、约束和剧情设定。 |
| 项目知识库 | 整理 Markdown 文档、标签和双向链接，可选用向量服务检索。 |
| 任务归档 | 追溯会话、工具结果、改动文件、交付状态和模型用量。 |

跨会话检索按工程隔离。涉及改动的任务在写入后进入长期记忆。撤销、放弃的草稿不会作为已完成工作带入新任务。对象发生变化时，Agent 会收到重读提示。

标准权限下，点击草稿查看差异，再选择撤销、导出或写入。完全权限允许 Agent 自动交付当前工程的改动。发现新增的地图风险时，改动保留为草稿。写回前的备份保存在交付记录的 `before` 目录。

## 试玩与资料

MV 用户先保存工程，Steam 版先启动 Steam。自动定位失败时，将 `RMA_MV_HOME` 设为包含 `RPGMV.exe` 的目录。XP 和 VX Ace 见[编辑器与 F12 试玩](docs/rgss.md)。

`trace_quest` 根据指定状态推演路线。`live_quest` 读取 MV 试玩副本的实际事件、变量、奖励和停止位置。自定义战斗菜单可能需要手动输入。

「引擎资料库」提供 22 个制作主题。选择主题可查看步骤、对应版本的手册和实例教程。[制作参考与检查方法](docs/design.md)

## 模型与数据

对话支持 Chat Completions、OpenAI Responses、Anthropic Messages 和 Google Gemini。本地兼容服务默认地址为 `http://127.0.0.1:11434/v1/chat/completions`。视觉、图像生成、转写、语音和向量服务使用独立配置。图片与音频转换需要 FFmpeg，可设置 `TSUKURU_FFMPEG` 指向程序。

本地账户加密工作区、模型配置和交付记录。外部工程、导出文件和试玩副本保存在工作区外。调用模型时，选定的接口会收到请求和相关工程上下文。[账户与恢复码](rma/本地账户.md) · [模型接口](rma/lib/providers.mjs)

## 从源码启动

Windows x64，Python 3.11 或更高版本。依赖文件包含引擎使用的 Node.js 24 运行时。

~~~powershell
git clone https://github.com/minsaiwaka/tsukuru.git
cd tsukuru
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe .\rma\server.py --demo
~~~

把 `--demo` 换成工程目录或入口文件即可打开自己的工程。按 **Ctrl+C** 停止服务。

### 命令行与 MCP

下列命令依次执行体检、查找、事件检查、图层检查、路线推演、引用追踪、成长比较、制作计划和 MCP 服务。MCP 客户端使用标准输入输出，工作目录指向仓库根目录。

~~~powershell
$python = ".\.venv\Scripts\python.exe"
$game = "D:\Games\MyProject\Game.rpgproject"
& $python rma/server.py $game --audit
& $python rma/server.py $game --search "车站"
& $python rma/server.py $game --events 1
& $python rma/server.py $game --layers 1
& $python rma/server.py $game --route 1 2
& $python rma/server.py $game --refs switch 12
& $python rma/server.py $game --growth 1
& $python rma/server.py $game --plan
& $python rma/server.py $game --mcp
~~~

### 常见问题

| 情况 | 操作 |
| --- | --- |
| 模型可以聊天，无法调用工具 | 关闭纯对话模式，确认接口与模型支持工具调用。 |
| 编辑器刚保存过工程 | 等待同步。出现冲突时在新会话载入工程，核对旧草稿。 |
| 忘记密码 | 退出 Tsukuru，运行 `%LOCALAPPDATA%\Tsukuru\config\reset.cmd`，输入账户 ID 和恢复码。 |
| 想添加工具 | 参考[对白检索插件](rma/extensions/dialogue)和[事件技能](rma/skills/rm-events/SKILL.md)。仅启用可信插件。 |

**快捷键**　Ctrl+K 搜索 · Ctrl+N 新任务 · Ctrl+O 打开工程 · Ctrl+J 工程面板 · Ctrl+B 侧栏 · Ctrl+, 模型设置

[构建与测试](docs/windows.md) · [第三方声明](rma/THIRD_PARTY_NOTICES.md)
