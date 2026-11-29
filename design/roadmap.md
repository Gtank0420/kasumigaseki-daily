# 開発の進め方

段階ごとに区切って作り、完了条件を確かめてから次へ進む。各段階の「Claude Code への頼み方」は、そのまま貼って使える文面の例である。

## Phase 0: 準備 (完了)

- [x] 公開リポジトリ `kasumigaseki-daily` を作る
- [x] `CLAUDE.md`、`config/`、`design/`、`prompts/`、`docs/data/` の初期ファイルを置く

## Phase 1: 設計の確認 (完了)

Claude Code への頼み方:

> CLAUDE.md と design/ 以下を読んで、実装に入る前に設計上の疑問点や矛盾があれば挙げてください。まだコードは書かないでください。

完了条件:
- 疑問点を解消し、必要なら設計書を直してコミットした

## Phase 2: 表示の土台とサンプルデータ (完了)

Claude Code への頼み方:

> design/data-schema.md に沿って、サンプルの日次ファイルを3日分、docs/data-sample/ に作ってください。タイトルの先頭には【サンプル】を付け、実在のニュースと混同しないようにしてください。そのうえで design/architecture.md の「今日」と「記事詳細」の画面を作ってください。

完了条件:
- `python3 -m http.server 8000 -d docs` で `http://localhost:8000/?sample=1` を開き、今日の一覧と記事詳細が表示される
- `?sample=1` を付けずに開くと、本番のデータ (まだ空) を読み、記事がないことを表示する
- スマホ幅 (390px 程度) で崩れない
- ダークモードで読める

## Phase 3: 既読チェックとレベル (完了)

Claude Code への頼み方:

> design/gamification.md と design/architecture.md の「既読データ」に沿って、既読チェック、経験値、総合レベル、分野別レベル、連続日数を実装し、「記録」画面にレーダーチャートと分野別の表を作ってください。計算部分は progress.js にまとめ、tests/ にテストも書いてください。

完了条件:
- 「読んだ」を押すと既読になり、XP とレベルが更新される。取り消しもできる
- 再読み込みしても既読が残る
- サンプルで付けた既読が本番の記録に入らない
- `node --test` が通り、レベルの計算が設計書の表と一致する

## Phase 4: 過去記事・設定・検証スクリプト (完了)

Claude Code への頼み方:

> 「過去」と「設定」の画面を作ってください。あわせて design/data-schema.md の「検証」にある項目を確かめる scripts/validate-data.mjs を作ってください (Node.js の標準機能だけで書く) 。

完了条件:
- 区分・分野・未読で絞り込める
- 既読データをエクスポートし、別のブラウザでインポートできる
- `node scripts/validate-data.mjs --dir docs/data-sample` がサンプルデータで通り、壊したデータでは失敗する
- `node scripts/validate-data.mjs` が、空の本番データで通る

## Phase 5: GitHub Pages で公開 (完了)

- Settings → Pages で `main` ブランチの `/docs` を公開する
- スマホで公開 URL (`?sample=1` 付き) を開き、Phase 2〜4 の動作を確かめる
- 必要ならスマホのホーム画面に追加する。追加するのは `?sample=1` を付けない URL にする

## Phase 6: ニュース生成を手動で試す (完了)

2026-11-29 に、手元の環境で1日分を試した。結果はそのまま main に残し、本番の最初のデータとした。履歴による重複の除外、続報の扱い、クラウド環境から情報源に接続できるかは、まだ試していない。Phase 7 の「Run now」で確かめる。

Claude Code (Web 版のセッション) への頼み方:

> prompts/daily-routine.md の手順に従って、今日のニュースを生成してください。ただし今回は試しなので、main ではなく claude/news-trial ブランチにコミットしてください。ブランチがすでにあれば、その上に積み重ねてください。終わったら、読めなかった情報源と、選定で迷った点を教えてください。

- 試行は毎回同じ `claude/news-trial` ブランチに積み重ねる。2日目以降に、履歴による重複の除外と続報の扱いを確かめるため

確かめること:
- 選定基準どおりに選ばれているか (区分①に偏りすぎていないか、重要なものが抜けていないか)
- 解説の深さと分量はちょうどよいか
- 出典 URL が実在し、内容と合っているか
- 一次情報が読めているか。読めていなければ、クラウド環境のネットワーク設定を見直す (`config/sources.md` の末尾)
- 2日目以降、前の日と同じ話題を選んでいないか。続報に `follow_up_of` が入っているか

確認はブランチを手元に取り込み、`python3 -m http.server 8000 -d docs` で開いて行う。

数日分試し、気になった点は `config/selection-criteria.md` の「運用ルール」か `prompts/daily-routine.md` に書き足す。満足できたら `claude/news-trial` ブランチを削除する。

## Phase 7: 定期タスクに登録

claude.ai/code/routines で新しいタスクを作る。

- 名前: Kasumigaseki Daily 朝刊
- リポジトリ: `kasumigaseki-daily`
- スケジュール: 毎日 6:07 (日本時間) 。ちょうどの時刻は開始が遅れることがあるため少しずらす。cron 式で書く場合は時刻が UTC になるため、`7 21 * * *` にする
- プッシュ先: プロンプトで main を指定する。指定しないと `claude/` で始まるブランチにプッシュされる。プッシュ先を制限したいときは、定期タスクの画面ではなく GitHub のブランチ保護で設定する。main にブランチ保護を付けると、プッシュが拒否されることがある
- クラウド環境: Trigger の下の Cloud environment か、Advanced settings > General から環境の設定を開き、次のようにする
  - Network access: Limited にし、Allow package managers はチェックしたままにする。Allowed domains に `config/sources.md` 末尾のドメインを貼る
  - Network secrets: 設定しない。API キーを使う処理がないため
  - Setup script: 空のままにする。Node.js と Python は最初から入っている
  - Environment variables: `TZ=Asia/Tokyo` を入れる。`generated_at` やコミットの時刻を日本時間にするため
- コネクタ: Advanced settings の Connectors で、不要なものは外す
- プロンプト:

```
リポジトリの prompts/daily-routine.md を読み、その手順に従って、日本時間の今日の分のニュースを生成してください。

- コミットは main ブランチに入れ、git push origin HEAD:main で main にプッシュしてください。claude/ で始まるブランチにはプッシュしないでください
- 途中で質問せず、最後まで自分の判断で進めてください
- 終わったら、作った記事の件数、読めなかった情報源、プッシュの結果を短く報告してください
```

WebFetch と WebSearch が Limited の制限を受けるかは、ドキュメントに書かれていない。`sources[].access` に `unavailable` が多い場合は、Network access を Full にすることを考える。

登録後に「Run now」で一度実行し、サイトに反映されることを確かめる。あわせて、Phase 6 で試せなかった次の点を確かめる。
- 一次情報が読めているか。`sources[].access` が `unavailable` ばかりなら、ネットワーク設定を見直す
- 前回と同じ話題を選んでいないか。続報に `follow_up_of` が入っているか
- 月曜日に実行した場合、`weekly_materials` に資料が挙がっているか

## Phase 8: 使いながら改善

1〜2週間使ってから、件数、解説の深さ、XP の配分を見直す。

## 拡張案

- **既読の同期**: スマホと PC で既読を共有したくなった場合の選択肢
  - GitHub の個人アクセストークンを各端末に保存し、既読ログを別のプライベートリポジトリか Gist に書き込む
  - Supabase や Firebase などの外部ストアを使う
- **バッジ**: `design/gamification.md` の拡張案
- **週間の振り返り**: 日曜日に、その週の重要ニュースを振り返る特集を定期タスクで生成する
- **メモ機能**: 記事ごとに自分の考えを書き残す (localStorage)
