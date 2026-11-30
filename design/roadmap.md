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

## Phase 9: 既読の同期

`design/architecture.md` の「既読の同期 (Firebase)」に沿って作る。Firebase を選んだのは、無料の Spark プランで支払い方法を登録せずに使え、しばらく使わなくてもプロジェクトが止まらないためである。GitHub のプライベートリポジトリに書く案と、Supabase を使う案も比べた。Supabase の無料プロジェクトは1週間ほど使われないと一時停止する。

### Firebase の準備 (利用者がコンソールで行う)

1. Firebase のコンソール (https://console.firebase.google.com) でプロジェクトを作る。Google アナリティクスは使わない。プランは Spark のままにし、支払い方法は登録しない
2. プロジェクトの設定で、ウェブアプリを追加する。Firebase Hosting は使わない。表示される設定のうち、`apiKey` と `projectId` を `docs/assets/firebase-config.js` に書く
3. Authentication を始め、ログイン方法で「メール / パスワード」を有効にする。メールリンクは使わない
4. Authentication のユーザーの一覧で、自分のメールアドレスとパスワードのユーザーを1つ追加する
5. Authentication の設定の「ユーザー アクション」で、新規登録 (作成) を許すチェックを外す。ほかの人がアカウントを作れないようにするため
6. Firestore Database でデータベースを作る。エディションを聞かれたら Standard にする。ロケーションは `asia-northeast1` (東京) にする。ロケーションは後から変えられない。本番環境モードで始める
7. Firestore のルールの画面に、`design/architecture.md` の「セキュリティルール」を貼って公開する
8. Google Cloud のコンソールの「API とサービス」→「認証情報」で、Firebase が作ったブラウザ用の API キーを開き、次の制限を付ける
   - アプリケーションの制限: ウェブサイト。`https://<ユーザー名>.github.io/*` と `http://localhost:8000/*`
   - API の制限: Identity Toolkit API、Token Service API、Cloud Firestore API
9. `docs/assets/firebase-config.js` を直したら `node scripts/stamp-assets.mjs` を実行し、コミットしてプッシュする

### 完了条件

- `node --test` が通る。反映の規則 (`sync-merge.js`) 、REST API の呼び出し (`sync-api.js`) 、同期の流れ (`sync-engine.js`) のテストがある
- 設定画面でログインでき、PC で付けた既読がスマホに届く。スマホで取り消した既読が PC でも取り消される
- 通信を切って既読を付け、つなぎ直すと送られる
- 2台で別々の記事を既読にしてから同期すると、両方の既読が残る
- サンプルを表示している間は同期しない
- ログインしていない人はルールに阻まれて既読を読み書きできない

## Phase 10: クイズ

前の週のニュースから選択式のクイズを作り、回答と成績を記録する。設計は `design/data-schema.md` の「9. クイズ」、`design/architecture.md` の「クイズ」の画面と「クイズの回答」、`design/gamification.md` の「クイズの成績」、生成の手順は `prompts/weekly-quiz.md` にある。

次の順に1つずつ作り、それぞれ確かめてからコミットする。

1. 設計書と生成の手順を書く (完了)
2. サンプルのクイズ (`docs/data-sample/quiz/`) を2週分作り、`scripts/validate-data.mjs` にクイズの検証を足す。本番には空のクイズの索引を置く (完了)
3. `quiz.js` (セットの状態、成績の計算) とテストを書く。週番号は手順2で `dates.js` に置いた (完了)
4. 下部のタブを4つにし、クイズの一覧、回答と結果、解き直しの画面を作る (完了)
5. 記録の画面にクイズの成績を足し、設定の画面にエクスポート・インポートとクイズの回答の全削除を足す (完了)
6. 手元の環境で、本番のデータからクイズを1回作ってみる (下の頼み方) (完了。2026-W48 を作り、main に取り込んだ)
7. 定期タスクに登録する (下の設定) (完了。2026-11-30 に登録し、Run now で、セットがすでにある週は何もせずに終わることを確かめた。問題を作る動きは 2026-12-07 の実行で確かめる)

### 手動で試す

Claude Code への頼み方:

> prompts/weekly-quiz.md の手順に従って、前の週のクイズを作ってください。ただし今回は試しなので、main ではなく claude/quiz-trial ブランチにコミットしてください。終わったら、出題で迷った点を教えてください。

確かめること:
- もとの記事を読めば正解を1つに決められるか。誤りの選択肢が確かに誤りか
- 記事を読んでいなくても、選択肢の書き方だけで正解が分からないか
- 数字や日付の暗記ではなく、ニュースの意味を問う問題になっているか
- 区分と分野が偏っていないか

気になった点は `prompts/weekly-quiz.md` に書き足す。

### 定期タスクの設定

claude.ai/code/routines で、朝刊とは別のタスクを作る。

- 名前: Kasumigaseki Daily クイズ
- リポジトリ: `kasumigaseki-daily`
- スケジュール: 毎週月曜 6:37 (日本時間) 。朝刊 (6:07) の後にずらす。cron 式で書く場合は時刻が UTC になるため、`37 21 * * 0` (日曜 21:37 UTC) にする
- クラウド環境: 朝刊と同じ環境を使ってよい。クイズは Web を読まないので、許可するドメインを足す必要はない。`TZ=Asia/Tokyo` は必要である
- プロンプト:

```
リポジトリの prompts/weekly-quiz.md を読み、その手順に従って、前の週のクイズを作ってください。

- コミットは main ブランチに入れ、git push origin HEAD:main で main にプッシュしてください。claude/ で始まるブランチにはプッシュしないでください
- 途中で質問せず、最後まで自分の判断で進めてください
- 終わったら、作った問題の数、出題で迷った点、プッシュの結果を短く報告してください
```

### 完了条件

- `node --test` が通る。`quiz.js` のテストと、クイズの検証のテストがある
- `node scripts/validate-data.mjs` と `node scripts/validate-data.mjs --dir docs/data-sample` が通る
- `?sample=1` で、クイズに答え、途中でやめて続きから再開し、結果と解き直しまで進められる。サンプルの回答が本番の記録に入らない
- 記録の画面に正答率と分野別の正答率が出る
- エクスポートしたファイルを別のブラウザでインポートすると、既読とクイズの回答の両方が移る
- 定期タスクの「Run now」で作ったクイズがサイトに出る

## 拡張案

- **バッジ**: `design/gamification.md` の拡張案
- **週間の振り返り**: 日曜日に、その週の重要ニュースを振り返る特集を定期タスクで生成する
- **メモ機能**: 記事ごとに自分の考えを書き残す (localStorage)
- **クイズの回答の同期**: 既読と同じく Firestore で同期する (`users/{uid}/quiz/{問題ID}`) 。回答は書き足すだけで取り消さないので、同じ問題 ID がぶつかったら `answeredAt` の早いほうを残せばよい。セキュリティルールの追加が要る
