// データの検証 (scripts/validate-data.mjs) のテスト。サンプルデータを1か所ずつ壊し、検証が失敗することを確かめる。
// クイズ (quiz/) も同じように確かめる。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_DIR, readDataset, validateDataset } from '../scripts/validate-data.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SAMPLE_DIR = join(ROOT, 'docs', 'data-sample');
const SCRIPT = join(ROOT, 'scripts', 'validate-data.mjs');

/** サンプルデータを JSON のオブジェクトとして読む */
function sample() {
  const raw = readDataset(SAMPLE_DIR);
  return {
    fields: JSON.parse(raw.fields),
    index: JSON.parse(raw.index),
    history: JSON.parse(raw.history),
    daily: Object.fromEntries(raw.daily.map(({ name, text }) => [name, JSON.parse(text)])),
    quiz: {
      index: JSON.parse(raw.quiz.index),
      sets: Object.fromEntries(raw.quiz.sets.map(({ name, text }) => [name, JSON.parse(text)])),
    },
  };
}

const toFiles = (obj) => Object.entries(obj).map(([name, json]) => ({ name, text: typeof json === 'string' ? json : JSON.stringify(json) }));

/** オブジェクトに戻したデータ一式を検証する */
function validate(data) {
  return validateDataset({
    fields: JSON.stringify(data.fields),
    index: JSON.stringify(data.index),
    history: JSON.stringify(data.history),
    daily: toFiles(data.daily),
    quiz: data.quiz && {
      index: data.quiz.index == null ? null : typeof data.quiz.index === 'string' ? data.quiz.index : JSON.stringify(data.quiz.index),
      sets: toFiles(data.quiz.sets),
    },
  });
}

/** サンプルを break で壊し、期待するエラーが出ることを確かめる */
function assertBroken(breakIt, expected) {
  const data = sample();
  breakIt(data);
  const { errors } = validate(data);
  const lines = errors.map((e) => `${e.file} ${e.path}: ${e.message}`);
  assert.ok(lines.some((l) => expected.test(l)), `${expected} に合うエラーがない。出たエラー:\n${lines.join('\n') || '(なし)'}`);
}

const D28 = '2026-11-28.json';
const D29 = '2026-11-29.json';

test('サンプルデータは検証に通る', () => {
  const { errors, stats } = validateDataset(readDataset(SAMPLE_DIR));
  assert.deepEqual(errors, []);
  assert.deepEqual(stats, { days: 4, articles: 16, quizSets: 2, quizQuestions: 13 });
});

test('本番のデータは検証に通る', () => {
  assert.deepEqual(validateDataset(readDataset(DEFAULT_DIR)).errors, []);
});

test('JSON として読めないファイル', () => {
  assertBroken((d) => { d.daily[D28] = '{ "date": '; }, /daily\/2026-11-28\.json : JSON として読めない/);
});

test('必須項目がない', () => {
  assertBroken((d) => { delete d.daily[D28].articles[0].summary; }, /articles\[0\]\.summary: 必須項目がない/);
  assertBroken((d) => { d.daily[D28].articles[0].sources = []; }, /articles\[0\]\.sources: 出典を1件以上/);
  assertBroken((d) => { d.daily[D28].headline = ''; }, /headline: 空でない文字列/);
  assertBroken((d) => { d.daily[D28].generated_at = '2026-11-28T06:25:12Z'; }, /generated_at: \+09:00 付きの日時/);
});

test('index.json の記事に why_important と publisher がない', () => {
  assertBroken((d) => { delete d.index.days[1].articles[0].why_important; }, /index\.json days\[1\]\.articles\[0\]\.why_important: 必須項目がない/);
  assertBroken((d) => { delete d.index.days[1].articles[0].publisher; }, /index\.json days\[1\]\.articles\[0\]\.publisher: 必須項目がない/);
});

test('schema_version が 2 でない', () => {
  assertBroken((d) => { d.index.schema_version = 1; }, /index\.json schema_version: 2 にする/);
  assertBroken((d) => { d.daily[D28].schema_version = 1; }, /daily\/2026-11-28\.json schema_version: 2 にする/);
});

test('explainer のキーが欠けている。区分②の background・points・next が null', () => {
  assertBroken((d) => { delete d.daily[D28].articles[0].explainer.media_tone; }, /explainer\.media_tone: 項目がない/);
  assertBroken((d) => { d.daily[D28].articles[2].explainer.points = null; }, /articles\[2\]\.explainer\.points: 区分②では null にしない/);
  assertBroken((d) => { d.daily[D28].articles[2].explainer.next = null; }, /explainer\.next: 区分②では null にしない/);
});

test('division と field が fields.json と合わない', () => {
  assertBroken((d) => { d.daily[D28].articles[0].field = 'ict-unknown'; }, /articles\[0\]\.field: 分野「ict-unknown」が fields\.json にない/);
  assertBroken((d) => { d.daily[D28].articles[0].field = 'gov-economy'; }, /articles\[0\]\.field: 分野「gov-economy」は fields\.json で区分「gov」/);
  assertBroken((d) => { d.daily[D28].articles[0].division = 'xyz'; }, /articles\[0\]\.division: 区分「xyz」が fields\.json にない/);
});

test('記事 ID の形、重複、日付、連番', () => {
  assertBroken((d) => { d.daily[D28].articles[0].id = '2026-11-28-1'; }, /articles\[0\]\.id: YYYY-MM-DD-NN の形/);
  assertBroken((d) => { d.daily[D28].articles[0].id = '2026-11-29-01'; }, /重複/);
  assertBroken((d) => { d.daily[D28].articles[0].id = '2026-11-27-01'; }, /ファイル名の日付 \(2026-11-28\) にする/);
  assertBroken((d) => { d.daily[D28].articles[1].id = '2026-11-28-03'; }, /articles\[1\]\.id: 連番を 01 から順に付ける。2件目なので 2026-11-28-02/);
});

test('follow_up_of が実在する過去の記事を指していない', () => {
  const findFollowUp = (d) => {
    for (const [name, daily] of Object.entries(d.daily)) {
      const i = daily.articles.findIndex((a) => a.follow_up_of);
      if (i >= 0) return { daily: d.daily[name], i };
    }
    throw new Error('サンプルに続報の記事がない');
  };
  assertBroken((d) => { const { daily, i } = findFollowUp(d); daily.articles[i].follow_up_of = '2026-11-19-01'; }, /follow_up_of: 記事「2026-11-19-01」が見つからない/);
  assertBroken((d) => { d.daily[D28].articles[0].follow_up_of = '2026-11-29-01'; }, /follow_up_of: 前の日の記事を指す/);
});

test('決められた値以外の stage、levels、kind、access', () => {
  assertBroken((d) => { d.daily[D28].articles[0].explainer.policy_stage.stage = 'draft'; }, /policy_stage\.stage: 次のどれかにする/);
  assertBroken((d) => { d.daily[D28].articles[0].explainer.legal_basis.levels = ['rule']; }, /legal_basis\.levels\[0\]: 次のどれかにする/);
  assertBroken((d) => { d.daily[D28].articles[0].explainer.legal_basis.levels = ['guideline', 'law']; }, /legal_basis\.levels: 重複させず、上位の階層から順に/);
  assertBroken((d) => { d.daily[D28].articles[0].explainer.legal_basis.levels = []; }, /legal_basis\.levels: 1つ以上入れる/);
  assertBroken((d) => { d.daily[D28].articles[0].sources[0].kind = 'blog'; }, /sources\[0\]\.kind: 次のどれかにする/);
  assertBroken((d) => { d.daily[D28].articles[0].sources[0].access = 'none'; }, /sources\[0\]\.access: 次のどれかにする/);
});

test('URL が https:// で始まらない (sources と weekly_materials)', () => {
  assertBroken((d) => { d.daily[D28].articles[0].sources[0].url = 'http://example.com/'; }, /sources\[0\]\.url: https:\/\/ で始まる/);
  assertBroken((d) => {
    const day = Object.values(d.daily).find((x) => x.weekly_materials.length > 0);
    day.weekly_materials[0].url = 'ftp://example.com/';
    d.index.days.find((x) => x.date === day.date).weekly_materials[0].url = 'ftp://example.com/';
  }, /weekly_materials\[0\]\.url: https:\/\/ で始まる/);
});

test('index.json と日次ファイルが合わない', () => {
  assertBroken((d) => { d.index.days[1].count = 4; }, /index\.json days\[1\]\.count: articles の件数 \(3\)/);
  assertBroken((d) => { d.index.days[1].articles.pop(); d.index.days[1].count = 2; }, /index\.json days\[1\]\.articles: 記事数を日次ファイル \(3件\) と一致させる/);
  assertBroken((d) => { d.index.days[1].articles[0].id = '2026-11-28-09'; }, /days\[1\]\.articles\[0\]\.id: 日次ファイルの 1件目の ID/);
  assertBroken((d) => { d.index.days[1].generated_at = '2026-11-28T06:00:00+09:00'; }, /days\[1\]\.generated_at: 日次ファイルと一致させる/);
  assertBroken((d) => { d.index.days[1].updated_at = null; }, /days\[1\]\.updated_at: 日次ファイルと一致させる/);
  assertBroken((d) => { d.index.days[0].weekly_materials = [{ title: 'x', publisher: 'y', url: 'https://example.com/', why: 'z' }]; }, /days\[0\]\.weekly_materials: 日次ファイルの weekly_materials と同じ内容/);
  assertBroken((d) => { d.index.days[1].articles[0].title = '別の見出し'; }, /days\[1\]\.articles\[0\]\.title: 日次ファイルの記事と一致させる/);
  assertBroken((d) => { d.index.days[1].articles[0].why_important = '別の理由'; }, /days\[1\]\.articles\[0\]\.why_important: 日次ファイルの記事と一致させる/);
  assertBroken((d) => { d.index.days[1].articles[0].publisher = '別の発信元'; }, /days\[1\]\.articles\[0\]\.publisher: 日次ファイルの記事の sources\[0\]\.publisher と一致させる/);
  assertBroken((d) => { delete d.daily[D29]; }, /日次ファイル daily\/2026-11-29\.json がない/);
  assertBroken((d) => { d.index.days.shift(); d.index.latest = d.index.days[0].date; }, /daily\/2026-11-29\.json の日付が索引にない/);
});

test('index.json の days の順と latest', () => {
  assertBroken((d) => { [d.index.days[0], d.index.days[1]] = [d.index.days[1], d.index.days[0]]; d.index.latest = d.index.days[0].date; }, /days\[1\]\.date: 新しい日付の順に並べる/);
  assertBroken((d) => { d.index.latest = '2026-11-28'; }, /latest: days の先頭の日付 \(2026-11-29\) と一致させる/);
});

test('文章に全角の括弧がある', () => {
  assertBroken((d) => { d.daily[D28].articles[0].summary += '（架空）'; }, /articles\[0\]\.summary: 全角の括弧/);
  assertBroken((d) => { d.history.items[0].title += '（訂正）'; }, /history\.json items\[0\]\.title: 全角の括弧/);
});

test('訂正した記事があるのに updated_at が null', () => {
  assertBroken((d) => { d.daily[D28].updated_at = null; d.index.days[1].updated_at = null; }, /daily\/2026-11-28\.json updated_at: 訂正した記事があるので/);
});

test('history.json の記事が索引と合わない', () => {
  assertBroken((d) => { d.history.items[0].id = '2026-11-29-09'; }, /items\[0\]\.id: 記事「2026-11-29-09」が索引にない/);
  assertBroken((d) => { d.history.items[0].title = '別の見出し'; }, /items\[0\]\.title: 索引のタイトルと一致させる/);
});

// ---- クイズ ----

const W48 = '2026-W48.json';
const W47 = '2026-W47.json';

test('quiz/ がなければクイズの検証を飛ばす', () => {
  const data = sample();
  data.quiz = null;
  const { errors, stats } = validate(data);
  assert.deepEqual(errors, []);
  assert.equal(stats.quizSets, 0);
});

test('クイズ: JSON として読めない、索引がない、schema_version が 1 でない', () => {
  assertBroken((d) => { d.quiz.sets[W48] = '{ "id": '; }, /quiz\/2026-W48\.json : JSON として読めない/);
  assertBroken((d) => { d.quiz.index = null; }, /quiz\/index\.json : ファイルがない/);
  assertBroken((d) => { d.quiz.sets[W48].schema_version = 2; }, /quiz\/2026-W48\.json schema_version: 1 にする/);
  assertBroken((d) => { d.quiz.index.schema_version = 2; }, /quiz\/index\.json schema_version: 1 にする/);
});

test('クイズ: セット ID と対象の週', () => {
  assertBroken((d) => { d.quiz.sets['2026-48.json'] = d.quiz.sets[W48]; delete d.quiz.sets[W48]; }, /quiz\/2026-48\.json : ファイル名を YYYY-Www\.json/);
  assertBroken((d) => { d.quiz.sets[W48].id = '2026-W49'; }, /quiz\/2026-W48\.json id: ファイル名のセット ID \(2026-W48\) と一致させる/);
  assertBroken((d) => { d.quiz.sets[W48].from = '2026-11-24'; }, /quiz\/2026-W48\.json from: 対象の週の月曜の日付にする/);
  assertBroken((d) => { d.quiz.sets[W48].from = '2026-11-16'; }, /quiz\/2026-W48\.json id: from \(2026-11-16\) の週番号 2026-W47 にする/);
  assertBroken((d) => { d.quiz.sets[W48].to = '2026-11-30'; }, /quiz\/2026-W48\.json to: from の6日後 \(2026-11-29\) にする/);
});

test('クイズ: 問題 ID の形、セット ID、連番', () => {
  assertBroken((d) => { d.quiz.sets[W48].questions[0].id = '2026-W48-1'; }, /questions\[0\]\.id: YYYY-Www-NN の形/);
  assertBroken((d) => { d.quiz.sets[W48].questions[0].id = '2026-W47-01'; }, /questions\[0\]\.id: セット ID \(2026-W48\) で始める/);
  assertBroken((d) => { d.quiz.sets[W48].questions[1].id = '2026-W48-03'; }, /questions\[1\]\.id: 連番を 01 から順に付ける。2問目なので 2026-W48-02/);
});

test('クイズ: 選択肢と正解', () => {
  assertBroken((d) => { d.quiz.sets[W48].questions[0].choices.pop(); }, /questions\[0\]\.choices: ちょうど4つにする \(今は 3つ\)/);
  assertBroken((d) => { const q = d.quiz.sets[W48].questions[0]; q.choices[1] = q.choices[0]; }, /questions\[0\]\.choices: 同じ文の選択肢を重ねない/);
  assertBroken((d) => { d.quiz.sets[W48].questions[0].choices[3] = ''; }, /questions\[0\]\.choices: 空でない文字列の配列/);
  assertBroken((d) => { d.quiz.sets[W48].questions[0].answer = 4; d.quiz.index.sets[0].questions[0].answer = 4; }, /questions\[0\]\.answer: 0 から 3 の整数にする/);
  assertBroken((d) => { d.quiz.sets[W48].questions[0].answer = '2'; }, /questions\[0\]\.answer: 整数にする/);
  assertBroken((d) => { delete d.quiz.sets[W48].questions[0].explanation; }, /questions\[0\]\.explanation: 必須項目がない/);
});

test('クイズ: 出題のもとにした記事', () => {
  assertBroken((d) => { d.quiz.sets[W48].questions[0].article_ids = []; }, /questions\[0\]\.article_ids: 出題のもとにした記事の ID を1件以上/);
  assertBroken((d) => { d.quiz.sets[W48].questions[0].article_ids = ['2026-11-29-09']; }, /article_ids\[0\]: 記事「2026-11-29-09」が index\.json にない/);
  assertBroken((d) => { d.quiz.sets[W48].questions[0].article_ids = ['2026-11-20-01']; }, /article_ids\[0\]: 対象の週 \(2026-11-23〜2026-11-29\) の号の記事にする/);
  assertBroken((d) => { const q = d.quiz.sets[W48].questions[0]; q.field = 'ict-spectrum'; d.quiz.index.sets[0].questions[0].field = 'ict-spectrum'; }, /questions\[0\]\.field: article_ids の1件目の記事 \(2026-11-29-03\) と同じ「ict-telecom」にする/);
  assertBroken((d) => { d.quiz.sets[W48].questions[0].field = 'ict-unknown'; }, /questions\[0\]\.field: 分野「ict-unknown」が fields\.json にない/);
});

test('クイズ: 問題を区分①→区分②の順に並べていない', () => {
  assertBroken((d) => {
    const qs = d.quiz.sets[W47].questions;
    [qs[0], qs[1]] = [qs[1], qs[0]];
    qs.forEach((q, i) => { q.id = `2026-W47-0${i + 1}`; });
    d.quiz.index.sets[1].questions = qs.map(({ id, division, field, answer }) => ({ id, division, field, answer }));
  }, /quiz\/2026-W47\.json questions\[1\]\.division: 区分の順/);
});

test('クイズ: 訂正した問題があるのに updated_at が null', () => {
  assertBroken((d) => { d.quiz.sets[W48].questions[0].corrections = [{ at: '2026-12-01T08:00:00+09:00', note: '解説を直した。' }]; }, /quiz\/2026-W48\.json updated_at: 訂正した問題があるので/);
});

test('クイズ: 索引とセットのファイルが合わない', () => {
  assertBroken((d) => { d.quiz.index.sets[0].count = 9; }, /quiz\/index\.json sets\[0\]\.count: questions の数 \(10\)/);
  assertBroken((d) => { d.quiz.index.sets[0].questions.pop(); d.quiz.index.sets[0].count = 9; }, /sets\[0\]\.questions: 問題の数をセットのファイル \(10問\) と一致させる/);
  assertBroken((d) => { d.quiz.index.sets[0].questions[0].answer = 0; }, /sets\[0\]\.questions\[0\]\.answer: セットのファイルの問題と一致させる \(セットのファイル: 2\)/);
  assertBroken((d) => { d.quiz.index.sets[0].generated_at = '2026-11-30T06:00:00+09:00'; }, /sets\[0\]\.generated_at: セットのファイルと一致させる/);
  assertBroken((d) => { delete d.quiz.sets[W47]; }, /sets\[1\]\.id: セットのファイル quiz\/2026-W47\.json がない/);
  assertBroken((d) => { d.quiz.index.sets.pop(); }, /quiz\/index\.json sets: セットのファイル quiz\/2026-W47\.json が索引にない/);
});

test('クイズ: 索引の並びと latest', () => {
  assertBroken((d) => { d.quiz.index.sets.reverse(); d.quiz.index.latest = '2026-W47'; }, /sets\[1\]\.id: 新しいセットの順に並べる/);
  assertBroken((d) => { d.quiz.index.latest = '2026-W47'; }, /quiz\/index\.json latest: sets の先頭のセット ID \(2026-W48\) と一致させる/);
  assertBroken((d) => { d.quiz.index.sets = []; d.quiz.sets = {}; }, /quiz\/index\.json latest: sets が空なので null にする/);
});

test('クイズ: 文章に全角の括弧がある', () => {
  assertBroken((d) => { d.quiz.sets[W48].questions[0].explanation += '（補足）'; }, /quiz\/2026-W48\.json questions\[0\]\.explanation: 全角の括弧/);
});

test('コマンドとして実行すると、問題がなければ終了コード 0、壊れていれば 1 を返す', () => {
  const ok = spawnSync(process.execPath, [SCRIPT, '--dir', SAMPLE_DIR], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /問題は見つからなかった/);

  const dir = mkdtempSync(join(tmpdir(), 'kd-validate-'));
  try {
    cpSync(SAMPLE_DIR, dir, { recursive: true });
    const broken = sample().daily[D28];
    broken.articles[0].division = 'xyz';
    writeFileSync(join(dir, 'daily', D28), JSON.stringify(broken));
    const ng = spawnSync(process.execPath, [SCRIPT, '--dir', dir], { encoding: 'utf8' });
    assert.equal(ng.status, 1);
    assert.match(ng.stderr, /区分「xyz」が fields\.json にない/);
    assert.match(ng.stderr, /問題が \d+件 見つかった/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
