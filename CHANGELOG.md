<p align="center">
  <strong>English</strong> &nbsp;·&nbsp; <a href="CHANGELOG.zh-CN.md">简体中文</a> &nbsp;·&nbsp; <a href="CHANGELOG.ja.md">日本語</a> &nbsp;·&nbsp; <a href="CHANGELOG.ko.md">한국어</a>
</p>

# Changelog

[← Tsukuru](README.md)

## 0.10.1 · Preview

- Restored the conversation workspace, collapsible project map and on-demand check panels. Switch between English and Simplified Chinese from the sidebar.
- Added path tables, combat summaries, event selection for multi-route tests and a raw evidence view in task history.
- Match numbered event checks to the requested map and event. Reopen affected stages when a file supporting an acceptance condition changes. Flag common claims of an edit when no draft exists.
- Review different values filed under linked aliases together. Preserve the earlier source and revision.
- Read MV variables beyond #300 and active switches beyond the previous limit. Match MV and MZ remainder signs and currency and item limits in event analysis.

[User guide](docs/guide.md) · [Test results](docs/validation.md)

## 0.10.0 · Preview

- Rewrote project I/O, agent tools, storage, task checks and the desktop in Python. Windows x64 uses a single PySide6 executable. Only in-game bridges use JavaScript or Ruby.
- Bound stage acceptance to actual results, maps and revisions. Added checked writes, per-project fact history, conflict review, synonyms and retrieval of feedback and playtest observations.
- Added bounded event-state exploration, branch traces, cycle detection, repeat reward checks, alternative routes and layout and pacing reports.
- Added seeded MV/MZ duel trials with win intervals, turn percentiles and purchase estimates. MV tests launch independent copies, retry failed runs and check game state.
- The new desktop has a Simplified Chinese interface. The former browser UI, web extensions and media generation panel remain in v0.9.0. Finish outstanding tasks there before upgrading. See [test coverage](docs/validation.md).

## 0.9.0

**Preview · 2026-12-23** · [Windows x64 and source](https://github.com/minsaiwaka/tsukuru/releases/tag/v0.9.0)

### Production
- Load an editable workflow for each editor, from the brief and prototype through maps, story, progression, combat, assets, testing and release.
- Run project checks offline. Export JSON, send a report to chat or trace a route directly from an event search result.
- Browse 22 engine topics with examples, manuals and tutorials.

### Checks and recall
- Detect shadowed event pages, risky autoruns, passage errors and invalid transfers. Compare class curves and purchases. New map risks pause automatic delivery.
- Filter task recall by project, delivery state and object changes. Combine keyword and optional vector rankings in project notes.

### Runtime
- Python runs the local service, sessions, model requests, task scheduling and MCP. Node.js handles engine tools and plugins.
- The Windows build bundles both runtimes. Media conversion uses a local FFmpeg installation.
- Choose a high local port to avoid browser restrictions on lower ports.

## 0.8.0

Tsukuru can now create, save and reopen projects in the Windows editions of RPG Maker XP and VX Ace. It can edit map tiles and events, then launch a test copy with **F12**.

Both editors passed the NPC dialogue check. In VX Ace, the agent also corrected the impassable starting terrain. The packaged Windows app repeated both playtests. [Verification details](docs/rgss.md#verified-in-080)

## 0.7.0

**Preview · 2026-12-17**

### Projects and maps

- Create a blank MV project from the local `NewData` template. Set the party, starting tile and maps before adding events.
- Inspect tiles by layer. See which flag controls passage, whether the next tile accepts entry and which event a button press would start across a counter.
- Lay out rooms on unpainted MV maps. The room tool groups matching tiles into objects, reserves transfer destinations and reports objects it skipped.
- Replace a character sheet on matching event pages without filling in pages where the character disappears.

### Playtesting

- Launch a temporary copy from the MV editor. Follow a quest across maps, choose dialogue options and compare the active event page, variables and gold after each interaction.
- Check the order of fades, portraits, ambient sounds and the return of player control. The playtest report keeps the checks that ran.
- Write `plugins.js` in the format expected by the MV editor. The playtest bridge now reads facing direction after a movement attempt, including when a blocked step turns the player in place.

### Interface

- Start in English on a new account. The built-in project title, both maps and the original event names follow the language selector. Names in your own games stay as written.
- Switch between English, Simplified Chinese, Japanese and Korean in the README and changelog.

### Known issues

The latest full quest run on the furnished map stopped during interaction checks. The earlier route passed on a simpler layout. The updated facing check still needs a complete MV run. Custom battle menus and some scripted movement may require manual play.

We tested the editor and runtime with RPG Maker MV 1.6.1 on Windows. MZ tests covered project files only.

## 0.6.0

Project plans now span sessions. Each stage can require specific tool results. Resuming a task checks whether its target event, database row or file changed in the editor. Added cross-map route checks, battle quests, dialogue revisions and checks for missing assets.

## 0.5.1

Added the Windows desktop build, optional launch at sign-in, DPI-aware icons, file attachments and web research. Introduced four-direction character sheets and project-level permission controls.

## 0.5.0

Added local accounts with separate encrypted `work` and `output` folders, avatars and recovery codes. Optional sign-in tickets expire after seven days. Model settings gained sampling controls, output limits and extra JSON fields.

## 0.4.0

Added separate adapters for vision, images, transcription, speech and embeddings. Project notes gained semantic search. Scene drafts can combine pictures, spoken dialogue and text.

## 0.3.0

Added project notes with folders and backlinks, more model providers, localized UI and MV runtime traces. Separated the model loop, job state and context handling.

## 0.2.0

The local browser app could open MV and MZ projects, inspect events, stage changes, track model usage and connect to a local MV playtest.
