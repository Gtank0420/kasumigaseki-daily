// docs/assets/quiz.js のテスト。規則は design/gamification.md の「クイズの成績」に合わせる。
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  QUIZ_CHOICES,
  MIN_FIELD_ANSWERS,
  SCORE_CHART_SETS,
  isValidAnswer,
  recordAnswer,
  setResult,
  rate,
  practiceQuestions,
  shuffledOrder,
  computeQuizStats,
} from '../docs/assets/quiz.js';

const FIELDS = {
  divisions: [{ id: 'ict' }, { id: 'gov' }],
  fields: [
    { id: 'gov-budget', division: 'gov', order: 2 },
    { id: 'ict-spectrum', division: 'ict', order: 2 },
    { id: 'gov-politics', division: 'gov', order: 1 },
    { id: 'ict-telecom', division: 'ict', order: 1 },
  ],
};

/** 問題 n 問のセット。fieldOf(i) で i 問目の分野を決める。正解はすべて 1 */
function makeSet(id, n, fieldOf = () => 'ict-telecom') {
  return {
    id,
    from: '2026-11-23',
    to: '2026-11-29',
    count: n,
    questions: Array.from({ length: n }, (_, i) => {
      const field = fieldOf(i);
      return { id: `${id}-${String(i + 1).padStart(2, '0')}`, division: field.slice(0, 3), field, answer: 1 };
    }),
  };
}

const at = (n) => `2026-12-0${n}T07:00:00+09:00`;

describe('回答の記録', () => {
  test('isValidAnswer は 0〜3 の整数の選択肢と読める日時だけを受け付ける', () => {
    assert.equal(isValidAnswer({ choice: 0, answeredAt: at(1) }), true);
    assert.equal(isValidAnswer({ choice: QUIZ_CHOICES - 1, answeredAt: at(1) }), true);
    assert.equal(isValidAnswer({ choice: QUIZ_CHOICES, answeredAt: at(1) }), false);
    assert.equal(isValidAnswer({ choice: -1, answeredAt: at(1) }), false);
    assert.equal(isValidAnswer({ choice: '1', answeredAt: at(1) }), false);
    assert.equal(isValidAnswer({ choice: 1, answeredAt: 'yesterday' }), false);
    assert.equal(isValidAnswer(null), false);
  });

  test('recordAnswer は初めての回答だけを記録し、もとのオブジェクトを変えない', () => {
    const before = {};
    const first = recordAnswer(before, '2026-W48-01', 2, new Date('2026-11-30T22:15:42Z'));
    assert.equal(first.recorded, true);
    assert.deepEqual(first.answers, { '2026-W48-01': { choice: 2, answeredAt: '2026-12-01T07:15:42+09:00' } });
    assert.deepEqual(before, {});

    const second = recordAnswer(first.answers, '2026-W48-01', 0);
    assert.equal(second.recorded, false);
    assert.equal(second.answers, first.answers);
    assert.equal(second.answers['2026-W48-01'].choice, 2);
  });

  test('recordAnswer は読めない記録を上書きできる。範囲外の選択肢はエラーにする', () => {
    const broken = { '2026-W48-01': { choice: 9 } };
    assert.equal(recordAnswer(broken, '2026-W48-01', 1).answers['2026-W48-01'].choice, 1);
    assert.throws(() => recordAnswer({}, '2026-W48-01', 4), RangeError);
    assert.throws(() => recordAnswer({}, '2026-W48-01', 1.5), RangeError);
  });
});

describe('セットの成績', () => {
  const set = makeSet('2026-W48', 3);

  test('未着手・途中・完了', () => {
    const none = setResult(set, {});
    assert.equal(none.state, 'new');
    assert.equal(none.nextIndex, 0);
    assert.deepEqual([none.answered, none.correct, none.count], [0, 0, 3]);

    const some = setResult(set, { '2026-W48-01': { choice: 1, answeredAt: at(1) } });
    assert.equal(some.state, 'progress');
    assert.equal(some.nextIndex, 1);
    assert.deepEqual([some.answered, some.correct], [1, 1]);

    const all = setResult(set, {
      '2026-W48-01': { choice: 1, answeredAt: at(1) },
      '2026-W48-02': { choice: 0, answeredAt: at(1) },
      '2026-W48-03': { choice: 1, answeredAt: at(2) },
    });
    assert.equal(all.state, 'done');
    assert.equal(all.nextIndex, null);
    assert.deepEqual([all.answered, all.correct], [3, 2]);
    assert.deepEqual(all.questions.map((q) => q.correct), [true, false, true]);
  });

  test('飛ばして答えた問題があれば、答えていない最初の問題から続ける', () => {
    const r = setResult(set, { '2026-W48-02': { choice: 1, answeredAt: at(1) } });
    assert.equal(r.state, 'progress');
    assert.equal(r.nextIndex, 0);
  });

  test('読めない回答は答えていないものとして扱う', () => {
    const r = setResult(set, { '2026-W48-01': { choice: 7, answeredAt: at(1) } });
    assert.equal(r.state, 'new');
    assert.equal(r.questions[0].choice, null);
    assert.equal(r.questions[0].correct, null);
  });

  test('正解を訂正すると、過去の回答の正誤も変わる', () => {
    const answers = { '2026-W48-01': { choice: 3, answeredAt: at(1) } };
    assert.equal(setResult(set, answers).questions[0].correct, false);
    const corrected = structuredClone(set);
    corrected.questions[0].answer = 3;
    assert.equal(setResult(corrected, answers).questions[0].correct, true);
  });

  test('rate は答えた問題がなければ null', () => {
    assert.equal(rate(0, 0), null);
    assert.equal(rate(3, 4), 0.75);
  });
});

describe('解き直し', () => {
  const set = makeSet('2026-W48', 3);
  const answer = (choices) => Object.fromEntries(choices.map((c, i) => [`2026-W48-0${i + 1}`, { choice: c, answeredAt: at(1) }]));

  test('間違えた問題だけを出す', () => {
    const qs = practiceQuestions(setResult(set, answer([1, 0, 2])));
    assert.deepEqual(qs.map((q) => q.id), ['2026-W48-02', '2026-W48-03']);
  });

  test('全問正解なら全問を出す', () => {
    const qs = practiceQuestions(setResult(set, answer([1, 1, 1])));
    assert.deepEqual(qs.map((q) => q.id), ['2026-W48-01', '2026-W48-02', '2026-W48-03']);
  });

  test('答えていない問題が残るセットでは null', () => {
    assert.equal(practiceQuestions(setResult(set, answer([1, 0]))), null);
    assert.equal(practiceQuestions(setResult(set, {})), null);
  });
});

describe('選択肢の並べ替え', () => {
  test('0〜n−1 をちょうど1回ずつ含む', () => {
    for (let k = 0; k < 50; k += 1) {
      assert.deepEqual([...shuffledOrder()].sort(), [0, 1, 2, 3]);
    }
  });

  test('random を差し替えると順番が決まる', () => {
    assert.deepEqual(shuffledOrder(4, () => 0.999), [0, 1, 2, 3]);
    assert.deepEqual(shuffledOrder(4, () => 0), [1, 2, 3, 0]);
  });
});

describe('全体の成績', () => {
  test('セットがなければ空の成績を返す', () => {
    for (const quizIndex of [null, { schema_version: 1, latest: null, sets: [] }]) {
      const s = computeQuizStats({ answers: {}, quizIndex, fields: FIELDS });
      assert.deepEqual(s.sets, []);
      assert.equal(s.latest, null);
      assert.equal(s.hasNew, false);
      assert.equal(s.rate, null);
      assert.deepEqual(s.chart, []);
    }
  });

  test('最新のセットが未着手なら hasNew になる', () => {
    const quizIndex = { latest: '2026-W48', sets: [makeSet('2026-W48', 2), makeSet('2026-W47', 2)] };
    assert.equal(computeQuizStats({ answers: {}, quizIndex, fields: FIELDS }).hasNew, true);
    const started = { '2026-W48-01': { choice: 1, answeredAt: at(1) } };
    assert.equal(computeQuizStats({ answers: started, quizIndex, fields: FIELDS }).hasNew, false);
    // 古いセットだけを解いても、最新のセットが未着手なら点を付ける
    const old = { '2026-W47-01': { choice: 1, answeredAt: at(1) } };
    assert.equal(computeQuizStats({ answers: old, quizIndex, fields: FIELDS }).hasNew, true);
  });

  test('全体と分野別の正答率。索引にない問題の回答は数えない', () => {
    const fieldOf = (i) => ['ict-telecom', 'ict-telecom', 'ict-telecom', 'gov-budget', 'gov-budget'][i];
    const quizIndex = { latest: '2026-W48', sets: [makeSet('2026-W48', 5, fieldOf)] };
    const answers = {
      '2026-W48-01': { choice: 1, answeredAt: at(1) },
      '2026-W48-02': { choice: 1, answeredAt: at(1) },
      '2026-W48-03': { choice: 0, answeredAt: at(1) },
      '2026-W48-04': { choice: 1, answeredAt: at(1) },
      '2026-W48-05': { choice: 2, answeredAt: at(1) },
      '2026-W40-01': { choice: 1, answeredAt: at(1) },
    };
    const s = computeQuizStats({ answers, quizIndex, fields: FIELDS });
    assert.deepEqual([s.answered, s.correct], [5, 3]);
    assert.equal(s.rate, 0.6);

    // 区分の順、分野の order の順に並べる
    assert.deepEqual(s.fields.map((f) => f.id), ['ict-telecom', 'ict-spectrum', 'gov-politics', 'gov-budget']);
    const byId = Object.fromEntries(s.fields.map((f) => [f.id, f]));
    assert.deepEqual([byId['ict-telecom'].answered, byId['ict-telecom'].correct], [3, 2]);
    assert.equal(byId['ict-telecom'].rate, 2 / 3);
    // 答えた問題が MIN_FIELD_ANSWERS 未満の分野は、数だけを出して正答率は出さない
    assert.equal(MIN_FIELD_ANSWERS, 3);
    assert.deepEqual([byId['gov-budget'].answered, byId['gov-budget'].correct, byId['gov-budget'].rate], [2, 1, null]);
    assert.deepEqual([byId['ict-spectrum'].answered, byId['ict-spectrum'].rate], [0, null]);
  });

  test('得点の棒グラフは、答えたセットのうち新しい8つを古い順に並べる', () => {
    const ids = Array.from({ length: 11 }, (_, i) => `2026-W${String(48 - i).padStart(2, '0')}`); // 新しい順
    const quizIndex = { latest: ids[0], sets: ids.map((id) => makeSet(id, 1)) };
    // 最新のセット (W48) は未着手。ほかは1問ずつ答えた
    const answers = Object.fromEntries(ids.slice(1).map((id) => [`${id}-01`, { choice: 1, answeredAt: at(1) }]));
    const { chart } = computeQuizStats({ answers, quizIndex, fields: FIELDS });
    assert.equal(chart.length, SCORE_CHART_SETS);
    assert.deepEqual(chart.map((s) => s.id), ids.slice(1, 1 + SCORE_CHART_SETS).reverse());
  });

  test('サンプルのクイズの索引で計算できる', () => {
    const quizIndex = JSON.parse(readFileSync(new URL('../docs/data-sample/quiz/index.json', import.meta.url), 'utf8'));
    const fields = JSON.parse(readFileSync(new URL('../docs/data-sample/fields.json', import.meta.url), 'utf8'));
    const first = quizIndex.sets[0].questions[0];
    const answers = { [first.id]: { choice: first.answer, answeredAt: at(1) } };
    const s = computeQuizStats({ answers, quizIndex, fields });
    assert.equal(s.latest.id, quizIndex.latest);
    assert.equal(s.latest.state, 'progress');
    assert.deepEqual([s.answered, s.correct], [1, 1]);
    assert.equal(s.fields.length, fields.fields.length);
  });
});
