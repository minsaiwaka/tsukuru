<p align="center">
  <a href="README.md">English</a> &nbsp;·&nbsp; <strong>简体中文</strong> &nbsp;·&nbsp; <a href="README.ja.md">日本語</a> &nbsp;·&nbsp; <a href="README.ko.md">한국어</a>
</p>

<p align="center">
  <img src="rma/web/Tsukuru.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Tsukuru</h1>
<p align="center"><strong>面向 RPG Maker 的游戏制作 Agent</strong><br>
已在 Windows 上使用 RPG Maker MV、VX Ace 和 XP 实测。</p>
<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="#实机验证范围">实机验证范围</a> ·
  <a href="#模型设置">模型设置</a> ·
  <a href="docs/windows.md">构建桌面端</a> ·
  <a href="CHANGELOG.zh-CN.md">更新日志</a>
</p>

售票员就在柜台后面，玩家走到面前按确定，却没有反应。是开关让事件切到了另一页，还是柜台图块漏勾了属性？玩家能站在哪一格，朝哪个方向说话？

Tsukuru 会读工程里的地图、图块通行标记和事件页。你可以让它查出触发条件，先给出修改草稿，再用本机的 MV 打开工程副本，走一遍这条路线。

![Tsukuru 内置演示工程，右侧显示地图和事件坐标](docs/workspace.png)

**0.8.0 预览版** 支持从 XP 和 VX Ace 编辑器新建工程、修改地图和事件，在试玩中核对 NPC 对话。 [本版更新与已知问题](CHANGELOG.zh-CN.md#080)

## 快速开始

准备 Windows x64 和 [Node.js 24 或更高版本](https://nodejs.org/)。浏览器版无需安装 npm 依赖。

~~~powershell
git clone https://github.com/minsaiwaka/tsukuru.git
cd tsukuru
node .\rma\server.mjs --demo
~~~

1. 创建本地账户，单独保存恢复码。界面语言在侧栏切换。
2. 按 **Ctrl+,** 打开「模型设置」，选提供方，填入实际可用的模型 ID 和密钥。操作工程需要支持工具调用的模型。
3. 在「工程」面板点「查格」，然后点选地图。也可以直接用演示工程试试下面这条请求。

> 在 1 号地图从 (9, 12) 出发，找到能和 (7, 7) 报刊亭对话的位置。告诉我怎么走，最后朝哪边。先别改地图。

查看演示工程无需安装 RPG Maker，也无需接入模型。按 **Ctrl+C** 关闭本地服务。

要处理自己的游戏，点「打开工程」，选择 `.rxproj`, `.rvproj2`, `.rpgproject` 或 `.rmmzproject` 文件。标准权限下先看草稿，再决定是否写回。完全权限允许自动修改当前工程。

## 可以这样问

| 任务 | 例子 |
| --- | --- |
| 地图 | 南出口下方为什么走不过去？把出发格和下一张图的落点一起查一下。 |
| 事件 | 宝箱开过一次，离开房间再回来又能领。帮我查独立开关和生效的事件页。 |
| 剧情 | 找出旧站名出现过的对白，改名时保留说话人和颜色控制符。 |
| 角色 | 给信使做一张四方向行走图，单帧大小跟现有角色一致。 |
| 数值 | 治疗师升到 8 级后，穿着现在的装备能学会并用出回复技能吗？ |
| 结算 | 交任务以后再和委托人说一次话，比较两次对话后的金币数。 |

跨会话的工作可以放进「制作计划」。每行一个阶段，竖线右边写验收用的工具名。

~~~text
找出读取开关 12 的事件 | references
检查城门打开后的可达路线 | trace_quest
从 MV 编辑器启动试玩并走完路线 | live_quest
~~~

项目知识库支持文件夹、双向链接和 Markdown 导出。任务归档里可以查工具结果和模型接口返回的用量。

## 实机验证范围

| 版本 | 验证范围 |
| --- | --- |
| RPG Maker MV 1.6.1 | 在 Windows 上用编辑器打开工程，实际试玩并核对了移动、碰撞和事件触发。 |
| RPG Maker MZ | 仅测试了工程文件读写，尚未验证 MZ 编辑器和运行时。 |
| RPG Maker XP | Tsukuru 在出生点旁触发了守卫的对话。打包版复测时，角色走了 8 格，找到另一名守卫并读回台词。 |
| RPG Maker VX Ace | Tsukuru 发现出生点四面都是水，改铺草地后确认可以通行，并触发了 Mira 的对话。 |

### XP / VX Ace

这次测试中，Tsukuru 自主调用两款 Windows 编辑器，新建、保存并重新打开工程，再按 **F12** 试玩临时副本。副本中的 Ruby 脚本从「新游戏」进入地图，记录实际触发的事件和台词。[查看实测过程与范围](docs/rgss.md#verified-in-080)

### 在 MV 里试玩

先保存 RPG Maker 里正在编辑的内容。Steam 版需要先启动 Steam。找不到 MV 时，在启动服务前将 `RMA_MV_HOME` 设为包含 `RPGMV.exe` 的目录。

告诉 Tsukuru 从「新游戏」开始，以及你想核对的结果。它会在临时副本里行走、操作菜单、记录实际触发的事件页。也能检查立绘何时出现、环境音何时开始、玩家何时恢复操作。

**怎么看结果**　`trace_quest` 按给定的战斗结果推演路线。`live_quest` 记录 MV 实际运行的结果。遇到选项或朝向检查中断时，后面的步骤仍待验证。自定义战斗菜单可能需要手动操作。

## 模型设置

| 接口 | 选项 |
| --- | --- |
| Chat Completions | DeepSeek、OpenAI、Qwen、GLM、Kimi、MiniMax、OpenRouter 等兼容服务 |
| 其他对话协议 | OpenAI Responses、Anthropic Messages、Google Gemini |
| 本地服务 | 默认地址为 `http://127.0.0.1:11434/v1/chat/completions` |
| 素材与检索 | 视觉、图像生成、转写、语音和向量服务分别配置 |

高级参数支持 temperature、top-p、输出上限和附加 JSON 字段。[对话接口](rma/lib/providers.mjs) · [素材接口](rma/lib/services.mjs)

应用在本机运行。你选择的模型接口会收到请求和相关工程上下文。本地账户加密工作区内的数据。外部工程、另存的文件和临时试玩副本位于工作区之外。

## 技能与插件

- **技能**用 Markdown 编写。参考[事件技能](rma/skills/rm-events/SKILL.md)，目录名与技能名保持一致。
- **插件**可以增加工具。[对白检索插件](rma/extensions/dialogue)由 JSON 声明和 JavaScript 入口组成。启用的插件可读写本地文件并访问网络。

界面支持简体中文、英语、日语和韩语。部分引擎资料、技能和诊断提示保留中文。

## 开发

~~~powershell
node --test rma/test/*.test.mjs
node continuity-sim.mjs
~~~

本地测试使用测试数据。[Windows 构建指南](docs/windows.md)列出了桌面端依赖和需要本机 MV 的检查。

[任务循环](rma/lib/turn.mjs) · [地图交互](rma/lib/spatial.mjs) · [实机回放](rma/lib/playback.mjs) · [第三方声明](rma/THIRD_PARTY_NOTICES.md)
