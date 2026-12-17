<p align="center">
  <strong>English</strong> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp; <a href="README.ja.md">日本語</a> &nbsp;·&nbsp; <a href="README.ko.md">한국어</a>
</p>

<p align="center">
  <img src="rma/web/Tsukuru.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Tsukuru</h1>
<p align="center"><strong>An AI agent for RPG Maker.</strong><br>
Tested on Windows with RPG Maker MV, VX Ace and XP.</p>
<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#playtest-coverage">Playtest coverage</a> ·
  <a href="#models">Models</a> ·
  <a href="docs/windows.md">Windows build</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

A player can walk right up to the ticket booth, but pressing Enter does nothing. Did a switch activate the wrong page? Is the counter tile missing its flag? Can the player face the clerk from there?

Tsukuru reads the map, tileset flags and event pages in your project. Ask it to trace the interaction, draft a fix and, in MV, try the route in a copy of the game.

![Tsukuru with the built-in demo map open and a question about reaching the newsstand](docs/workspace.png)

**0.8.0 preview** Create an XP or VX Ace project in the Windows editor and check a conversation in a live playtest. [Changes and known issues](CHANGELOG.md#080)

## Quick start

You'll need Windows x64 and [Node.js 24 or newer](https://nodejs.org/). The browser UI runs directly from the checkout.

~~~powershell
git clone https://github.com/minsaiwaka/tsukuru.git
cd tsukuru
node .\rma\server.mjs --demo
~~~

1. Create a local account and save the recovery code. Pick your language in the sidebar.
2. Open **Models** with **Ctrl+,**. Choose a provider and enter a model ID and API key. Project tasks need a model that supports tool calls.
3. In **Project**, select **Inspect** and click a tile. Or send this request on the demo map.

> On map 1, start at (9, 12). Find a spot where I can talk to the newsstand vendor at (7, 7). Show me the route and the last direction I need to face. Leave the map unchanged.

The demo works without an RPG Maker installation. You can inspect it before connecting a model. Press **Ctrl+C** in the terminal to stop the server.

For your own game, choose **Open project** and select the `.rxproj`, `.rvproj2`, `.rpgproject` or `.rmmzproject` file. Standard mode keeps edits in a draft until you apply them. Full access allows automatic changes to the current project.

## What you can ask

| Task | Example |
| --- | --- |
| Map layout | “What blocks the tile below the south exit? Check both the exit and the entrance on the next map.” |
| Event pages | “The chest reopens when I leave the room. Trace the self switch and show me which page wins.” |
| Dialogue | “Find every mention of the old station name. Keep the color codes and speaker names intact.” |
| Characters | “Draft a four-direction walking sheet for the courier. Match the frame size of the other characters.” |
| Battle balance | “At level 8, can the healer learn and use the recovery skill with her current equipment?” |
| Quest rewards | “Finish the job, talk to the client twice, and compare the gold total after each visit.” |

For a task that spans several sessions, open **Project plan**. Enter one stage per line. A tool name after `|` tells Tsukuru which check the stage needs.

~~~text
Find every event that reads switch 12 | references
Check the route after the gate opens | trace_quest
Play the route in the MV editor | live_quest
~~~

Project notes support folders, links, backlinks and Markdown export. Task history keeps the tool results and the token counts reported by the provider.

## Playtest coverage

| Version | What we tested |
| --- | --- |
| RPG Maker MV 1.6.1 | We opened projects in the editor and checked movement, collisions and event triggers during playtests on Windows. |
| RPG Maker MZ | Tests covered reading and writing project files only. The MZ editor and runtime remain untested. |
| RPG Maker XP | The agent triggered the guard’s dialogue at the starting point. On a second run, the Windows build walked eight tiles to another guard and read back his line. |
| RPG Maker VX Ace | Tsukuru found the player stranded on water, replaced it with grass and verified that talking to Mira opened her dialogue. |

### XP / VX Ace

Tsukuru created and saved both projects in the Windows editors, reopened them and pressed **F12** to playtest temporary copies. A Ruby script started a new game and recorded the dialogue. [Test results and limits](docs/rgss.md#verified-in-080)

### Playtesting in MV

Save any open edits in RPG Maker first. For the Steam edition, start Steam. If Tsukuru can't locate MV, point `RMA_MV_HOME` at the folder containing `RPGMV.exe` before starting the server.

Ask for a playtest from **New Game** and name the result you want to check. Tsukuru opens a temporary copy, sends movement and menu inputs, and records which event pages actually ran. It can also check when a portrait appears, when an ambient sound starts and when control returns to the player.

**Reading the result.** `trace_quest` predicts a route using the battle outcome you supply. `live_quest` records the result from MV. If a run stops at a dialogue choice or a facing check, the remaining steps are unverified. Custom battle menus may need manual input.

## Models

| Interface | Configuration |
| --- | --- |
| Chat Completions | DeepSeek, OpenAI, Qwen, GLM, Kimi, MiniMax, OpenRouter and other compatible endpoints |
| Other chat protocols | OpenAI Responses, Anthropic Messages, Google Gemini |
| Local server | A compatible endpoint, by default `http://127.0.0.1:11434/v1/chat/completions` |
| Media and search | Configure vision, image generation, transcription, speech and embeddings separately |

Enter the model ID your provider gives you. Advanced settings include temperature, top-p, output limits and extra JSON fields. [Provider adapters](rma/lib/providers.mjs) · [Media adapters](rma/lib/services.mjs)

The app runs on your PC. The model endpoint you select receives the prompt and relevant project context. The local account encrypts its workspace. Game files, exported files and temporary playtest copies live outside that workspace.

## Skills and plugins

- **Skills** are Markdown files. Start with the [event skill](rma/skills/rm-events/SKILL.md) and give your folder and skill the same name.
- **Plugins** add tools. The [dialogue search plugin](rma/extensions/dialogue) pairs a JSON declaration with a JavaScript entry point. Enabled plugins run local code with access to files and the network.

The interface supports English, Simplified Chinese, Japanese and Korean. Some engine notes, skill instructions and diagnostics are in Chinese.

## Development

~~~powershell
node --test rma/test/*.test.mjs
node continuity-sim.mjs
~~~

The tests use local fixtures. See the [Windows build guide](docs/windows.md) for desktop dependencies and the checks that require a local MV installation.

[Agent loop](rma/lib/turn.mjs) · [Map interactions](rma/lib/spatial.mjs) · [MV playback](rma/lib/playback.mjs) · [Third-party notices](rma/THIRD_PARTY_NOTICES.md)
