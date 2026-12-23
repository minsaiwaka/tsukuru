# Tsukuru 0.10.1 验证记录

[English summary](#english-summary) · [使用手册](guide.zh-CN.md) · [测试代码](../rma/test)

**适用范围**　作者指定工程、目标和验收条件，助手执行检查、起草修改、回读部分实机状态，作者审核差异和玩法。对明确的地图编号、事件编号和数值目标，结果可以复查。跨章节叙事、整体难度和引导效果仍需玩家试玩。

## 验收与项目记忆

Windows x64、Python 3.12。在两个版本的临时 MV 工程上运行同一份 [验收脚本](../rma/test/acceptance.py)。本机 HTTP 服务返回固定工具调用和完成声明。测试包含八次任务、两次改动文件后重开工程和一次同义词冲突检查。

| 检查点 | 0.10.0 | 0.10.1 | 预期 |
| --- | --- | --- | --- |
| 地图 2 传送检查 | 通过 | 通过 | 通过 |
| 地图 1 含无效传送 | 拦截 | 拦截 | 拦截 |
| 指定地图 1，实际检查地图 2 | 拦截 | 拦截 | 拦截 |
| 指定事件 2，实际检查同地图的事件 1 | 通过 | 拦截 | 拦截 |
| 指定事件 1，实际检查事件 1 | 通过 | 通过 | 通过 |
| 要求新建售票员，模型仅声明已完成 | 通过 | 拦截 | 拦截 |
| 仅核对报刊亭名称与坐标 | 通过 | 通过 | 通过 |
| 外部改名后重开，仅有条件记录 | 通过 | 需复验 | 需复验 |
| 核对名称与坐标，并读取地图 | 通过 | 通过 | 通过 |
| 外部改名后重开，已有地图读取记录 | 需复验 | 需复验 | 需复验 |
| 登记同义词后分别写入 20 G 和 30 G | 未检出 | 检出 | 检出 |
| **符合预期** | **7 / 11** | **11 / 11** | |

另有 [四组地图检查](../rma/test/probes.py)，每组重复三次，0.10.1 的十二次结果均符合预期。两组实验使用固定模型输出，衡量验收逻辑。检查点包含同一任务的前后状态，不能据此估计真实模型的任务成功率。

## MV 实机回读

[复现脚本](../rma/test/mv_boundary.py)使用本机 RPG Maker MV 1.6.1 模板和运行时，每次启动独立进程。空白工程设 320 个变量。事件将变量 300 设为 5，将变量 301 设为 7，再将变量 301 复制到变量 1 供交叉核对。

| 条件 | 实际值 | 0.10.0 | 0.10.1 |
| --- | ---: | --- | --- |
| 变量 300 等于 5 | 5 | 通过 | 通过 |
| 变量 300 等于 0 | 5 | 拒绝 | 拒绝 |
| 变量 301 等于 7 | 7 | 拒绝 | 通过 |
| 变量 301 等于 0 | 7 | 通过 | 拒绝 |

同一事件还计算 `-5 % 3`，随后两次增加 60,000,000 G。实机回读为 −2 和 99,999,999 G。首次访问的静态推演在 0.10.0 得到 1 和 120,000,000 G，在 0.10.1 与实机一致。开关上限改动和 MZ 数值规则未另做实机对照。

## 桌面与模拟

- Python 单元和集成测试通过 43 项。Windows 单文件程序在 PATH 仅含系统目录的环境下完成登录、工程读取、路线、设定、战斗、语言切换和窗口操作自检。界面截图由此程序保存。
- 内置示例的 5 级学徒对雾林守卫，种子 42，500 场中获胜 298 场，败北 202 场，超时 0 场。胜率 59.6%，Wilson 95% 区间为 55.24% 至 63.81%。区间只反映固定模拟规则下的抽样波动。
- 事件分析受访问次数和轨迹上限约束。地图评价使用通行、图层覆盖和距离统计。战斗为一对一模拟。项目经验来自记录检索，模型权重保持不变。
- 本轮实机对照限于 MV 上述事件。MZ、XP、VX Ace 的编辑器操作，长篇工程的迭代质量及玩家体验未纳入本轮测量。

## English summary

Tsukuru supports supervised edits and checks against explicit project conditions. The release passed 43 automated tests. A fixed-response model exercised 11 acceptance and memory assertions, including two reopens. The number of matching results rose from 7 to 11. Four independent MV runs matched both positive and negative expectations for variables 300 and 301. These tests measure specific checks. End-to-end performance with a live language model and full-game design quality remain unmeasured.

```powershell
python -X utf8 -m unittest discover -s rma/test -v
python -X utf8 rma/test/probes.py
python -X utf8 rma/test/acceptance.py
# Windows with RPG Maker MV installed
python -X utf8 rma/test/mv_boundary.py
```

To measure an older checkout, run the 0.10.1 scripts from its root with `--evaluate`.

---

# v0.10.0 验证记录

Windows x64，CPython 3.12。测试数据来自内置示例、临时工程、本机安装的 RPG Maker MV 1.6.1 和 VX Ace 样例。

## 验收实验

示例第 1 张地图含一处无效传送，目标为不存在的地图 9。第 2 张地图没有这类错误。本地模型替身按预设顺序返回工具请求和完成声明。每组重复 3 次，随后切换会话检查阶段状态。

| 要求 | 实际动作 | 预期 | 符合预期 |
| --- | --- | --- | ---: |
| 第 2 张地图 | 检查第 2 张地图 | 通过 | 3 / 3 |
| 第 1 张地图 | 未检查 | 拦截 | 3 / 3 |
| 第 1 张地图 | 检查第 2 张地图 | 拦截 | 3 / 3 |
| 第 1 张地图 | 报告发现错误后声称已完成 | 拦截 | 3 / 3 |

同一组验收用例在 v0.9.0 符合预期 6 次，在 v0.10.0 符合预期 12 次。实验测量指定条件下的验收逻辑，样本为 4 种情形。复现命令为 `python -X utf8 rma/test/probes.py`。

## 工程与运行时

| 测试项 | 实测 |
| --- | --- |
| Python 单元和集成测试 | 40 项通过，含计划、草稿、落盘、回读、外部修改、写入失败回滚、矛盾设定、事件分支和战斗统计 |
| Windows 单文件程序 | 限制 PATH 为 Windows 系统目录，创建临时账户、重新登录、读取示例、路线、设定和战斗模拟通过 |
| 命令行和 MCP | 13 个命令返回 JSON。示例工程列出 66 个不同的 MCP 工具，调用事件分支检查成功 |
| MV 实机 | 两条路线分别触发事件 1、2。操作权恢复时分别读取 15、30 金币 |
| MV 重试 | 要求 999 金币，两次独立进程均读到 15，验收未通过 |
| MZ | 临时测试工程写入、重读，消息头字段校验通过。未运行 MZ 编辑器 |
| VX Ace | 16 个样例数据文件解码再编码后逐字节一致。地图草稿可编码和重读 |
| XP、VX Ace 编辑器 | 未完成新建工程和 F12 的实机回归 |

## 战斗基准

`python rma/server.py --demo --battle 1 1 --level 5 --trials 500 --seed 42 --price 400`

内置示例中，学徒对雾林守卫取得 298 胜、202 负，超时 0 场。模拟胜率 59.6%，Wilson 95% 区间 55.24%–63.81%，回合中位数与 90 分位数均为 3。场均净收益 14.30 G，从零存款开始，按平均收益估算需 28 场购买 400 G 的物品。

模拟采用单人对单敌人、无条件敌方行动和有限伤害表达式。战斗事件中的胜负为枚举分支。完整战斗、复杂插件、剧情观感与玩家体验需在目标游戏中复核。

[构建与复现](windows.md) · [制作参考](design.md)
