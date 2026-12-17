# RPG Maker XP and VX Ace on Windows

Launch each editor once from Steam to finish RTP setup. In Tsukuru, open the project picker and enter the path of a new folder. Choose **New XP** or **New VX Ace**. For an existing project, select its Game.rxproj or Game.rvproj2 file.

Open the connection panel and choose **F12 · Test copy**. Both editors use F12 for Playtest. F5 selects the first layer in XP and map editing in VX Ace.

## Verified in 0.8.0

On 17 December 2026, Tsukuru passed the project creation and dialogue checks in both Steam editors on Windows x64. The agent used `deepseek-flash` to choose the tools, characters, positions and dialogue. Tsukuru's editor driver created each project through **New Project**, saved it and opened a temporary copy for an **F12** playtest. A Ruby script in the copy started a new game and recorded the event and dialogue.

| Project | What happened in the editor | Dialogue read back from the game |
| --- | --- | --- |
| XP · `XPHarbor` | The first guard was too far from the starting tile for the initial check. Tsukuru rechecked the start at (9, 7), added guard #2 at (10, 7) and triggered the conversation. | “Fresh paint on the pier, so mind your boots.” |
| VX Ace · `VXAceMeadow` | All four exits from (8, 6) were blocked by water. Tsukuru replaced 221 ground tiles with grass, checked passage again and spoke to Mira at (9, 6). | “Morning! The meadow is calm today.” |

The XP run reached its request limit after the game returned the line. A follow-up check confirmed the same line. VX Ace passed on retry after a log file sharing conflict.

The packaged Windows build ran both saved projects again without a model call. In XP, the player walked eight tiles to the original guard (#1) and spoke to him. In VX Ace, Mira returned the same line as before.

To verify a run, match the editor PID in `editor.jsonl` to the parent of `Game.exe`. The game PID and run identifier must match the `READY` line in `rgss-*.log`. For an NPC check, compare the `TRIGGER` event ID and the decoded `DIALOGUE` text with the result in `run.jsonl`.

These runs covered the opening map and NPC interactions. They did not test RPG Maker VX, audio, custom Ruby scripts, full battles or deployment.

## What the adapter checks

| Feature | XP | VX Ace |
|---|---|---|
| Native data | .rxdata | .rvdata2 |
| Map | Three tile layers with passage and priority tables | Three tile layers, packed shadow and region data |
| Character sheet | One character, four columns and four rows | Single or eight-character sheets |
| Dialogue | First line in command 101 | Message header in 101, lines in 401 |
| Game process | Game.exe debug | Game.exe test |

Tsukuru reads map information, switches, variables, event pages, character sheets and database summaries. It can stage ground and tile changes, add dialogue and transfers, edit individual lines or page settings, and export before and after versions of the affected maps. Existing map fields outside the edited data stay in the Ruby Marshal object graph. A changed source file invalidates the draft.

## Reproduce a run

From the rma directory, use a new log directory for every run. Replace the paths with your own. The parent folder of a new project must already exist.

~~~powershell
node rgss.mjs create XP D:\Games\Gate D:\Logs\Gate-create
node rgss.mjs test XP D:\Games\Gate D:\Logs\Gate-start
node rgss.mjs test VXAce D:\Games\Meadow D:\Logs\Meadow-event 1
~~~

The Windows build also accepts these arguments after Tsukuru.exe --rgss. Use a single command at a time. Inspect run.jsonl for the result.

For model-directed creation, the agent command uses deepseek-flash and the DEEPSEEK_API_KEY environment variable. Set TSUKURU_RUN_LIMIT to cap the number of API requests per command. The default is 12. Model use is billed by the provider. The agent-check command runs read-only checks against an existing game. The create and test commands run locally.

~~~powershell
node rgss.mjs agent XP D:\Games\Pier D:\Logs\Pier "Create a walkable project. Put a guard next to the starting tile. Save it and verify the guard's dialogue in the editor."
~~~

The editor driver targets a new process on its own Windows desktop. It checks the project title, sends F12, checks the child process path and parent PID, and matches a per-run identifier with a receipt from the game. New projects are made with the editor's New Project command. Tests use temporary copies. An extra Ruby script in that copy enters New Game, waits for map updates and can walk to an action-button NPC on the opening map. The log records each step, the event ID and the dialogue bytes.

## Coverage

These checks cover stock Windows projects with the default Main entry, an opening map and conventional dialogue events. The playtest copy omits audio and skips sound playback. It executes the game's Ruby scripts. Use trusted projects. The interaction check has a 48-step limit and does not navigate between maps. Encrypted releases, custom battle systems and arbitrary Ruby extensions have no compatibility guarantee. MV JavaScript plugins and the MV runtime bridge are specific to MV.
