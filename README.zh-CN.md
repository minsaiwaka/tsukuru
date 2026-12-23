[English](README.md)　·　**简体中文**　·　[日本語](README.ja.md)　·　[한국어](README.ko.md)

# Tsukuru

RPG Maker 的游戏制作助手。打开工程后，可以沿玩家动线检查地图，推演事件分支，模拟战斗，管理设定，按制作计划修改和验收工程。

**[下载 Windows x64 预览版](https://github.com/minsaiwaka/tsukuru/releases/download/v0.10.0/Tsukuru-0.10.0-windows-x64.exe)**　·　[校验文件](https://github.com/minsaiwaka/tsukuru/releases/download/v0.10.0/Tsukuru-0.10.0-windows-x64.exe.sha256)　·　[0.10.0 更新日志](CHANGELOG.zh-CN.md)　·　[使用示例](docs/design.md)

![雾镇手记的工程检查](docs/workspace.png)

## 第一次使用

1. 启动 Tsukuru，创建本地账户。密码至少 15 个字符，单独保存恢复码。
2. 打开示例《雾镇手记》。选取钟楼街，运行「事件页检查」。旧路标第 1 页第 1 行的目标是不存在的地图 9。
3. 选取报刊亭，运行「交互路线」。实线为首条路线，虚线为局部受阻后找到的替代路线。点选格子可查看图块、阴影、区域和通行方向。
4. 打开「战斗与经济」，选取 5 级学徒和雾林守卫，运行 500 场战斗。尝试改变等级、命中率或商店售价，对比战斗回合和购买成本。
5. 点「打开工程」选择项目文件。制作助手的模型、接口、密钥和回复语言在「模型设置」中配置。检查、模拟、笔记和制作手册均可离线使用。

## 工程版本

| 引擎 | 项目文件 | 主要功能 |
| --- | --- | --- |
| RPG Maker MV | `.rpgproject` | 数据库、地图、事件、素材、插件检查、战斗模拟、模板建项、独立副本试玩 |
| RPG Maker MZ | `.rmmzproject` | 数据库、地图、事件、素材、插件检查、战斗模拟 |
| RPG Maker VX Ace | `.rvproj2` | 读取 RGSS3 数据，检查地图、区域、事件，修改图块与事件 |
| RPG Maker XP | `.rxproj` | 读取 RGSS 数据，检查三层地图、通行与事件，修改图块与事件 |

XP、VX Ace 的新建和 F12 试玩需要对应的 Windows 编辑器。[RGSS 数据与试玩](docs/rgss.md)

计划适配 RPG Maker VX、RPG Maker 2003、RPG Maker 2000。支持范围不含 ACTION GAME MAKER、RPG MAKER U2U、Pixel Game Maker MV / アクションゲームツクールMV。

## 从企划到交付

「制作计划」的流程模板包含企划、世界观、开场原型、地图、事件、剧情、角色、战斗、素材、交互、回归和发布检查。可调整顺序，删去无关阶段。每行依次写阶段目标、必查工具和可选的 JSON 条件，用 `|` 分隔。

```text
地图 2 传送目标有效 | review_events | [{"kind":"valid_transfers","mapId":2}]
地图 2 在入口设置售票员 | draft_event review_events | [{"kind":"event","mapId":2,"x":4,"y":4,"name":"售票员"}]
地图 2 复核动线与奖励 | map_layout route_trials explore_event
```

保存计划，点「执行下一阶段」。助手先登记修改目标，生成草稿，再读取修改后的内容。缺少本版本的检查、查错地图、结果异常或目标值不符都会阻止验收。任务记录列出调用参数、检查结果和涉及文件的版本。草稿写入后重开工程，后续的外部修改可能使已完成阶段转为「需复验」。

在「草稿与备份」查看差异、撤销上一批修改或写入工程。写入前保存原文件，写入后重读工程。点「读取备份」并选择记录，可将 `before`、`after` 导出到本机。修改过的工程需要在编辑器中重新打开。

## 项目记忆

- **设定版本**保留取值、来源和替换关系。同名异值进入待审。采纳后旧值保留在历史中。助手提出的设定需要手动采纳。
- **工程约定**保存全局规则，如变量编号、文本格式、禁用的插件接口。同义词可填 `翡翠港=故乡=旧港`。
- **笔记与检索**按项目检索已交付任务、设定、笔记和经验。可选用兼容 embeddings 的服务，将相似度排序与关键词排序合并。启用后，检索会向该服务发送查询和笔记片段。
- **经验与反馈**记录试玩成败和人工意见。下次处理相关任务时检索这些记录。可删除不再适用的经验。

## 事件、地图与试玩

![报刊亭的三条交互路线](docs/route.png)

「事件分支与奖励」从生效页开始，跟踪选择、条件、开关、独立开关、变量、物品、金币、公共事件和战斗结果分支。默认回访 3 次，最多 8 次、128 条轨迹。循环、重复奖励和未支持的脚本会出现在待核查项中。原始数据保留分支选择和每次访问的状态。

「区域与构图」统计独立步行区、跨区标记、死胡同、上层覆盖率和九宫格分布。「节奏与引导」列出从出生点到交互目标的步数、长对白、重复选项和长等待。图层分布用于检查空间结构，画面观感和叙事效果仍要结合试玩判断。

MV 试玩使用本机安装的游戏运行时。只启动信任的工程，副本会执行游戏脚本与插件。多路线试玩每条路线从新游戏开始，失败时桌面端另起副本重试一次。下例用两条独立路线验证事件页和最终金币，编号与金额需换成工程里的实际值。

```json
[
  {"steps":[{"mapId":1,"eventId":1,"page":1,"expectedGold":15}]},
  {"steps":[{"mapId":1,"eventId":2,"page":1,"expectedGold":30}]}
]
```

每条路线可串联 1–16 个事件。选项用 `choices` 数组，从 0 编号。`switchesOn` 列出应开启的开关，`expectedVariables` 按变量编号给出预期值。可在「原始数据」核对进程、位置、事件页和收益。

## 战斗与经济

![战斗试验与商店测算](docs/battle.png)

模拟器读取 MV/MZ 职业曲线、装备参数、技能伤害公式和敌人的无条件行动，按行动顺序、命中、暴击、伤害浮动、MP 消耗和重复次数逐回合结算。当前为一对一模型，双方共用命中与暴击参数，单场上限 60 回合。状态、属性相性和插件战斗规则需在编辑器中复测。

每批 10–3000 场。结果含胜负和超时场次、胜率与 Wilson 95% 区间、回合中位数、90 分位数、剩余 HP 和净收益。场均净收益等于胜率乘以敌人金币奖励，再减去场均支出。购入场次按资金缺口和平均净收益估算。

## Python 与命令行

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -X utf8 rma\server.py --demo
```

```powershell
$py = ".\.venv\Scripts\python.exe"
& $py rma/server.py --demo --audit
& $py rma/server.py --demo --events 1
& $py rma/server.py --demo --explore 1 1
& $py rma/server.py --demo --layout 1
& $py rma/server.py --demo --alternatives 1 1
& $py rma/server.py --demo --experience 1
& $py rma/server.py --demo --battle 1 1 --level 5 --trials 500 --seed 42 --price 400
& $py rma/server.py "D:\Games\MyProject" --refs switch 12
& $py rma/server.py "D:\Games\MyProject" --mcp
```

用工程目录或项目文件替换 `--demo`。`--mcp` 通过标准输入输出提供工具，修改保留在进程内。`--no-open` 启动本机 HTTP 接口。桌面程序使用 PySide6，界面为简体中文，助手可用中文、英语、日语和韩语回复。

[Windows 构建与测试](docs/windows.md)　·　[本地账户](rma/本地账户.md)　·　[模型与接口](rma/多模态与平台.md)　·　[测试记录](docs/validation.md)　·　[第三方许可](rma/THIRD_PARTY_NOTICES.md)
