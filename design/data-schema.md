# データ形式

すべて UTF-8 の JSON。日付は日本時間の `YYYY-MM-DD`、日時は `+09:00` 付きの ISO 8601 で書く。現在の `schema_version` は 1。

## 1. 日次ファイル `docs/data/daily/YYYY-MM-DD.json`

```json
{
  "schema_version": 1,
  "date": "2026-11-30",
  "generated_at": "2026-11-30T06:24:51+09:00",
  "headline": "今日の総括を2〜3文で書く。",
  "articles": [ /* 記事。区分① → 区分② の順 */ ],
  "weekly_materials": [ /* 今週読むべき資料。ない日は空配列 */ ],
  "notes": "生成時の注意。読めなかった主要な情報源などを書く。なければ空文字"
}
```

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

### 解説 (explainer)

区分①はすべての項目を埋める (該当しない項目は `null`) 。区分②は `background`、`points`、`next` を必須とし、ほかは必要なときだけ書く。

| 項目 | 型 | 内容 |
| --- | --- | --- |
| `background` | string | 背景・経緯 |
| `points` | string[] | 論点 (2〜4個) |
| `policy_stage` | object \| null | 政策の段階。`{ "stage": "<下の値>", "note": "" }` |
| `legal_basis` | object \| null | 法令の階層。`{ "level": "<下の値>", "laws": ["電波法 第26条"], "note": "" }` |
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
| `enforced` | 施行・運用 |
| `other` | 上記に当てはまらない (事件・事故、企業の発表など) |

`legal_basis.level` の値: `law` (法律) 、`cabinet_order` (政令) 、`ministerial_ordinance` (省令) 、`notice` (告示) 、`guideline` (ガイドライン) 、`none` (法令に直接関わらない)

### 出典 (sources の要素)

| 項目 | 型 | 内容 |
| --- | --- | --- |
| `title` | string | 資料名・記事名 |
| `publisher` | string | 発信元 (総務省 総合通信基盤局、NHK など) |
| `url` | string | `https://` で始まる URL |
| `kind` | string | `primary` (一次情報) 、`news` (報道) 、`industry` (業界・事業者) 、`overseas` (海外当局・国際機関) |
| `access` | string | `full` (本文まで読めた) 、`partial` (一部のみ) 、`unavailable` (読めなかった) |
| `published_at` | string \| null | 公表日 `YYYY-MM-DD` |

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

資料は既読チェックと経験値の対象にしない (ニュースと分けて扱う) 。

## 2. 索引 `docs/data/index.json`

サイトの一覧表示と検索に使う。新しい日付を先頭に置く。

```json
{
  "schema_version": 1,
  "latest": "2026-11-30",
  "last_generated_at": "2026-11-30T06:24:51+09:00",
  "days": [
    {
      "date": "2026-11-30",
      "headline": "今日の総括",
      "count": 7,
      "articles": [
        { "id": "2026-11-30-01", "division": "ict", "field": "ict-spectrum", "title": "見出し", "read_minutes": 6 }
      ]
    }
  ]
}
```

## 3. 履歴 `docs/data/history.json`

定期タスクが同じ話題を重複して選ばないために使う。直近90日分だけを残し、古いものは削除する。

```json
{
  "schema_version": 1,
  "items": [
    {
      "date": "2026-11-30",
      "id": "2026-11-30-01",
      "title": "見出し",
      "topic_key": "6g-周波数割当-方針",
      "urls": ["https://www.soumu.go.jp/..."]
    }
  ]
}
```

`topic_key` は話題を識別する短い文字列。同じ話題には同じ `topic_key` を付ける。

## 4. 分野マスタ `docs/data/fields.json`

区分と分野の一覧。`config/selection-criteria.md` の見出しと対応する。分野を増やすときは、このファイルと選定基準の両方を更新する。

## 5. 検証

`scripts/validate-data.mjs` (Phase 4 で実装) が次を確認する。

- JSON として読める
- 必須項目がそろっている
- `division` と `field` が `fields.json` と一致する
- 記事 ID が形式どおりで、全期間で重複しない
- URL が `https://` で始まる
- `index.json` と日次ファイルの記事数・ID が一致する
