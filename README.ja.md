<p align="center">
  <a href="README.md">English</a> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp; <strong>日本語</strong> &nbsp;·&nbsp; <a href="README.ko.md">한국어</a>
</p>

<p align="center">
  <img src="rma/web/Tsukuru.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Tsukuru</h1>
<p align="center"><strong>RPG ツクールの企画・制作を支援するエージェント</strong></p>

[Windows x64 版](https://github.com/minsaiwaka/tsukuru/releases/download/v0.9.0/Tsukuru-0.9.0-windows-x64.exe) · [0.9.0 プレビュー](https://github.com/minsaiwaka/tsukuru/releases/tag/v0.9.0) · [更新履歴](CHANGELOG.ja.md) · [ビルド手順](docs/windows.md) · [旧版 0.7.0](https://github.com/minsaiwaka/tsukuru/releases/tag/v0.7.0)

Tsukuru はマップ、イベントページ、タイルセット、データベースを読み取り、企画からテストプレイまでを支援します。変更は下書きで確認し、プロジェクトに反映するか、別の場所に書き出せます。

![マップとイベントを表示した作業画面](docs/workspace.png)

## はじめに

1. Windows x64 版を起動します。Python と Node.js を同梱し、画面の表示に Microsoft Edge WebView2 を使います。
2. ローカルアカウントを作成し、復旧コードを保存します。左下の言語メニューで日本語を選びます。
3. 「プロジェクト点検」から「経路」を開き、マップ 1 のイベント 1 を選んで実行します。
4. **Ctrl+,** でモデルの設定を開き、サービス、モデル ID、API キーを指定します。編集にはツール呼び出しに対応したモデルを使います。
5. **Ctrl+O** でプロジェクトを開きます。書き込む前にツクール側の変更を保存します。

デモ、点検、制作計画のひな形、エンジン資料はオフラインで利用できます。

## 対応作品

| エディター | ファイル | 制作機能 | テストプレイ |
| --- | --- | --- | --- |
| XP | `.rxproj` | 新規作成、タイル、イベント、会話 | F12 で開始位置と NPC の会話を確認 |
| VX Ace | `.rvproj2` | 新規作成、タイル、イベント、会話 | F12 で開始位置と NPC の会話を確認 |
| MV | `.rpgproject` | 新規作成、マップ、イベント、データベース、素材、プラグイン | 複製上での移動、メニュー操作、クエストの記録 |
| MZ | `.rmmzproject` | マップ、イベント、データベース、静的検査 | エディターで手動実行 |

**今後の対応予定**　RPG Maker VX、RPG Maker 2003、RPG Maker 2000

**対象外**　ACTION GAME MAKER、RPG MAKER U2U、Pixel Game Maker MV／アクションゲームツクールMV

## 制作計画

「制作計画」で「制作工程を読み込む」を選びます。MV と MZ は 12 工程、XP と VX Ace は 8 工程です。既存の MV、XP、VX Ace プロジェクトにはテストプレイを追加できます。各行の `|` の後に検証用のツールをカンマで区切って指定します。

~~~text
終電に間に合う条件と失敗時の再開地点を決める | draft_document
切符売り場の入口とカウンターを点検する | review_layers, inspect_cell
購入前後の会話を作成してページ条件を確認する | draft_event, review_events
購入後にもう一度話しかけ、二重請求がないか確認する | trace_quest
~~~

最初に遊びの流れ、登場人物、分岐、結末を決めます。試作マップで開始位置と出口を確認し、イベント、会話、職業の成長、戦闘、報酬を調整します。公開前に歩行画像、音声の参照、メニュー、セーブ、プラグインの順序を点検します。

実行中に指示を追加したり、一時停止したりできます。外部で変更された工程は「要確認」に切り替わります。

## プロジェクト点検

- **点検・検索・参照**　素材やイベントの問題を一覧にし、台詞、選択肢、注釈、データベース名を検索します。スイッチや変数の ID から使用箇所を追えます。
- **イベント**　後のページに隠れた条件、自動実行のループ、ウェイトのない並列処理、移動先の範囲を確認します。
- **レイヤー**　タイル、通行設定、影、リージョン、開始位置から歩ける範囲を調べます。
- **経路**　デモでは (9, 12) から上に 5 歩、左に 1 歩進みます。(8, 7) で左を向き、決定すると新聞売り場の会話が始まります。
- **数値**　MV と MZ で職業の能力値 8 項目を比較します。敵 ID と価格を指定すると、撃破に必要な攻撃回数と購入までの戦闘数を試算します。基本式は `max(0, 攻撃力 × 4 − 防御力 × 2)` です。装備、特徴、スキル、会心は戦闘テストで確認します。

結果は JSON に書き出すか、会話に追加できます。

![新聞売り場までの経路](docs/route.png)

## 記憶と下書き

プロジェクトの規則に命名や予約済みの変数を、制作計画の「長期設定」に人物や物語の決定事項を保存します。Markdown ノートではタグ、被リンク、任意のベクトル検索を使えます。

履歴はプロジェクトごとに検索します。変更を含む作業は書き込み後に参照対象となり、取り消しや破棄をしたものは除かれます。対象が変わると再読を促します。

標準権限では差分を確認してから取り消し、書き出し、書き込みを選べます。自動反映時もマップに新しい問題があれば下書きに残ります。元ファイルは反映履歴の `before` に保存されます。

## テストプレイとモデル

MV の自動検出に失敗したら `RMA_MV_HOME` に `RPGMV.exe` のあるフォルダーを指定します。Steam 版は先に Steam を起動します。`trace_quest` は指定状態からの経路を推定し、`live_quest` は MV の複製でイベント、変数、報酬、停止位置を記録します。[XP・VX Ace の設定](docs/rgss.md) · [公式資料と制作例](docs/design.md)

Chat Completions、OpenAI Responses、Anthropic Messages、Google Gemini に対応しています。画像、文字起こし、音声、埋め込みは個別に設定します。変換には FFmpeg を PATH に追加するか `TSUKURU_FFMPEG` に実行ファイルを指定します。

ローカルアカウントは作業領域とモデル設定を暗号化します。モデルの使用時に指示と関連するプロジェクト情報が選択先に送られます。パスワードの再設定には、終了後に `%LOCALAPPDATA%\Tsukuru\config\reset.cmd` を実行して復旧コードを入力します。

## ソースから起動

Windows x64、Python 3.11 以降。依存パッケージに Node.js 24 を含みます。

~~~powershell
git clone https://github.com/minsaiwaka/tsukuru.git
cd tsukuru
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe .\rma\server.py --demo
~~~

`--demo` をプロジェクトのファイルかフォルダーに置き換えます。終了は **Ctrl+C** です。

### コマンドラインと MCP

点検、検索、イベント、レイヤー、経路、参照、職業の成長、制作計画の順です。最後のコマンドは標準入出力で MCP サーバーを起動します。作業ディレクトリはリポジトリのルートです。

~~~powershell
$python = ".\.venv\Scripts\python.exe"
$game = "D:\Games\MyProject\Game.rpgproject"
& $python rma/server.py $game --audit
& $python rma/server.py $game --search "駅前"
& $python rma/server.py $game --events 1
& $python rma/server.py $game --layers 1
& $python rma/server.py $game --route 1 2
& $python rma/server.py $game --refs switch 12
& $python rma/server.py $game --growth 1
& $python rma/server.py $game --plan
& $python rma/server.py $game --mcp
~~~

**ショートカット**　Ctrl+K 検索 · Ctrl+N 新規作業 · Ctrl+O 開く · Ctrl+J プロジェクト · Ctrl+B サイドバー · Ctrl+, モデル

[ビルドとテスト](docs/windows.md) · [プラグイン例](rma/extensions/dialogue) · [ライセンス情報](rma/THIRD_PARTY_NOTICES.md)
