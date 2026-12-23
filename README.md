**English**　·　[简体中文](README.zh-CN.md)　·　[日本語](README.ja.md)　·　[한국어](README.ko.md)

# Tsukuru

A local RPG Maker assistant for planning, building and testing games. Inspect the project, follow a route from the starting position, check event branches, simulate battles or ask the agent to prepare edits.

**[Windows x64 preview](https://github.com/minsaiwaka/tsukuru/releases/download/v0.10.0/Tsukuru-0.10.0-windows-x64.exe)** · [SHA-256](https://github.com/minsaiwaka/tsukuru/releases/download/v0.10.0/Tsukuru-0.10.0-windows-x64.exe.sha256) · [Changes](CHANGELOG.md) · [Test report](docs/validation.md)

![An invalid transfer in the demo project](docs/workspace.png)

## Start with the demo

1. Start Tsukuru, create a local account and save the recovery code. Use a password of at least 15 characters.
2. Choose **示例**. The event review for map 1 finds a sign pointing to missing map 9. Select event 1 and choose **交互路线** to see three routes to the newsstand. Click a tile to inspect its layers, region, shadow and exits.
3. Open **战斗与经济**. Run the level 5 apprentice against the forest guard. Compare win rates and purchasing costs at different levels with the same seed.
4. Use **打开工程** to select an RPG Maker project. **模型设置** accepts a model ID, provider, endpoint and API key. The desktop UI is in Simplified Chinese. Agent responses support Chinese, English, Japanese and Korean.

Project checks, the handbook, notes and simulations work offline. Agent tasks use the selected local or hosted model. Optional embedding search sends queries and project note excerpts to the configured service.

## Engine coverage

| Project | Features |
| --- | --- |
| MV · `.rpgproject` | Map, event and database edits, asset and plugin checks, battle simulation, new projects and live tests on copies |
| MZ · `.rmmzproject` | Map, event and database edits, asset and plugin checks, battle simulation |
| VX Ace · `.rvproj2` | RGSS3 data reader, map and event checks, tile and event edits |
| XP · `.rxproj` | RGSS data reader, three-layer passability, tile and event edits |

XP and VX Ace project creation and F12 tests require the corresponding Windows editor. See the [RGSS notes](docs/rgss.md) for test coverage. Support for VX, 2003 and 2000 is planned. ACTION GAME MAKER, RPG MAKER U2U and Pixel Game Maker MV / アクションゲームツクールMV are outside the supported range.

## Plans and acceptance

Open **制作计划** and load the production template. It covers the brief, world, opening, map, event, narrative, character, combat, asset, usability, testing and release stages. Each row contains a title, required tools and optional JSON postconditions.

```text
Map 2 transfers | review_events | [{"kind":"valid_transfers","mapId":2}]
Map 2 ticket seller | draft_event review_events | [{"kind":"event","mapId":2,"x":4,"y":4,"name":"Ticket seller"}]
Map 2 return visit | map_layout route_trials explore_event
```

The agent records intended results before editing. A stage needs evidence for the requested maps and current revision. A failed check, stale result or mismatched postcondition keeps the stage open. Check the task record for evidence and file versions.

Use **草稿与备份** to view diffs, undo the latest batch, save a copy or write the draft. Applying a draft backs up the affected files and reopens the project for verification. Export a backup to obtain the `before` and `after` folders. Reload the project in RPG Maker after applying changes.

## Project memory

**项目记忆** stores settings, sources, revision history and conflicting candidates. Approve a replacement to supersede the previous value. Add synonyms, project rules, notes and feedback. Retrieval combines project-specific records and keyword ranking, with optional vector search for notes. A changed file marks related evidence for review. Test results and human feedback are retrieved for later tasks.

## Maps, events and playtesting

![Alternative routes to an event](docs/route.png)

Analyze four tile planes, shadows and regions in MV/MZ. The layout report counts walkable components, dead ends, split regions and upper-layer density by screen third. The experience report covers opening distances, waiting time, long passages of dialogue and duplicate choices.

The event interpreter tracks conditions, choices, switches, variables, items, gold, common events and battle outcomes. The default is three visits, capped at eight visits and 128 traces. Repeated rewards, loops and unresolved commands are listed with their traces.

On Windows, MV tests start local runtime copies. Run only trusted projects. The copies execute the game's scripts and plugins. Each route starts a new game, and the desktop retries a failed route once. For a project with two reward events, enter the following in **多路线试玩**.

```json
[
  {"steps":[{"mapId":1,"eventId":1,"page":1,"expectedGold":15}]},
  {"steps":[{"mapId":1,"eventId":2,"page":1,"expectedGold":30}]}
]
```

Supply up to eight routes with 1–16 steps each. Use `choices` for zero-based option indices, `switchesOn` for required switches and `expectedVariables` for numeric variable values.

## Battle trials

The one-on-one simulator reads class curves, equipment stats, enemy actions and supported damage formulas. It samples turn order, hit, critical hits and variance, accounting for MP and repeats. Run 10–3000 trials to see the win rate, Wilson interval, timeouts, median and 90th percentile turns, remaining HP and net income. Each trial stops after 60 turns. Status effects, elemental modifiers and custom battle plugins require testing in the game.

## Python 3.12

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -X utf8 rma\server.py --demo
```

Replace `--demo` with a project folder or project file for local checks. The MCP server uses standard input and output. Edits made in an MCP process are held in memory.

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

[Build and test](docs/windows.md) · [Design examples and references](docs/design.md) · [Component notices](rma/THIRD_PARTY_NOTICES.md)
