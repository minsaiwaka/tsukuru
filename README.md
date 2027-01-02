<p align="center">
  <img src="rma/resources/Tsukuru.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Tsukuru</h1>
<p align="center"><strong>A game design and development agent for RPG Maker</strong></p>

<p align="center">
  <img src="https://img.shields.io/badge/English-952f32?style=plastic" alt="English">
  <a href="README.zh-CN.md"><img src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-292f36?style=plastic" alt="简体中文"></a>
  <a href="README.ja.md"><img src="https://img.shields.io/badge/%E6%97%A5%E6%9C%AC%E8%AA%9E-292f36?style=plastic" alt="日本語"></a>
  <a href="README.ko.md"><img src="https://img.shields.io/badge/%ED%95%9C%EA%B5%AD%EC%96%B4-292f36?style=plastic" alt="한국어"></a>
</p>

<p align="center">
  <a href="https://github.com/minsaiwaka/Tsukuru/releases/latest"><img src="https://img.shields.io/badge/Download-a33236?style=plastic" alt="Download"></a>
  <a href="docs/guide.md"><img src="https://img.shields.io/badge/Docs-292f36?style=plastic&amp;logo=readthedocs&amp;logoColor=white" alt="Docs"></a>
  <a href="https://github.com/minsaiwaka/Tsukuru/issues"><img src="https://img.shields.io/badge/Issues-292f36?style=plastic" alt="Issues"></a>
  <a href="https://github.com/minsaiwaka/Tsukuru/discussions"><img src="https://img.shields.io/badge/Discussions-292f36?style=plastic&amp;logo=github&amp;logoColor=white" alt="Discussions"></a>
  <a href="https://github.com/minsaiwaka/Tsukuru/stargazers"><img src="https://img.shields.io/github/stars/minsaiwaka/Tsukuru?style=plastic&amp;label=Stars&amp;labelColor=292f36&amp;color=535de2" alt="Stars"></a>
  <a href="https://github.com/minsaiwaka/Tsukuru/graphs/contributors"><img src="https://img.shields.io/github/contributors/minsaiwaka/Tsukuru?style=plastic&amp;label=Contributors&amp;labelColor=292f36&amp;color=444c56" alt="Contributors"></a>
</p>

<p align="center">
  <a href="https://github.com/minsaiwaka/tsukuru/releases/download/v1.0.3/Tsukuru-1.0.3-windows-x64.zip"><strong>Windows x64 (ZIP)</strong></a> &nbsp;·&nbsp;
  <a href="https://github.com/minsaiwaka/tsukuru/releases/download/v1.0.3/Tsukuru-1.0.3-windows-x64.exe">Standalone EXE</a> &nbsp;·&nbsp;
  <a href="https://github.com/minsaiwaka/tsukuru/releases/tag/v1.0.3">v1.0.3</a> &nbsp;·&nbsp;
  <a href="CHANGELOG.md">Changelog</a><br>
  SHA-256 &nbsp; <a href="https://github.com/minsaiwaka/tsukuru/releases/download/v1.0.3/Tsukuru-1.0.3-windows-x64.zip.sha256">ZIP</a> &nbsp;·&nbsp;
  <a href="https://github.com/minsaiwaka/tsukuru/releases/download/v1.0.3/Tsukuru-1.0.3-windows-x64.exe.sha256">EXE</a>
</p>

## The Last Fare

*Twelve years ago, the last ferry sank with my sister on board. Tonight, it came back.*

https://github.com/user-attachments/assets/3d2f8eed-e95a-48a1-9bce-27cf57f8618a

**0:02** Start a new project · **0:30** Playtest · [Download video (56 s, 900p MP4)](https://github.com/minsaiwaka/Tsukuru/releases/download/v1.0.3/The-Last-Fare.mp4)

For this short visual novel, I used Tsukuru to link story notes, revise Mina’s dialogue, lay out the title screen and check the project. A custom MV plugin lets you investigate the ticket office. What you do before ringing the bell determines which of three endings you get.

<table>
  <tr>
    <th width="50%">Tsukuru</th>
    <th width="50%">RPG Maker MV</th>
  </tr>
  <tr>
    <td><img src="docs/the-last-fare/dialogue.png" width="640" alt="Reviewing the change to Mina’s line"></td>
    <td><img src="docs/the-last-fare/mina.webp" width="640" alt="Mina offers the last ticket with the revised line"></td>
  </tr>
  <tr>
    <td><img src="docs/the-last-fare/design.png" width="640" alt="Positioning the Start button in the title screen designer"></td>
    <td><img src="docs/the-last-fare/title.webp" width="640" alt="The finished title screen at Kiri Pier"></td>
  </tr>
</table>

---

Trace a quest through your maps and event pages, from the first conversation to the reward. Check what happens when the player comes back. Tsukuru keeps edits in a draft so you can review the diff before writing to your project.

![Fogtown Journal with the map and event list open](docs/workspace.png)

## Try the demo

For offline image recognition, extract the ZIP and keep `TsukuruVision` beside the EXE. The ZIP also includes a sample UI design, `Cape-Letters.tsui`.

Create a local account with a password of at least 15 characters and save the recovery code. Select **English** at the bottom of the sidebar. Click the project name and choose **Demo project** to open *Fogtown Journal*.

| In the demo | What to look for |
| --- | --- |
| Ask “How do I get to the Newsstand?” | The local assistant shows the shortest route, coordinates and map actions. |
| Ask “What does it say?” | The follow-up uses the same event and quotes the original dialogue. |
| **Create NPC** | Pick a tile, enter first and return-visit messages and review the draft. |
| **Project → Newsstand** | Three routes lead from the starting tile to the counter. The shortest takes six steps. |
| **Project checks → Transfers** | Select the Old Signpost, change missing map #009 to Clinic Lobby, pick (8, 8) and add the change to a draft. The next check flags the missing return path. |
| **Studio → Battle & economy** | A level 5 Apprentice wins 298 of 500 trials against the Mistwood Guard with seed 42. |

[Check a transfer](docs/transfers.png) · [See the paths](docs/route.png) · [See the battle results](docs/battle.png)

## Work on your game

Choose **Open project** and select the RPG Maker project file. The local assistant supports project questions, dialogue edits and NPC drafts offline. For open-ended tasks, open **Models** and configure a local or hosted model with tool calling.

> Check whether the ticket seller can charge the player twice. Trace the purchase, cancellation and return visit. Show me the event pages before changing anything.

Use **Project plan** to define stages and checks. **Project notes** keeps rules, alternate names and past decisions together. Open **Drafts & backups** from the project menu to inspect the diff, save a copy or apply changes.

For MV and MZ, [Studio → Sprite Forge](docs/guide.md#optional-sprite-forge) lets you preview a walk cycle or import Agent Sprite Forge frames.

## Engine coverage

| Project | Features |
| --- | --- |
| MV · `.rpgproject` | Map, event and database edits, asset and plugin checks, battle simulation, new projects and live tests on copies |
| MZ · `.rmmzproject` | Map, event and database edits, asset and plugin checks, battle simulation |
| VX Ace · `.rvproj2` | RGSS3 data reader, map and event checks, tile and event edits |
| XP · `.rxproj` | RGSS data reader, three-layer passability, tile and event edits |

XP and VX Ace project creation and F12 tests require the corresponding Windows editor. [RGSS coverage](docs/rgss.md)

**Planned**　RPG Maker VX, 2003 and 2000

**Unsupported**　ACTION GAME MAKER, RPG MAKER U2U and Pixel Game Maker MV / アクションゲームツクールMV

## Documentation

[User guide](docs/guide.md) · [Python and MCP](docs/guide.md#python-312) · [Windows build](docs/windows.md) · [Project checks](docs/validation.md) · [Third-party notices](rma/THIRD_PARTY_NOTICES.md)

## Feedback and discussion

Found a bug? [Open an issue](https://github.com/minsaiwaka/Tsukuru/issues) with your RPG Maker version, the steps you took and what happened. For questions, feature ideas or a look at the game you're making, head to [Discussions](https://github.com/minsaiwaka/Tsukuru/discussions).

If Tsukuru saved you some time, a **Star⭐** is always appreciated.
