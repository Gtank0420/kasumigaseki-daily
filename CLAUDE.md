# Kasumigaseki Daily

総務省 総合職技術系 (情報通信行政) の入省予定者が、毎朝読むべきニュースを読むための個人用ニュースアプリ。

- 毎朝、Claude Code の定期タスクがニュースを調べて選び、要約と解説を JSON で書き出してこのリポジトリにコミットする
- 毎週月曜、別の定期タスクが前の週の記事から選択式のクイズを作ってコミットする
- GitHub Pages (main ブランチの `/docs`) が JSON を読み込んで表示する
- 読んだ記事にチェックを付けると経験値がたまり、総合レベルと分野別レベルが上がる

## 最初に読むファイル

| ファイル | 内容 |
| --- | --- |
| `design/architecture.md` | 全体構成、ディレクトリ、画面、既読データの保存 |
| `design/data-schema.md` | JSON の形式 (日次ファイル、索引、履歴、分野マスタ) |
| `design/gamification.md` | 経験値、レベル、称号、連続日数の計算方法 |
| `design/roadmap.md` | 開発の段階と各段階の完了条件 |
| `config/selection-criteria.md` | ニュースの選定基準と解説の観点 (利用者が書いたもの) |
| `config/sources.md` | 参照する情報源の URL とドメイン |
| `prompts/daily-routine.md` | 毎朝の定期タスクが従う手順 |
| `prompts/weekly-quiz.md` | 毎週のクイズを作る定期タスクが従う手順 |

## ディレクトリ

```
CLAUDE.md
README.md
config/      選定基準と情報源 (ニュース生成の入力)
design/      設計書
prompts/     定期タスクの手順
scripts/     データ検証などの補助スクリプト (Node.js)
tests/       計算部分のテスト (node --test)
docs/        GitHub Pages で公開するサイト本体
  index.html
  manifest.webmanifest  ホーム画面に追加したときの設定
  assets/    CSS と JavaScript
  icons/     ファビコンとホーム画面のアイコン (scripts/make-icons.mjs で作る)
  data/      本番のデータ: fields.json, index.json, history.json, daily/YYYY-MM-DD.json, quiz/
  data-sample/  画面確認用のサンプルデータ (data/ と同じ構成)
```

`docs/` の中身はすべて公開される。公開して困るものは置かない。

## 技術方針

- ビルド工程を持たない静的サイトにする。素の HTML、CSS、JavaScript (ES Modules) で書く
- 外部ライブラリや CDN は使わない。グラフも SVG を自前で描く
- スマホでの表示を最優先にする。ライトモードとダークモードの両方に対応する
- 画面の切り替えはハッシュルーティング (`#/news/all` など) で行う
- 既読データはブラウザの localStorage に保存する。キーと形式は `design/architecture.md` に従う
- `docs/.nojekyll` を置き、Jekyll の処理を止める

ローカルでの確認:

```
python3 -m http.server 8000 -d docs
```

サンプルデータで確認するときは `http://localhost:8000/?sample=1` を開く。テストは `node --test` で実行する (`tests/` の `*.test.mjs` を自動で探す) 。

## データのルール

- JSON の形式は `design/data-schema.md` に従う。形式を変えるときは、先に設計書を更新し、`schema_version` を上げる
- 分野 ID は `docs/data/fields.json` にあるものだけを使う。一度使った分野 ID は変えない。過去の日次ファイルと索引がこの ID を使っているため
- 記事 ID は `YYYY-MM-DD-NN` (NN は 01 から始まる2桁の連番) 。一度公開した ID は変えない。既読データがこの ID に紐づいているため
- クイズのセット ID (`YYYY-Www`) と問題 ID (`YYYY-Www-NN`) も、一度公開したら変えない。クイズの回答がこの ID に紐づいているため
- 公開した記事を直すときは、ID を変えず、`design/data-schema.md` の「訂正」に従う
- `docs/data/` には本番のデータだけを置く。画面確認用のデータは `docs/data-sample/` に置く
- 日付はすべて日本時間 (Asia/Tokyo) で扱う

## 文章のルール

- 日本語で書く。文体は「です・ます」ではなく「である」調に統一する
- 括弧は全角の（）ではなく半角の () を使い、括弧の前後に半角スペースを入れる。括弧の中には半角スペースを入れない。例: 電波法 (昭和25年法律第131号) の改正
- 記事の本文は転載しない。要約と解説は自分の言葉で書き、元記事へのリンクを付ける。引用が必要な場合は1文以内にとどめ、出典を明示する
- 確認できなかった事実は書かない。推測を書く場合は推測だと分かるように書く
- 読めなかった情報源 (有料記事など) は、`sources[].access` に `unavailable` または `partial` と記録する

## 作業のルール

- `config/selection-criteria.md` は利用者が書いた基準である。明示的に頼まれない限り内容を変えない
- 機能は小さく分けて作り、1機能ごとに動作を確認してからコミットする
- `docs/assets/` のファイルを変えたら、コミットの前に `node scripts/stamp-assets.mjs` を実行する。`index.html` に書いた URL のハッシュを更新するためで、忘れると `node --test` が失敗する
- コミットメッセージは日本語でよい。ニュース生成のコミットは `news: YYYY-MM-DD`、クイズ生成のコミットは `quiz: YYYY-Www` とする
- 定期タスクは main ブランチに直接コミットしてプッシュする
