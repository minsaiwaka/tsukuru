[English](README.md)　·　[简体中文](README.zh-CN.md)　·　**日本語**　·　[한국어](README.ko.md)

# Tsukuru

RPG Maker 向けの制作支援ツールです。企画からイベントの編集、マップの通行検査、戦闘バランスの調整、テストプレイまで、プロジェクトごとに作業を記録します。

**[Windows x64 プレビュー版](https://github.com/minsaiwaka/tsukuru/releases/download/v0.10.0/Tsukuru-0.10.0-windows-x64.exe)** · [SHA-256](https://github.com/minsaiwaka/tsukuru/releases/download/v0.10.0/Tsukuru-0.10.0-windows-x64.exe.sha256) · [変更履歴](CHANGELOG.ja.md)

![マップと経路](docs/route.png)

## 使い方

1. ローカルアカウントを作成し、復旧コードを保管します。パスワードは 15 文字以上です。
2. 「示例」でサンプルを開きます。マップ 1 のイベント 2 は存在しないマップ 9 に移動するため、検査で検出されます。イベント 1 を選び「交互路线」を実行すると、売店までの経路を比較できます。
3. 「打开工程」でプロジェクトを開きます。「模型设置」でモデルと回答言語を選択します。画面は簡体字中国語、回答は日本語、英語、中国語、韓国語に対応しています。マップの検査、メモ、戦闘試算はオフラインで利用できます。

## 対応範囲

| エンジン | プロジェクト | 機能 |
| --- | --- | --- |
| MV | `.rpgproject` | マップ、イベント、データベース、素材、プラグイン、戦闘試算、複製での実機テスト |
| MZ | `.rmmzproject` | マップ、イベント、データベース、素材、プラグイン、戦闘試算 |
| VX Ace | `.rvproj2` | RGSS3 データの読み込み、タイルとイベントの編集 |
| XP | `.rxproj` | RGSS データの読み込み、3 層マップの通行検査、タイルとイベントの編集 |

VX、2003、2000 は今後の対応予定です。ACTION GAME MAKER、RPG MAKER U2U、Pixel Game Maker MV / アクションゲームツクールMV は対象外です。

## 制作とテスト

「制作计划」で目標と検査条件を指定します。各行は段階名、必須ツール、任意の JSON 条件で構成します。

```text
マップ 2 の移動先を検査 | review_events | [{"kind":"valid_transfers","mapId":2}]
マップ 2 の経路と二重報酬 | map_layout route_trials explore_event
```

対象マップと最新版の検査結果を照合します。「草稿与备份」で差分を確認し、書き込み後にエディターで開き直します。「项目记忆」では設定の履歴、競合する候補、別名、フィードバック、テスト結果を管理できます。

イベントの選択肢、条件分岐、スイッチ、変数、所持金と再訪時の報酬を追跡します。上限は 8 回の訪問、128 件の経路記録です。MV の実機テストではゲームのスクリプトも動くため、信頼できるプロジェクトを使用してください。

「战斗与经济」では職業、装備、スキル、敵を指定し、10〜3000 回の一対一の戦闘を試算できます。勝率、95% 区間、ターン数、純収入を比較します。属性、ステート、独自プラグインはエディターで確認してください。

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
