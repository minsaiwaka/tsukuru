<p align="center">
  <a href="README.md">English</a> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp; <strong>日本語</strong> &nbsp;·&nbsp; <a href="README.ko.md">한국어</a>
</p>

<p align="center">
  <img src="rma/web/Tsukuru.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Tsukuru</h1>
<p align="center"><strong>RPGツクール向けのAIエージェント</strong><br>
Windows 版の RPGツクールMV、VX Ace、XP で動作を確認しました。</p>
<p align="center">
  <a href="#クイックスタート">クイックスタート</a> ·
  <a href="#動作確認の範囲">動作確認の範囲</a> ·
  <a href="#モデル設定">モデル設定</a> ·
  <a href="docs/windows.md">Windows版のビルド</a> ·
  <a href="CHANGELOG.ja.md">更新履歴</a>
</p>

窓口の前で決定キーを押しても、係員が反応しない。スイッチで別のイベントページに切り替わったのか。カウンター属性を付け忘れたのか。そもそも、話しかけられるマスに立てるのか。

Tsukuru はプロジェクトのマップ、タイルの通行設定、イベントページを読み取ります。起動条件を調べて修正案を作り、MV ではゲームのコピーで実際に歩いて確かめられます。

![内蔵デモのマップとイベント一覧](docs/workspace.png)

**0.8.0 プレビュー** XP と VX Ace のエディターでプロジェクトを作成し、テストプレイで会話を確認できます。 [変更点と既知の問題](CHANGELOG.ja.md#080)

## クイックスタート

Windows x64 と [Node.js 24 以降](https://nodejs.org/) が必要です。ブラウザー版は npm パッケージの追加なしで起動できます。

~~~powershell
git clone https://github.com/minsaiwaka/tsukuru.git
cd tsukuru
node .\rma\server.mjs --demo
~~~

1. ローカルアカウントを作成し、復旧コードを保管します。言語はサイドバーで変更できます。
2. **Ctrl+,** で「モデル設定」を開き、プロバイダー、モデル ID、API キーを設定します。プロジェクトの操作にはツール呼び出しに対応したモデルが必要です。
3. プロジェクト欄で「マス詳細」を選んでマップをクリックします。デモで次の依頼を試せます。

> マップ 1 の (9, 12) から新聞売り場 (7, 7) に話しかけられる位置までの道順を調べて。最後にどちらを向けばよいかも教えて。マップは変更しないで。

デモの閲覧にはツクールもモデル接続も不要です。終了するにはターミナルで **Ctrl+C** を押します。

自分のゲームを使う場合は「プロジェクトを開く」から `.rxproj`, `.rvproj2`, `.rpgproject` または `.rmmzproject` を選びます。標準設定では変更案を確認してから書き込みます。フルアクセスを許可すると、現在のプロジェクトへの変更を自動で適用できます。

## 依頼の例

| 作業 | 依頼 |
| --- | --- |
| マップ | 南口の下のマスを通れない理由を調べて。移動先の着地点も確認して。 |
| イベント | 部屋に入り直すと宝箱の中身が復活する。セルフスイッチと有効なページを調べて。 |
| 会話 | 古い駅名が出てくる台詞を探して。名前と色の制御文字は残して。 |
| キャラクター | 配達員の歩行グラフィックを既存のキャラと同じコマサイズで、4方向分作って。 |
| 戦闘 | 回復役はレベル 8 で回復スキルを覚え、今の装備で使える？ |
| 報酬 | 依頼の達成後に依頼人と 2 回話し、それぞれの所持金を比べて。 |

複数回に分けて進める場合は「制作計画」に 1 行ずつ工程を書きます。`|` の右側に検証用のツール名を指定できます。

~~~text
スイッチ 12 を参照するイベントを探す | references
開門後の経路を確認する | trace_quest
MV エディターからテストプレイする | live_quest
~~~

プロジェクトノートにはフォルダー、リンク、バックリンク、Markdown 書き出し機能があります。タスク履歴にはツールの結果とプロバイダーが返したトークン数が残ります。

## 動作確認の範囲

| RPG Maker | 動作確認 |
| --- | --- |
| MV 1.6.1 | テストプレイ済み |
| VX Ace | テストプレイ済み |
| XP | テストプレイ済み |
| MZ | プロジェクトの読み書きのみ |

[XP・VX Ace の使い方](docs/rgss.md)

### MVでのテストプレイ

ツクールで編集中の内容を保存してください。Steam 版では先に Steam を起動します。MV が見つからない場合は `RMA_MV_HOME` に `RPGMV.exe` があるフォルダーを指定してから起動します。

「ニューゲームから」と明記し、確認したい結果を伝えます。Tsukuru は一時コピーで移動やメニュー操作を行い、実行されたイベントページを記録します。立ち絵の表示、環境音の開始、操作が戻るタイミングも確認できます。

`trace_quest` は指定した戦闘結果を前提に経路を予測します。`live_quest` は MV で実際に起きたことを記録します。選択肢や向きの確認で止まった場合、それ以降は未検証です。独自の戦闘メニューでは手動操作が必要な場合があります。

## モデル設定

| 接続方式 | 設定 |
| --- | --- |
| Chat Completions | DeepSeek、OpenAI、Qwen、GLM、Kimi、MiniMax、OpenRouter など |
| その他 | OpenAI Responses、Anthropic Messages、Google Gemini |
| ローカル | 既定値は `http://127.0.0.1:11434/v1/chat/completions` |
| メディアと検索 | 画像認識、画像生成、文字起こし、音声合成、埋め込みを個別に設定 |

詳細設定で temperature、top-p、出力上限、追加の JSON 項目を指定できます。[会話](rma/lib/providers.mjs) · [メディア](rma/lib/services.mjs)

アプリは PC 上で動作します。依頼文と関連するプロジェクト情報は選んだモデルの接続先に送られます。ゲーム本体、書き出したファイル、一時コピーはローカルアカウントの暗号化領域の外にあります。

## スキルとプラグイン

- [イベント用スキル](rma/skills/rm-events/SKILL.md)を参考に Markdown で記述し、スキル名と同じ名前のフォルダーに置きます。
- [台詞検索プラグイン](rma/extensions/dialogue) は JSON の定義と JavaScript の実装で構成されています。有効なプラグインはファイルやネットワークにアクセスできます。

画面は英語、簡体字中国語、日本語、韓国語に対応しています。資料、スキル、診断メッセージの一部は中国語です。

## 開発

~~~powershell
node --test rma/test/*.test.mjs
node continuity-sim.mjs
~~~

[Windows 版のビルド手順](docs/windows.md)には依存ファイルと MV が必要なテストを記載しています。

[実行ループ](rma/lib/turn.mjs) · [マップ判定](rma/lib/spatial.mjs) · [テストプレイ](rma/lib/playback.mjs) · [第三者ライセンス](rma/THIRD_PARTY_NOTICES.md)
