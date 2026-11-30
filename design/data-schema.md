# データ形式

すべて UTF-8 の JSON。日付は日本時間の `YYYY-MM-DD`、日時は `+09:00` 付きの ISO 8601 で書く。現在の `schema_version` は 2。`fields.json`、`index.json`、`history.json`、日次ファイルのすべてに同じ値を書く。クイズのファイルは別に数える (「9. クイズ」を参照) 。

本番のデータは `docs/data/`、画面確認用のサンプルデータは `docs/data-sample/` に置き、どちらも同じ形式で書く。

## 1. 日次ファイル `docs/data/daily/YYYY-MM-DD.json`

```json
{
  "schema_version": 2,
  "date": "2026-11-30",
  "generated_at": "2026-11-30T06:24:51+09:00",
  "updated_at": null,
  "headline": "今日の総括を2〜3文で書く。",
  "articles": [ /* 記事。区分① → 区分② の順 */ ],
  "weekly_materials": [ /* 今週読むべき資料。ない日は空配列 */ ],
  "notes": "生成時の注意。読めなかった主要な情報源などを書く。なければ空文字"
}
```

`updated_at` は訂正した日時。訂正していなければ `null` にする (「6. 訂正」を参照) 。

### 記事 (articles の要素)

| 項目 | 型 | 必須 | 内容 |
| --- | --- | --- | --- |
| `id` | string | ○ | `YYYY-MM-DD-NN`。NN は 01 からの連番 |
| `division` | `"ict"` \| `"gov"` | ○ | 区分①は `ict`、区分②は `gov` |
| `field` | string | ○ | `fields.json` の分野 ID |
| `title` | string | ○ | 記事の見出し。報道の見出しを写さず、内容が分かるよう自分で付ける |
| `why_important` | string | ○ | なぜ重要かを一言で (40字程度) |
| `summary` | string | ○ | 要約 (3〜5文) |
| `explainer` | object | ○ | 解説。下の表を参照 |
| `terms` | array | | 用語解説。`{ "term": "", "description": "" }` |
| `sources` | array | ○ | 出典。1件以上。下の表を参照 |
| `follow_up_of` | string \| null | | 続報の場合、前回の記事 ID |
| `read_minutes` | number | ○ | 読了の目安 (分) |
| `corrections` | array | | 訂正の記録。`{ "at": "<日時>", "note": "何をどう直したか" }` |

### 解説 (explainer)

区分①②とも、下の表のキーはすべて書く。書かない項目は `null` にする (キーを省かない) 。

- 区分①はすべての項目を検討して埋める。該当しない項目だけを `null` にする
- 区分②は `background`、`points`、`next` を必須とし (`null` にしない) 、ほかは必要なときだけ値を入れる

画面では `null`、空文字、空配列の項目を表示しない。

| 項目 | 型 | 内容 |
| --- | --- | --- |
| `background` | string | 背景・経緯 |
| `points` | string[] | 論点 (2〜4個) |
| `policy_stage` | object \| null | 政策の段階。`{ "stage": "<下の値>", "note": "" }` |
| `legal_basis` | object \| null | 法令の階層。`{ "levels": ["<下の値>"], "laws": ["電波法 第26条"], "note": "" }` 。法令に直接関わらない場合は `null` |
| `jurisdiction` | string \| null | 所管と役割分担 |
| `stakeholders` | array \| null | 利害関係者。`{ "name": "", "position": "" }` |
| `tech_view` | string \| null | 技術系職員の視点 (技術的な実現可能性・課題と、制度上・政治上の制約) |
| `media_tone` | string \| null | 報道機関による論調の違い。比較できなかった場合はその旨を書く |
| `next` | string | 今後の見通し・注目点 |

`policy_stage.stage` の値:

| 値 | 意味 |
| --- | --- |
| `study` | 研究会・審議会での検討 |
| `report` | 報告書・答申 |
| `public_comment` | パブリックコメント |
| `cabinet` | 法案提出・閣議決定 |
| `diet` | 国会審議 |
| `enforced` | 公布・施行・運用 |
| `other` | 上記に当てはまらない (事件・事故、企業の発表など) |

- 進行表示は `other` を除く6段階で描く
- 省令・告示・ガイドラインの改正は、閣議決定と国会審議を通らない。政令は閣議決定を通るが、国会審議は通らない。画面ではこの段階を灰色にする (`design/architecture.md` の「記事詳細」)
- 公布と施行は分けず、どちらも `enforced` にする。公布日と施行日が分かれば `note` に書く

`legal_basis.levels` の値: `law` (法律) 、`cabinet_order` (政令) 、`ministerial_ordinance` (省令) 、`notice` (告示) 、`guideline` (ガイドライン)

- 1つ以上を入れる。法律と省令を同時に改正する話のように、複数の階層にまたがる場合はすべて入れる
- 並べる順は上の値の順 (法律が先) にする

### 出典 (sources の要素)

| 項目 | 型 | 内容 |
| --- | --- | --- |
| `title` | string | 資料名・記事名 |
| `publisher` | string | 発信元 (総務省 総合通信基盤局、NHK など) |
| `url` | string | `https://` で始まる URL |
| `kind` | string | `primary` (一次情報) 、`news` (報道) 、`industry` (業界・事業者) 、`overseas` (海外当局・国際機関) |
| `access` | string | `full` (本文まで読めた) 、`partial` (一部のみ) 、`unavailable` (読めなかった) |
| `published_at` | string \| null | 公表日 `YYYY-MM-DD` |

画面では `primary` と `overseas` を「一次情報」、`news` と `industry` を「報道・業界」として分けて表示する。

### 今週読むべき資料 (weekly_materials の要素)

```json
{
  "title": "令和8年版 情報通信白書",
  "publisher": "総務省",
  "url": "https://www.soumu.go.jp/...",
  "why": "読むべき理由を1〜2文で",
  "focus": "特に読むべき章や箇所",
  "read_minutes": 60
}
```

- 資料は既読チェックと経験値の対象にしない (ニュースと分けて扱う)
- 同じ内容を `index.json` のその日の項目にも写す。ニュース画面の「すべて」タブで、直近7日の資料を日次ファイルを読まずに表示するため

## 2. 索引 `docs/data/index.json`

サイトの一覧表示、検索、統計に使う。ニュース画面の一覧と「もっと見る」は、日次ファイルを読まずにこのファイルだけで描く。新しい日付を先頭に置く。

```json
{
  "schema_version": 2,
  "latest": "2026-11-30",
  "last_generated_at": "2026-11-30T06:24:51+09:00",
  "days": [
    {
      "date": "2026-11-30",
      "generated_at": "2026-11-30T06:24:51+09:00",
      "updated_at": null,
      "headline": "今日の総括",
      "count": 7,
      "articles": [
        {
          "id": "2026-11-30-01",
          "division": "ict",
          "field": "ict-spectrum",
          "title": "見出し",
          "why_important": "なぜ重要か",
          "publisher": "総務省 総合通信基盤局",
          "read_minutes": 6
        }
      ],
      "weekly_materials": []
    }
  ]
}
```

- `generated_at` と `updated_at` は、その日の日次ファイルと同じ値にする
- `generated_at` は最新号ボーナスの判定にも使う (`design/gamification.md`)
- `weekly_materials` は、その日の日次ファイルと同じ内容にする
- 記事の項目は日次ファイルの記事から `id`、`division`、`field`、`title`、`why_important`、`read_minutes` を同じ値で写し、`publisher` には出典の1件目の発信元 (`sources[0].publisher`) を写す

## 3. 履歴 `docs/data/history.json`

定期タスクが同じ話題や資料を重複して選ばないために使う。直近90日分だけを残し、古いものは削除する。

```json
{
  "schema_version": 2,
  "items": [
    {
      "date": "2026-11-30",
      "id": "2026-11-30-01",
      "title": "見出し",
      "topic_key": "6g-周波数割当-方針",
      "urls": ["https://www.soumu.go.jp/..."]
    }
  ],
  "materials": [
    {
      "date": "2026-11-30",
      "title": "令和8年版 情報通信白書",
      "url": "https://www.soumu.go.jp/..."
    }
  ]
}
```

- `items` は取り上げた記事、`materials` は挙げた資料の履歴
- `topic_key` は話題を識別する短い文字列。同じ話題には同じ `topic_key` を付ける

## 4. 分野マスタ `docs/data/fields.json`

区分と分野の一覧。`config/selection-criteria.md` の見出しと対応する。分野を増やすときは、このファイルと選定基準の両方を更新する。ニュース画面の分野タブ (`docs/assets/news-list.js` の `NEWS_TABS`) にも、その分野を入れる。

分野 ID は一度使ったら変えない。過去の日次ファイルと索引がこの ID を使っており、統計もこれをもとに計算するため。

## 5. サンプルデータ `docs/data-sample/`

- `docs/data/` と同じ構成と形式で書く
- 記事のタイトルの先頭に【サンプル】を付け、実在のニュースと混同しないようにする
- 日付と ID は自由に決めてよい。本番のデータとは既読データのキーも分けている (`design/architecture.md`)
- クイズ (`quiz/`) はサンプルの記事から作る。問題文には【サンプル】を付けない。サンプルを表示している間は画面の上部に「サンプル」と出るうえ、問題はサンプルの記事についてだけ問うため

## 6. 訂正

公開した記事に誤りが見つかった場合は、次のように直す。

- 記事 ID は変えない。記事も削除しない
- 誤っていた箇所を直し、記事の `corrections` に、直した日時と、何をどう直したかを追記する
- 日次ファイルの `updated_at` と、`index.json` のその日の `updated_at` を、直した日時にする
- タイトルを直したときは、`index.json` と `history.json` のタイトルも直す
- 「なぜ重要か」や出典の1件目の発信元を直したときは、`index.json` の記事の `why_important` と `publisher` も直す

## 7. 形式の変更の記録

- 2: `index.json` の記事の項目に `why_important` と `publisher` を足した。ニュース画面の一覧を日次ファイルを読まずに描くため。既存のデータは値を日次ファイルから写し、全ファイルの `schema_version` を2にした。記事 ID と既読データは変えていない

## 8. 検証

`scripts/validate-data.mjs` が次を確認する。`node scripts/validate-data.mjs` で本番のデータを、`node scripts/validate-data.mjs --dir docs/data-sample` でサンプルデータを確かめる。

- JSON として読める
- 必須項目がそろっている
- `explainer` に表のキーがすべてある。区分②の `background`、`points`、`next` が `null` でない
- `division` と `field` が `fields.json` と一致する
- 記事 ID が形式どおりで、全期間で重複しない
- 記事 ID の日付の部分がファイル名の日付と一致し、NN が 01 からの連番になっている
- `follow_up_of` が、実在する過去の記事 ID を指している
- `policy_stage.stage` と `legal_basis.levels` と `sources[].kind`、`sources[].access` が決められた値になっている
- URL が `https://` で始まる (`sources` と `weekly_materials` の両方)
- `index.json` と日次ファイルで、記事数・ID・`generated_at`・`updated_at`・`weekly_materials` が一致する
- `index.json` の `days` が新しい日付の順に並び、`latest` が先頭の日付と一致する
- 文章の項目に全角の括弧「（」「）」がない

上の項目に加えて、次も確認する。

- 各項目の型と書式が表どおりである (日付は `YYYY-MM-DD`、日時は `+09:00` 付き、`read_minutes` は正の数など)
- `legal_basis.levels` が空でなく、重複がなく、決められた順に並んでいる
- `index.json` の記事の `division`、`field`、`title`、`why_important`、`read_minutes` と、その日の `headline` が日次ファイルと一致する。記事の `publisher` が日次ファイルの記事の `sources[0].publisher` と一致する
- すべてのファイルの `schema_version` が現在の値 (2) である
- `daily/` にあるすべての日次ファイルの日付が `index.json` にある
- 訂正した記事がある日次ファイルは、`updated_at` が `null` でない
- `history.json` の `items` の記事 ID が `index.json` にあり、タイトルが一致する
- `fields.json` の区分 ID と分野 ID が重複せず、分野の区分が `divisions` にある

問題があれば、ファイルと JSON の中の位置 (`articles[0].explainer.points` など) と直し方を表示し、終了コード 1 で終わる。

## 9. クイズ

ニュースの理解度を確かめる選択式のクイズ。毎週の定期タスクが前の週 (月曜〜日曜) の号の記事から作る。手順は `prompts/weekly-quiz.md` にある。

クイズのファイルは `docs/data/quiz/` (サンプルは `docs/data-sample/quiz/`) に置く。ニュースのファイルとは別に `schema_version` を数え、現在の値は 1 とする。ニュースのファイル (`fields.json`、`index.json`、`history.json`、日次ファイル) の `schema_version` は変えない。

### ID

- セット ID: `YYYY-Www`。対象の週の ISO 8601 の週番号である (例: `2026-W49`) 。週は月曜に始まり日曜に終わる。年の境目の週は ISO 8601 の年を使う (2027年1月1日を含む週は `2026-W53`)
- 問題 ID: `YYYY-Www-NN`。NN は 01 から始まる2桁の連番
- 一度公開したセット ID と問題 ID は変えない。回答の記録がこの ID に紐づいているため

### セットのファイル `docs/data/quiz/YYYY-Www.json`

```json
{
  "schema_version": 1,
  "id": "2026-W49",
  "from": "2026-11-30",
  "to": "2026-12-06",
  "generated_at": "2026-12-07T06:41:12+09:00",
  "updated_at": null,
  "questions": [ /* 問題。区分① → 区分② の順 */ ],
  "notes": "生成時の注意。なければ空文字"
}
```

- `from` と `to` は対象の週の月曜と日曜の日付。`from` から求めた週番号を `id` にする
- `updated_at` は訂正した日時。訂正していなければ `null` にする

### 問題 (questions の要素)

```json
{
  "id": "2026-W49-01",
  "division": "ict",
  "field": "ict-spectrum",
  "article_ids": ["2026-12-01-02"],
  "question": "問題文",
  "choices": ["選択肢1", "選択肢2", "選択肢3", "選択肢4"],
  "answer": 2,
  "explanation": "解説"
}
```

| 項目 | 型 | 必須 | 内容 |
| --- | --- | --- | --- |
| `id` | string | ○ | 問題 ID |
| `division` | `"ict"` \| `"gov"` | ○ | `article_ids` の1件目の記事の区分 |
| `field` | string | ○ | `article_ids` の1件目の記事の分野 ID |
| `article_ids` | string[] | ○ | 出題のもとにした記事の ID。1件以上。どれも `from` から `to` までの号の記事にする |
| `question` | string | ○ | 問題文 |
| `choices` | string[] | ○ | 選択肢。ちょうど4つで、同じ文を重ねない |
| `answer` | number | ○ | 正解の選択肢の位置。0 から 3 |
| `explanation` | string | ○ | 解説。正解の根拠と、ほかの選択肢が誤りである理由を2〜4文で書く |
| `corrections` | array | | 訂正の記録。`{ "at": "<日時>", "note": "何をどう直したか" }` |

- 分野別の正答率は `field` で数える。複数の記事にまたがる問題も、1件目の記事の分野に数える
- 画面では選択肢の順番を並べ替えて出す。`answer` と回答の記録はファイルに書いた順番での位置で表す

### クイズの索引 `docs/data/quiz/index.json`

クイズの一覧、下部のタブに付ける点、記録の画面の正答率に使う。どれもセットのファイルを読まずにこのファイルだけで描く。新しいセットを先頭に置く。

```json
{
  "schema_version": 1,
  "latest": "2026-W49",
  "sets": [
    {
      "id": "2026-W49",
      "from": "2026-11-30",
      "to": "2026-12-06",
      "generated_at": "2026-12-07T06:41:12+09:00",
      "updated_at": null,
      "count": 10,
      "questions": [
        { "id": "2026-W49-01", "division": "ict", "field": "ict-spectrum", "answer": 2 }
      ]
    }
  ]
}
```

- セットの `id`、`from`、`to`、`generated_at`、`updated_at` は、セットのファイルと同じ値にする。`count` は問題の数
- 問題の項目はセットのファイルの問題から `id`、`division`、`field`、`answer` を同じ値で写す
- セットがまだないときは `"latest": null`、`"sets": []` にする

### 訂正

- 問題に誤りが見つかったら、問題 ID を変えず、問題も削除しない。直した箇所と日時を問題の `corrections` に追記し、セットのファイルとクイズの索引の `updated_at` を直した日時にする
- 選択肢の順番は変えない。回答の記録が位置で選択肢を指しているため。正解を直すときは `answer` を直し、索引の `answer` も直す
- 出題のもとにした記事を訂正したときは、その記事を `article_ids` に含む問題も見直し、影響があれば同じように直す

### 検証

`scripts/validate-data.mjs` は、クイズのファイルも確かめる。`quiz/` がないときは、クイズの検証を飛ばす。

- JSON として読め、必須項目がそろい、型と書式が表どおりである
- `schema_version` がクイズの現在の値 (1) である
- セット ID がファイル名と一致し、`from` から求めた週番号と一致する。`from` が月曜で、`to` がその6日後である
- 問題 ID が形式どおりで、セット ID で始まり、NN が 01 からの連番になっている
- `article_ids` の記事が `index.json` にあり、その号の日付が `from` から `to` までに入っている
- `division` と `field` が `article_ids` の1件目の記事と一致する
- `choices` がちょうど4つで、空の文や重複がない。`answer` が 0 から 3 の整数である
- 問題が区分① → 区分② の順に並んでいる
- クイズの索引とセットのファイルで、セットの数・ID・日付・`count`・問題の `id`、`division`、`field`、`answer` が一致する
- 索引の `sets` が新しい順に並び、`latest` が先頭のセット ID と一致する。`quiz/` にあるすべてのセットのファイルが索引にある
- 訂正した問題があるセットは、`updated_at` が `null` でない
- 文章の項目に全角の括弧「（」「）」がない
