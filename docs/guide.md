# Working with Tsukuru

[Home](../README.md) · [简体中文](guide.zh-CN.md) · [Build for Windows](windows.md)

## The workspace

The project name opens the project menu. Choose **Demo project** for *Fogtown Journal*, **New project** for an installed template or **Drafts & backups** to review changes. **Project** opens the map panel. The white square marks the starting position, orange diamonds mark active events and dark blocks mark impassable cells. Select a tile for its layers, region, shadow and exits.

| Shortcut | Action |
| --- | --- |
| Ctrl + N | Start a new task |
| Ctrl + O | Open a project |
| Ctrl + K | Search dialogue, events and database records |
| Ctrl + B | Toggle the sidebar |
| Ctrl + Shift + P | Toggle the project panel |
| Ctrl + , | Open model settings |
| Enter / Shift + Enter | Send / insert a line break |
| Esc | Close the current panel |

## Connecting a model

Open **Models**, choose a provider and enter the model ID. Local servers use a full endpoint URL. For tool use, choose a model with function calling and leave **Chat only** off. The response language is independent of the interface language.

Model tasks send your prompt, relevant project context, history and tool results to the selected provider. Optional embedding search sends the query and note excerpts to its endpoint. Use **Standard** to grant playtest or plugin permissions for the current chat.

## Plans and acceptance

Open **Project plan** and load the production template. It covers the brief, world, opening, map, event, narrative, character, combat, asset, usability, testing and release stages. Each row contains a title, required tools and optional JSON postconditions.

```text
Map 2 transfers | review_events | [{"kind":"valid_transfers","mapId":2}]
Map 2 ticket seller | draft_event review_events | [{"kind":"event","mapId":2,"x":4,"y":4,"name":"Ticket seller"}]
Map 2 event 1 return visit | map_layout route_trials explore_event
```

Use the actual event ID in the final row. The agent records intended results before editing. A stage needs evidence for the requested maps and current revision. A failed check, stale result or mismatched postcondition keeps the stage open. Check the task record for evidence and file versions.

Use **Drafts & backups** to view diffs, undo the latest batch, save a copy or write the draft. Applying a draft backs up the affected files and reopens the project for verification. Export a backup to obtain the `before` and `after` folders. Reload the project in RPG Maker after applying changes.

## Project memory

Open **Project notes → Rules & aliases** to link names such as `ticket price=single fare`. Different values under either name appear for review. **Project notes** stores settings, sources, revision history and conflicting candidates. Approve a replacement to supersede the previous value. Add synonyms, project rules, notes and feedback. Retrieval combines project-specific records and keyword ranking, with optional vector search for notes. A changed file marks related evidence for review. Test results and human feedback are retrieved for later tasks.

## Maps, events and playtesting

![Alternative routes to an event](route.png)

Analyze four tile planes, shadows and regions in MV/MZ. The layout report counts walkable components, dead ends, split regions and upper-layer density by screen third. The experience report covers opening distances, waiting time, long passages of dialogue and duplicate choices.

The event interpreter tracks conditions, choices, switches, variables, items, gold, common events and battle outcomes. The default is three visits, capped at eight visits and 128 traces. Repeated rewards, loops and unresolved commands are listed with their traces.

For an MV project, open **Project checks → Test routes** and select events for independent runs. On Windows, MV tests start local runtime copies. Run only trusted projects. The copies execute the game's scripts and plugins. Each route starts a new game, and the desktop retries a failed route once. For a project with two reward events, enter the following in **Test routes → Custom routes (JSON)**.

```json
[
  {"steps":[{"mapId":1,"eventId":1,"page":1,"expectedGold":15}]},
  {"steps":[{"mapId":1,"eventId":2,"page":1,"expectedGold":30}]}
]
```

Supply up to eight routes with 1–16 steps each. Use `choices` for zero-based option indices, `switchesOn` for required switches and `expectedVariables` for numeric variable values.

## Battle trials

![The Apprentice against the Mistwood Guard](battle.png)

Open **Studio → Battle & economy**. The one-on-one simulator reads class curves, equipment stats, enemy actions and supported damage formulas. It samples turn order, hit, critical hits and variance, accounting for MP and repeats. Run 10–3000 trials to see the win rate, Wilson interval, timeouts, median and 90th percentile turns, remaining HP and net income. Each trial stops after 60 turns. Status effects, elemental modifiers and custom battle plugins require testing in the game.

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

[Build and test](windows.md) · [Design examples and references](design.md) · [Component notices](../rma/THIRD_PARTY_NOTICES.md)
