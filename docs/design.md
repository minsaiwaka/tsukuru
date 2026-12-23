# 制作参考与检查方法

[返回中文说明](../README.zh-CN.md) · [English](../README.md) · [更新日志](../CHANGELOG.zh-CN.md)

## 做一个只收一次钱的售票员

给玩家 100 G，车票定价 30 G。地图上放一个售票员和一个检票口。用开关 12 记录「持有车票」，由两个事件共同读取。把开关名和用途写进工程约定。

| 试玩步骤 | 预期结果 | 检查位置 |
| --- | --- | --- |
| 新档直接去检票口 | 提示购票，玩家仍可返回 | 出生点、门口通行、未购票页 |
| 与售票员交谈后取消 | 仍有 100 G，开关 12 关闭 | 选项的取消分支 |
| 金钱不足时购买 | 金额不变，开关 12 关闭 | 条件分歧与失败对白 |
| 首次购票 | 剩余 70 G，开关 12 开启 | 扣款和开关操作的先后顺序 |
| 再次交谈、存档读档后再交谈 | 显示已购票，仍有 70 G | 高编号页条件、存档状态 |
| 进入站台，返回站厅 | 到达可行走的地块，能再次操作 | 传送落点、朝向和事件退出条件 |

在「工程检查 → 引用」追踪开关 12，在「事件」查看两个事件的页码。把检查报告加入对话，要求保留现有开关编号，先做最小改动，再按表逐项复测。

## 事件页和演出

多个页面满足条件时，高编号页优先。售票员的第 1 页负责购票，第 2 页以开关 12 开启为条件。若第 2 页没有条件，第 1 页就永远不会运行。若第 1 页要求变量 ≥ 5，第 2 页只要求同一变量 ≥ 3，也会发生覆盖。局部状态可用独立开关，跨事件共享的状态要让各事件读到同一个值。参见 [MV 事件页](https://rpgmakerofficial.com/product/MV_Help/page/01_09_01.html)、[MZ 事件设置](https://rpgmakerofficial.com/product/MZ_help-en/01_09_03.html)、[VX Ace 事件页教程](https://rpgmakerofficial.com/product/products/rpgvxace/lecture/006_002/index.html)和[变量教程](https://rpgmakerofficial.com/product/products/rpgvxace/lecture/006_005a/)。

演出用一个主事件编排队员移动、镜头和台词。需要同步抵达时并行下达移动路线，在最后一个关键动作上等待。结尾切换事件页，恢复透明度、跟随状态和玩家操作。自动执行缺少退出动作、并行处理缺少等待时，逐条检查分支和公共事件。参见 [Cutscene Basics](https://www.rpgmakerweb.com/blog/cutscene-basics) 和 [Basic Anatomy of a Cutscene](https://www.rpgmakerweb.com/blog/basic-anatomy-of-a-cutscene)。

## 地图和通行

1. 在地图上标出出生点、第一处交互、出口和回程。检查柜台两侧、楼梯、窄门与传送落点。
2. 对照图块组检查起点的离开方向和相邻格的进入方向。MV、MZ 遇到星号图块时继续向下查找。柜台交互还要检查朝向和柜台后的事件。
3. 用「图层」查看当前地图起点可达范围。统计按初始事件页和步行规则计算，跨图任务改用「路线」检查。移动 NPC、载具、脚本改变通行等情况在编辑器中复测。
4. 导出修改前后的报告，关注新出现的封路、越界和传送问题。自动交付遇到新增风险会保留草稿。缺少等待的并行页单独提示。

MZ 编辑器的第 1 至 4 层对应报告原始数据的图块层 0 至 3，阴影与区域分别检查。XP 使用三层图块。参见 [MZ 地图绘制](https://rpgmakerofficial.com/product/MZ_help-en/01_07_01.html)、[图块组与方向通行](https://rpgmakerofficial.com/product/MZ_help-en/01_08_10.html)、[XP 地图](https://store.rpgmakerofficial.com/ja/products/rpg-maker-xp)及 [Learn to RPG Maker II](https://steamcommunity.com/sharedfiles/filedetails/?id=311501514)。

## 成长、战斗和商店

下表用于成长曲线的基础估算。逐回合试验见[模拟配置与验证记录](validation.md)。

先确定第一场战斗、中期换装、首领战三个节点。用「数值」输入对应等级、职业 ID、敌人 ID 和目标价格。工具 `growth_scenario` 还可以指定 `attackFactor`、`defenseFactor`，对比不同的攻击和防御系数。

| 指标 | 估算口径 | 示例 |
| --- | --- | --- |
| 单次基础伤害 | 攻击力 × 4 − 防御力 × 2，向下取整，最低为 0 | 攻击 20、防御 10，伤害 60 |
| 击倒所需命中 | 目标 HP 除以单次伤害，向上取整 | 150 HP 需要 3 次命中 |
| 承伤至倒下 | 交换双方攻击、防御与目标 HP，再计算一次 | 敌方攻击 15、我方防御 12、HP 100，第 3 次命中时倒下 |
| 购买所需战斗 | 从零存款开始，每战击败一个指定敌人，价格除以金币奖励后向上取整 | 售价 120 G，每次获得 25 G，需要 5 战 |

伤害为零时，基础估算无法得出有限的击倒次数。实际战斗在数据库的敌群测试中复核命中、暴击、属性、状态、技能消耗、装备和行动顺序。若战斗节奏合适，换装又太慢，先单独调整价格或金币，再测同一批敌群。参见 [MZ 职业曲线](https://rpgmakerofficial.com/product/MZ_help-en/01_08_02.html)、[敌群测试](https://rpgmakerofficial.com/product/MZ_help-en/01_08_07.html)和[变量驱动的技能](https://www.rpgmakerweb.com/blog/variable-affected-skills)。

## 跨会话与发布

固定设定放进「项目知识库」的设定版本，频繁修改的台词和清单放进笔记。任务检索先限定工程和交付状态，使用 [BM25](https://nlp.stanford.edu/IR-book/html/htmledition/okapi-bm25-a-non-binary-model-1.html) 匹配文本。配置嵌入服务后，笔记检索按 [RRF](https://learn.microsoft.com/en-us/azure/search/hybrid-search-ranking) 合并关键词和向量结果。涉及对象被手工修改时，先重读当前记录，再沿用前次结论。

发布前在独立目录运行打包成品，分别检查新档、旧档、分支结局、失败重试和退出重启。检查按文件名动态加载的图片、音频与插件依赖，尤其是启用「排除未使用文件」的构建。参见 [MV 部署](https://rpgmakerofficial.com/product/MV_Help/page/01_11_04.html)和 [MZ 部署](https://rpgmakerofficial.com/product/MZ_help-en/01_11_03.html)。
