<p align="center">
  <a href="README.md">English</a> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp; <strong>日本語</strong> &nbsp;·&nbsp; <a href="README.ko.md">한국어</a>
</p>

<p align="center">
  <img src="rma/resources/Tsukuru.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Tsukuru</h1>
<p align="center"><strong>RPG Maker のゲーム制作アシスタント</strong></p>
<p align="center">
  <a href="https://github.com/minsaiwaka/tsukuru/releases/download/v0.10.1/Tsukuru-0.10.1-windows-x64.exe">Windows x64 版をダウンロード</a> &nbsp;·&nbsp;
  <a href="https://github.com/minsaiwaka/tsukuru/releases/tag/v0.10.1">v0.10.1 Preview</a> &nbsp;·&nbsp;
  <a href="CHANGELOG.ja.md">変更履歴</a> &nbsp;·&nbsp;
  <a href="https://github.com/minsaiwaka/tsukuru/releases/download/v0.10.1/Tsukuru-0.10.1-windows-x64.exe.sha256">SHA-256</a>
</p>

![Fogtown Journal](docs/workspace.png)

## 使い方

1. ローカルアカウントを作成し、復旧コードを保管します。パスワードは 15 文字以上です。
2. 左下のメニューで **English** を選び、プロジェクト名から **Demo project** を開きます。**Project → Newsstand** で売店への経路、**Project checks → Events** で移動先の誤りを確認できます。
3. **Open project** で自分のゲームを開きます。画面は英語と簡体字中国語に対応しています。**Models** で日本語、英語、中国語、韓国語から回答言語を選べます。


## 対応範囲

| エンジン | プロジェクト | 機能 |
| --- | --- | --- |
| MV | `.rpgproject` | マップ、イベント、データベース、素材、プラグイン、戦闘試算、複製での実機テスト |
| MZ | `.rmmzproject` | マップ、イベント、データベース、素材、プラグイン、戦闘試算 |
| VX Ace | `.rvproj2` | RGSS3 データの読み込み、タイルとイベントの編集 |
| XP | `.rxproj` | RGSS データの読み込み、3 層マップの通行検査、タイルとイベントの編集 |

VX、2003、2000 は今後の対応予定です。ACTION GAME MAKER、RPG MAKER U2U、Pixel Game Maker MV / アクションゲームツクールMV は対象外です。

## 制作とテスト

「Project plan」で目標と検査条件を指定します。各行は段階名、必須ツール、任意の JSON 条件で構成します。

```text
マップ 2 の移動先を検査 | review_events | [{"kind":"valid_transfers","mapId":2}]
マップ 2 の経路と二重報酬 | map_layout route_trials explore_event
```

対象マップと最新版の検査結果を照合します。「Drafts & backups」で差分を確認し、書き込み後にエディターで開き直します。「Project notes」では設定の履歴、競合する候補、別名、フィードバック、テスト結果を管理できます。

イベントの選択肢、条件分岐、スイッチ、変数、所持金と再訪時の報酬を追跡します。上限は 8 回の訪問、128 件の経路記録です。MV の実機テストではゲームのスクリプトも動くため、信頼できるプロジェクトを使用してください。

「Battle & economy」では職業、装備、スキル、敵を指定し、10〜3000 回の一対一の戦闘を試算できます。勝率、95% 区間、ターン数、純収入を比較します。属性、ステート、独自プラグインはエディターで確認してください。

## Python 3.12

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -X utf8 rma\server.py --demo
```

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

[ビルド](docs/windows.md) · [テスト結果](docs/validation.md) · [ライセンス](rma/THIRD_PARTY_NOTICES.md)
