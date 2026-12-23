<p align="center">
  <strong>English</strong> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp; <a href="README.ja.md">日本語</a> &nbsp;·&nbsp; <a href="README.ko.md">한국어</a>
</p>

<p align="center">
  <img src="rma/web/Tsukuru.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Tsukuru</h1>
<p align="center"><strong>A game design and development agent for RPG Maker</strong></p>

[Download for Windows x64](https://github.com/minsaiwaka/tsukuru/releases/download/v0.9.0/Tsukuru-0.9.0-windows-x64.exe) · [0.9.0 preview](https://github.com/minsaiwaka/tsukuru/releases/tag/v0.9.0) · [Changelog](CHANGELOG.md) · [Build for Windows](docs/windows.md) · [0.7.0 archive](https://github.com/minsaiwaka/tsukuru/releases/tag/v0.7.0)

Plan a quest, edit its events and check whether the player can finish it. Tsukuru reads maps, event pages, tilesets and database records directly from your project. Review the proposed changes in a draft, then write them to the game or export a copy.

![The Fogtown Journal demo with the map inspector and two events](docs/workspace.png)

## Quick start

1. Run the Windows x64 download. It includes Python and Node.js and uses Microsoft Edge WebView2.
2. Create a local account and save the recovery code. The language menu is at the bottom left.
3. Open **Project checks → Route**. In the demo, select map 1 and event 1, then run the check.
4. Open **Models** with **Ctrl+,**. Choose a provider and enter your model ID and credentials. Select a model with tool calling for project work.
5. Use **Ctrl+O** to open a project. Save any pending changes in RPG Maker before writing drafts back to disk.

The demo, checks, production templates and built-in reference work offline. Chat, web search and media services have separate settings.

## Editors

| Edition | Project file | Editing and checks | Playtesting |
| --- | --- | --- | --- |
| XP | `.rxproj` | New projects, tiles, events and dialogue | F12 in the editor, spawn and NPC dialogue |
| VX Ace | `.rvproj2` | New projects, tiles, events and dialogue | F12 in the editor, spawn and NPC dialogue |
| MV | `.rpgproject` | New projects, maps, events, database, assets and plugins | Walk a test copy, use menus and record quest outcomes |
| MZ | `.rmmzproject` | Maps, events, database and static checks | Run manually in the MZ editor |

**Planned** · RPG Maker VX, RPG Maker 2003 and RPG Maker 2000.

**Unsupported** · ACTION GAME MAKER, RPG MAKER U2U and Pixel Game Maker MV / アクションゲームツクールMV.

## Plan a playable chapter

Open **Project plan → Load production workflow**. MV and MZ start with 12 milestones. XP and VX Ace start with eight. Include a live playtest for an installed MV, XP or VX Ace editor. Edit or reorder the lines and set the request limit for each run. After the vertical bar, list the tools to use for verification.

~~~text
Define the last train deadline and two ways to miss it | draft_document
Check the ticket office entrance and counter | review_layers, inspect_cell
Write the first purchase and repeat visit | draft_event, review_events
Buy one ticket, speak again and check the fare | trace_quest
~~~

| Stage | Example task |
| --- | --- |
| Concept and prototype | Write a ten-minute chapter. Identify the first decision, failure state and retry point. |
| Story and localization | Track character names, route flags and endings. Keep speaker names, line breaks and control codes intact. |
| Maps and navigation | Find a sight line to the exit. Check approach tiles, counters, transfers and the route back. |
| Events and quests | List the active page before and after payment. Test cancellation, early arrival and repeated rewards. |
| Progression and combat | Compare class curves, equipment and learned skills. Estimate hits to win and battles to afford a new weapon. |
| Assets and presentation | Check sprite sheets, portraits and audio references. Return control to the player after a cutscene. |
| QA and deployment | Revisit branches from new and existing saves. Check assets and plugin order before packaging the build. |

Milestones keep the tool results used for verification. Pause a run, add instructions or resume from a checkpoint. If the underlying project changes, review the affected milestones.

## Project checks

- **Audit** lists event, transfer, sprite and plugin issues. Export a JSON report or add the findings to a conversation.
- **Find** searches map and event names, dialogue, choices, comments, common events and database entries. Open a route from an event result. **References** follows switch, variable, actor and map IDs.
- **Events** flags pages hidden by later conditions, possible autorun loops, parallel pages without waits, overlapping blockers and invalid destinations.
- **Layers** counts tiles, checks flags, shadows and regions, and measures reachability from the start. Open **Project → Inspect** for entry and exit directions at a single cell.
- **Route** traces steps, final position and facing from New Game. In Fogtown Journal, start at (9, 12). Walk five tiles north and one west. Face west at (8, 7) and press the action button to speak at the newsstand.
- **Balance** compares eight class parameters at selected levels in MV and MZ. Enter an enemy ID and target price to estimate hits in both directions and battles per purchase. The default estimate uses `max(0, 4 × ATK − 2 × DEF)`. Verify equipment, traits, skills, variance and critical hits in battle tests.

![Six steps from the starting position to the newsstand, facing west](docs/route.png)

## Memory and drafts

| Workspace | What to keep there |
| --- | --- |
| Project rules | Naming conventions, reserved switch IDs and map boundaries |
| Project plan → Project facts | Recurring characters, plot constraints and decisions across milestones |
| Project notes | Markdown files, tags and backlinks, with optional embedding search |
| Task history | Conversations, tool results, changed files, delivery status and model usage |

Recall is scoped to the current project. Tasks with edits enter recall after the changes are written. Undoing or discarding a draft removes it from completed work. When a referenced object changes, the agent gets a prompt to read it again.

With standard access, open a draft to review, undo, export or write changes. Full access allows automatic delivery. New map risks hold the draft for review. The delivery record keeps original files in `before`.

## Playtesting and reference

Save the MV project and start Steam for the Steam edition. Set `RMA_MV_HOME` to the folder containing `RPGMV.exe` if discovery fails. See [XP and VX Ace editor setup](docs/rgss.md) for F12 playtests.

`trace_quest` simulates a route from the specified state. `live_quest` records actual MV events, variables, rewards and stops in a copy of the game. Custom battle menus can require manual input.

Open **Engine reference** for 22 production topics with editor-specific steps and examples. The [design guide](docs/design.md) connects the checks to the manuals and tutorials.

## Models and data

Chat supports Chat Completions, OpenAI Responses, Anthropic Messages and Google Gemini. The local preset points to `http://127.0.0.1:11434/v1/chat/completions`. Configure vision, image generation, transcription, speech and embeddings separately. For media conversion, add FFmpeg to PATH or set `TSUKURU_FFMPEG` to the executable.

The local account encrypts the workspace, model settings and delivery history. External projects, exports and test copies live outside that workspace. The selected provider receives the prompt and relevant project context on a model call.

## Run from source

Use Python 3.11 or later on Windows x64. The requirements include the Node.js 24 runtime for project tools.

~~~powershell
git clone https://github.com/minsaiwaka/tsukuru.git
cd tsukuru
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe .\rma\server.py --demo
~~~

Replace `--demo` with a project folder or file. Press **Ctrl+C** to stop the server.

### Command line and MCP

Set `$game` to the project file. These examples run an audit, text search, event and layer checks, a route, a reference lookup, class growth and the production plan. The last command starts the MCP server over standard input and output. Set the MCP client's working directory to the repository root.

~~~powershell
$python = ".\.venv\Scripts\python.exe"
$game = "D:\Games\MyProject\Game.rpgproject"
& $python rma/server.py $game --audit
& $python rma/server.py $game --search "Station"
& $python rma/server.py $game --events 1
& $python rma/server.py $game --layers 1
& $python rma/server.py $game --route 1 2
& $python rma/server.py $game --refs switch 12
& $python rma/server.py $game --growth 1
& $python rma/server.py $game --plan
& $python rma/server.py $game --mcp
~~~

## Troubleshooting

| Symptom | Action |
| --- | --- |
| Chat works but tools never run | Turn off chat-only mode and check tool support in the selected model and endpoint. |
| The editor saved changes during a task | Wait for synchronization. On conflict, reopen the project in a new session and compare drafts. |
| Lost password | Close Tsukuru. Run `%LOCALAPPDATA%\Tsukuru\config\reset.cmd` with the account ID and recovery code. |
| Adding a tool | Start with the [dialogue plugin](rma/extensions/dialogue) or the [event skill](rma/skills/rm-events/SKILL.md). Enable trusted plugins only. |

**Shortcuts** · Ctrl+K search · Ctrl+N new task · Ctrl+O open project · Ctrl+J project panel · Ctrl+B sidebar · Ctrl+, models

[Build and test](docs/windows.md) · [Provider adapters](rma/lib/providers.mjs) · [Third-party notices](rma/THIRD_PARTY_NOTICES.md)
