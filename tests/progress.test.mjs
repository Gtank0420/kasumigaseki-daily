// docs/assets/progress.js のテスト。値は design/gamification.md の表に合わせる。
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  XP_PER_ARTICLE,
  LATEST_BONUS,
  TITLES,
  xpForLevel,
  overallLevel,
  fieldLevel,
  titleFor,
  indexArticles,
  articleXp,
  collectReads,
  streaks,
  dailyCounts,
  computeProgress,
  diffProgress,
  xpOfRead,
} from '../docs/assets/progress.js';
import { jstIsoString } from '../docs/assets/dates.js';

const FIELDS = {
  divisions: [
    { id: 'ict', label: '区分①', short: '情報通信行政' },
    { id: 'gov', label: '区分②', short: '行政官の基礎' },
  ],
  fields: [
    { id: 'ict-telecom', division: 'ict', order: 1, name: '電気通信事業・競争政策', short: '通信事業' },
    { id: 'ict-spectrum', division: 'ict', order: 2, name: '電波・周波数', short: '電波' },
    { id: 'ict-security', division: 'ict', order: 3, name: 'サイバーセキュリティ', short: 'サイバー' },
    { id: 'gov-politics', division: 'gov', order: 1, name: '政治・国会', short: '政治' },
    { id: 'gov-budget', division: 'gov', order: 2, name: '予算・財政・税制', short: '財政' },
  ],
};

/** 索引を作る。days は [date, generated_at, [[division, field], ...]] を古い順に並べる */
function makeIndex(days) {
  const list = days.map(([date, generatedAt, articles]) => ({
    date,
    generated_at: generatedAt,
    updated_at: null,
    articles: articles.map(([division, field], i) => ({
      id: `${date}-${String(i + 1).padStart(2, '0')}`,
      division,
      field,
      title: 't',
      read_minutes: 3,
    })),
    weekly_materials: [],
  })).reverse();
  return { schema_version: 1, latest: list[0]?.date ?? null, days: list };
}

const read = (readAt) => ({ readAt });

describe('総合レベル', () => {
  // design/gamification.md「総合レベル」の表
  const table = [
    [2, 50],
    [5, 500],
    [10, 2250],
    [20, 9500],
    [30, 21750],
    [40, 39000],
  ];

  for (const [level, xp] of table) {
    test(`Lv.${level} には累計 ${xp} XP で到達する`, () => {
      assert.equal(xpForLevel(level, 25), xp);
      assert.equal(overallLevel(xp).level, level);
      assert.equal(overallLevel(xp - 1).level, level - 1);
    });
  }

  test('0 XP は Lv.1 で、次のレベルまで 50 XP', () => {
    const info = overallLevel(0);
    assert.equal(info.level, 1);
    assert.equal(info.toNext, 50);
    assert.equal(info.ratio, 0);
  });

  test('レベルの途中の進み具合', () => {
    const info = overallLevel(600); // Lv.5 (500) と Lv.6 (750) の間
    assert.equal(info.level, 5);
    assert.equal(info.floor, 500);
    assert.equal(info.next, 750);
    assert.equal(info.into, 100);
    assert.equal(info.span, 250);
    assert.equal(info.toNext, 150);
    assert.equal(info.ratio, 0.4);
  });

  test('すべての境目で、レベルが1つずつ上がる', () => {
    for (let level = 1; level <= 120; level += 1) {
      const threshold = xpForLevel(level, 25);
      assert.equal(overallLevel(threshold).level, level);
      if (level > 1) assert.equal(overallLevel(threshold - 1).level, level - 1);
    }
  });
});

describe('称号', () => {
  // design/gamification.md「称号」の表
  const table = [
    [1, 4, '内定者'],
    [5, 9, '係員'],
    [10, 14, '主任'],
    [15, 19, '係長'],
    [20, 29, '課長補佐'],
    [30, 39, '室長'],
    [40, 49, '課長'],
    [50, 59, '審議官'],
    [60, 69, '局長'],
    [70, 200, '事務次官'],
  ];

  for (const [from, to, title] of table) {
    test(`Lv.${from}〜${to} は「${title}」`, () => {
      assert.equal(titleFor(from), title);
      assert.equal(titleFor(to), title);
    });
  }

  test('称号の定数は minLevel の小さい順に並んでいる', () => {
    const levels = TITLES.map((t) => t.minLevel);
    assert.deepEqual(levels, [...levels].sort((a, b) => a - b));
    assert.equal(levels[0], 1);
  });

  test('総合レベルの結果に称号が入る', () => {
    assert.equal(overallLevel(500).title, '係員');
  });
});

describe('分野別レベル', () => {
  // design/gamification.md「分野別レベル」の表
  const table = [
    [2, 20],
    [5, 200],
    [10, 900],
    [15, 2100],
  ];

  for (const [level, xp] of table) {
    test(`Lv.${level} には累計 ${xp} XP で到達する`, () => {
      assert.equal(xpForLevel(level, 10), xp);
      assert.equal(fieldLevel(xp).level, level);
      assert.equal(fieldLevel(xp - 1).level, level - 1);
    });
  }

  test('区分① の記事を最新号のうちに読む件数の目安と合う', () => {
    const perArticle = XP_PER_ARTICLE.ict + LATEST_BONUS;
    assert.equal(fieldLevel(perArticle * 1).level, 2);
    assert.equal(fieldLevel(perArticle * 10).level, 5);
    assert.equal(fieldLevel(perArticle * 45).level, 10);
    assert.equal(fieldLevel(perArticle * 105).level, 15);
  });
});

describe('経験値', () => {
  const index = makeIndex([
    ['2026-11-28', '2026-11-28T06:25:00+09:00', [['ict', 'ict-telecom'], ['gov', 'gov-politics']]],
    ['2026-11-29', '2026-11-29T06:20:00+09:00', [['ict', 'ict-spectrum'], ['gov', 'gov-budget']]],
  ]);
  const articles = indexArticles(index);

  test('区分① は 15 XP、区分② は 10 XP、最新号ボーナスは 5 XP', () => {
    assert.deepEqual(XP_PER_ARTICLE, { ict: 15, gov: 10 });
    assert.equal(LATEST_BONUS, 5);
  });

  test('次の号の generated_at より前に読めばボーナスが付く', () => {
    const a = articles.get('2026-11-28-01');
    assert.deepEqual(articleXp(a, '2026-11-29T06:19:59+09:00'), { base: 15, bonus: 5, total: 20 });
  });

  test('次の号が出たあとに読むとボーナスは付かない', () => {
    const a = articles.get('2026-11-28-01');
    assert.deepEqual(articleXp(a, '2026-11-29T06:20:00+09:00'), { base: 15, bonus: 0, total: 15 });
    assert.equal(articleXp(articles.get('2026-11-28-02'), '2026-11-30T08:00:00+09:00').total, 10);
  });

  test('日付ではなく号で判定する: 翌朝、次の号の生成前に読んでもボーナスが付く', () => {
    const a = articles.get('2026-11-28-02');
    assert.equal(articleXp(a, '2026-11-29T05:30:00+09:00').bonus, 5);
  });

  test('次の号がまだなければボーナスが付く', () => {
    const a = articles.get('2026-11-29-02');
    assert.equal(articles.get('2026-11-29-01').nextIssueAt, null);
    assert.deepEqual(articleXp(a, '2026-12-05T21:00:00+09:00'), { base: 10, bonus: 5, total: 15 });
  });

  test('生成に失敗した日があっても、そのとき最新だった号ならボーナスが付く', () => {
    const gap = makeIndex([
      ['2026-11-26', '2026-11-26T06:20:00+09:00', [['ict', 'ict-telecom']]],
      // 11月27日は生成に失敗した
      ['2026-11-28', '2026-11-28T06:20:00+09:00', [['ict', 'ict-telecom']]],
    ]);
    const a = indexArticles(gap).get('2026-11-26-01');
    assert.equal(articleXp(a, '2026-11-27T20:00:00+09:00').bonus, 5);
    assert.equal(articleXp(a, '2026-11-28T07:00:00+09:00').bonus, 0);
  });

  test('index.json の days が並んでいなくても、次の号を日付で求める', () => {
    const shuffled = { ...index, days: [...index.days].reverse() };
    assert.equal(indexArticles(shuffled).get('2026-11-28-01').nextIssueAt, Date.parse('2026-11-29T06:20:00+09:00'));
  });

  test('1日の目安: 区分① 4件・区分② 3件を最新号のうちに読むと 125 XP', () => {
    const day = makeIndex([
      ['2026-11-30', '2026-11-30T06:20:00+09:00', [
        ['ict', 'ict-telecom'], ['ict', 'ict-spectrum'], ['ict', 'ict-security'], ['ict', 'ict-telecom'],
        ['gov', 'gov-politics'], ['gov', 'gov-budget'], ['gov', 'gov-politics'],
      ]],
    ]);
    const reads = Object.fromEntries(day.days[0].articles.map((a) => [a.id, read('2026-11-30T07:30:00+09:00')]));
    const p = computeProgress({ reads, index: day, fields: FIELDS, today: '2026-11-30' });
    assert.equal(p.totalXp, 125);
    assert.equal(p.overall.level, 2);
  });
});

describe('集計の対象', () => {
  const index = makeIndex([
    ['2026-11-29', '2026-11-29T06:20:00+09:00', [['ict', 'ict-spectrum'], ['gov', 'gov-budget']]],
  ]);

  test('index.json にない記事 ID の既読は含めない', () => {
    const reads = {
      '2026-11-29-01': read('2026-11-29T07:00:00+09:00'),
      '2026-10-01-01': read('2026-10-01T07:00:00+09:00'),
    };
    const p = computeProgress({ reads, index, fields: FIELDS, today: '2026-11-29' });
    assert.equal(p.readCount, 1);
    assert.equal(p.totalXp, 20);
    assert.deepEqual([...p.readIds], ['2026-11-29-01']);
    assert.equal(p.streak.longest, 1);
  });

  test('readAt が読めない既読は含めない', () => {
    const reads = { '2026-11-29-01': read('きのう'), '2026-11-29-02': {} };
    const p = computeProgress({ reads, index, fields: FIELDS, today: '2026-11-29' });
    assert.equal(p.readCount, 0);
    assert.equal(p.totalXp, 0);
  });

  test('既読データを書き換えない', () => {
    const reads = { '2026-11-29-01': read('2026-11-29T07:00:00+09:00') };
    const copy = structuredClone(reads);
    computeProgress({ reads, index, fields: FIELDS, today: '2026-11-29' });
    assert.deepEqual(reads, copy);
  });

  test('既読を取り消すと、その記事の XP も消える', () => {
    const reads = { '2026-11-29-01': read('2026-11-29T07:00:00+09:00'), '2026-11-29-02': read('2026-11-29T07:05:00+09:00') };
    const before = computeProgress({ reads, index, fields: FIELDS, today: '2026-11-29' });
    const { ['2026-11-29-01']: _removed, ...rest } = reads;
    const after = computeProgress({ reads: rest, index, fields: FIELDS, today: '2026-11-29' });
    assert.equal(before.totalXp - after.totalXp, 20);
  });

  test('空の本番データ (記事なし) でも計算できる', () => {
    const empty = { schema_version: 1, latest: null, last_generated_at: null, days: [] };
    const p = computeProgress({ reads: {}, index: empty, fields: FIELDS, today: '2026-11-29' });
    assert.equal(p.overall.level, 1);
    assert.equal(p.overall.title, '内定者');
    assert.equal(p.latest.complete, false);
    assert.deepEqual(p.weak, { ict: null, gov: null });
    assert.equal(p.daily.length, 30);
  });

  test('collectReads は読んだ順に並べ、日本時間の日付を付ける', () => {
    const list = collectReads({
      '2026-11-29-02': read('2026-11-29T08:00:00+09:00'),
      '2026-11-29-01': read('2026-11-28T15:30:00Z'), // 日本時間では 11月29日 0:30
    }, indexArticles(index));
    assert.deepEqual(list.map((e) => e.id), ['2026-11-29-01', '2026-11-29-02']);
    assert.equal(list[0].readDate, '2026-11-29');
  });

  test('xpOfRead は記事1件の XP を返し、対象外なら null', () => {
    const reads = { '2026-11-29-02': read('2026-11-29T08:00:00+09:00') };
    assert.equal(xpOfRead('2026-11-29-02', reads, index).total, 15);
    assert.equal(xpOfRead('2026-11-29-01', reads, index), null);
  });
});

describe('分野別の集計', () => {
  const index = makeIndex([
    ['2026-11-28', '2026-11-28T06:20:00+09:00', [['ict', 'ict-spectrum'], ['ict', 'ict-spectrum'], ['gov', 'gov-budget']]],
    ['2026-11-29', '2026-11-29T06:20:00+09:00', [['ict', 'ict-telecom']]],
  ]);
  const reads = {
    '2026-11-28-01': read('2026-11-28T07:00:00+09:00'), // 15 + 5
    '2026-11-28-02': read('2026-11-29T07:00:00+09:00'), // 15 (次の号のあと)
    '2026-11-28-03': read('2026-11-28T07:10:00+09:00'), // 10 + 5
  };
  const p = computeProgress({ reads, index, fields: FIELDS, today: '2026-11-29' });
  const byId = new Map(p.fields.map((f) => [f.id, f]));

  test('分野ごとに XP (最新号ボーナスを含む) と既読数を合計する', () => {
    assert.equal(byId.get('ict-spectrum').xp, 35);
    assert.equal(byId.get('ict-spectrum').readCount, 2);
    assert.equal(byId.get('ict-spectrum').level, 2);
    assert.equal(byId.get('gov-budget').xp, 15);
    assert.equal(byId.get('gov-budget').level, 1);
    assert.equal(byId.get('ict-telecom').xp, 0);
    assert.equal(byId.get('ict-telecom').level, 1);
  });

  test('分野は区分の順、その中で order の順に並ぶ', () => {
    assert.deepEqual(p.fields.map((f) => f.id), ['ict-telecom', 'ict-spectrum', 'ict-security', 'gov-politics', 'gov-budget']);
  });

  test('区分ごとにまとめる', () => {
    const ict = p.divisions.find((d) => d.id === 'ict');
    assert.equal(ict.fields.length, 3);
    assert.equal(ict.xp, 35);
    assert.equal(ict.readCount, 2);
  });

  test('レーダーチャートの軸の最大値は最低 5、それより高い分野があればそれに合わせる', () => {
    assert.equal(p.divisions.find((d) => d.id === 'ict').radarMax, 5);
    const many = {};
    const bigIndex = makeIndex(Array.from({ length: 60 }, (_, i) => {
      const date = new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10);
      return [date, `${date}T06:20:00+09:00`, [['ict', 'ict-spectrum']]];
    }));
    for (const day of bigIndex.days) many[day.articles[0].id] = read(`${day.date}T07:00:00+09:00`);
    const q = computeProgress({ reads: many, index: bigIndex, fields: FIELDS, today: '2026-10-30' });
    // 60件 × 20 XP = 1,200 XP → Lv.11 (1,100)
    assert.equal(q.fields.find((f) => f.id === 'ict-spectrum').level, 11);
    assert.equal(q.divisions.find((d) => d.id === 'ict').radarMax, 11);
    assert.equal(q.divisions.find((d) => d.id === 'gov').radarMax, 5);
  });
});

describe('連続日数', () => {
  test('今日から続いている日数', () => {
    assert.deepEqual(streaks(['2026-11-27', '2026-11-28', '2026-11-29'], '2026-11-29'), { current: 3, longest: 3 });
  });

  test('今日まだ読んでいなくても、昨日まで続いていれば数える', () => {
    assert.equal(streaks(['2026-11-27', '2026-11-28'], '2026-11-29').current, 2);
  });

  test('昨日も読んでいなければ 0', () => {
    assert.equal(streaks(['2026-11-26', '2026-11-27'], '2026-11-29').current, 0);
  });

  test('途切れたところで止める。最長連続日数は別に数える', () => {
    const dates = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-10', '2026-11-28', '2026-11-29'];
    assert.deepEqual(streaks(dates, '2026-11-29'), { current: 2, longest: 4 });
  });

  test('月と年の境目をまたいで数える', () => {
    assert.deepEqual(streaks(['2026-12-30', '2026-12-31', '2027-01-01'], '2027-01-01'), { current: 3, longest: 3 });
  });

  test('読んだ日がなければ 0', () => {
    assert.deepEqual(streaks([], '2026-11-29'), { current: 0, longest: 0 });
  });

  test('読んだ日は readAt の日本時間の日付で決める', () => {
    const index = makeIndex([
      ['2026-11-28', '2026-11-28T06:20:00+09:00', [['ict', 'ict-telecom'], ['gov', 'gov-budget']]],
    ]);
    const reads = {
      '2026-11-28-01': read('2026-11-28T23:50:00+09:00'),
      '2026-11-28-02': read('2026-11-28T15:10:00Z'), // 日本時間 11月29日 0:10
    };
    const p = computeProgress({ reads, index, fields: FIELDS, today: '2026-11-29' });
    assert.deepEqual(p.streak, { current: 2, longest: 2 });
  });

  test('同じ日に何件読んでも1日と数える', () => {
    assert.deepEqual(streaks(['2026-11-29', '2026-11-29'], '2026-11-29'), { current: 1, longest: 1 });
  });
});

describe('最近30日の既読数', () => {
  test('古い日から30日分を並べ、範囲外の日は数えない', () => {
    const entries = [
      { readDate: '2026-11-29' },
      { readDate: '2026-11-29' },
      { readDate: '2026-10-31' },
      { readDate: '2026-10-30' }, // 30日より前
    ];
    const list = dailyCounts(entries, '2026-11-29');
    assert.equal(list.length, 30);
    assert.deepEqual(list[0], { date: '2026-10-31', count: 1 });
    assert.deepEqual(list[29], { date: '2026-11-29', count: 2 });
    assert.equal(list.reduce((s, d) => s + d.count, 0), 3);
  });
});

describe('手薄な分野', () => {
  test('候補の中で分野別 XP が最も少ない分野を、区分ごとに選ぶ', () => {
    const index = makeIndex([
      ['2026-11-29', '2026-11-29T06:20:00+09:00', [
        ['ict', 'ict-telecom'], ['ict', 'ict-spectrum'], ['ict', 'ict-spectrum'], ['gov', 'gov-politics'], ['gov', 'gov-budget'],
      ]],
    ]);
    const reads = {
      '2026-11-29-01': read('2026-11-29T07:00:00+09:00'), // 通信事業 20 XP
      '2026-11-29-02': read('2026-11-29T07:01:00+09:00'), // 電波 20 XP (未読がもう1件ある)
      '2026-11-29-04': read('2026-11-29T07:02:00+09:00'), // 政治 15 XP
    };
    const p = computeProgress({ reads, index, fields: FIELDS, today: '2026-11-29' });
    // 通信事業は未読がないので候補外。電波 (20) が残る。サイバーは記事がないので候補外
    assert.equal(p.weak.ict.id, 'ict-spectrum');
    assert.equal(p.weak.gov.id, 'gov-budget');
  });

  test('同じ XP なら order の小さい分野を選ぶ', () => {
    const index = makeIndex([
      ['2026-11-29', '2026-11-29T06:20:00+09:00', [['ict', 'ict-security'], ['ict', 'ict-spectrum'], ['ict', 'ict-telecom']]],
    ]);
    const p = computeProgress({ reads: {}, index, fields: FIELDS, today: '2026-11-29' });
    assert.equal(p.weak.ict.id, 'ict-telecom');
    assert.equal(p.weak.gov, null);
  });

  test('過去30日より前の号の未読は候補にしない', () => {
    const index = makeIndex([
      ['2026-10-30', '2026-10-30T06:20:00+09:00', [['ict', 'ict-security']]],
      ['2026-10-31', '2026-10-31T06:20:00+09:00', [['ict', 'ict-spectrum']]],
    ]);
    const p = computeProgress({ reads: {}, index, fields: FIELDS, today: '2026-11-29' });
    assert.equal(p.weak.ict.id, 'ict-spectrum');
    const later = computeProgress({ reads: {}, index, fields: FIELDS, today: '2026-11-30' });
    assert.equal(later.weak.ict, null);
  });

  test('選んだ分野の未読の記事が最新号にあれば「おすすめ」にする', () => {
    const index = makeIndex([
      ['2026-11-28', '2026-11-28T06:20:00+09:00', [['ict', 'ict-telecom']]],
      ['2026-11-29', '2026-11-29T06:20:00+09:00', [['ict', 'ict-spectrum'], ['ict', 'ict-telecom'], ['gov', 'gov-budget']]],
    ]);
    const reads = { '2026-11-29-01': read('2026-11-29T07:00:00+09:00') };
    const p = computeProgress({ reads, index, fields: FIELDS, today: '2026-11-29' });
    assert.equal(p.weak.ict.id, 'ict-telecom');
    assert.deepEqual([...p.recommendedIds].sort(), ['2026-11-29-02', '2026-11-29-03']);
  });

  test('選んだ分野の記事が最新号になければ「おすすめ」は付かない', () => {
    const index = makeIndex([
      ['2026-11-28', '2026-11-28T06:20:00+09:00', [['ict', 'ict-security']]],
      ['2026-11-29', '2026-11-29T06:20:00+09:00', [['ict', 'ict-spectrum']]],
    ]);
    const reads = { '2026-11-29-01': read('2026-11-29T07:00:00+09:00') };
    const p = computeProgress({ reads, index, fields: FIELDS, today: '2026-11-29' });
    assert.equal(p.weak.ict.id, 'ict-security');
    assert.equal(p.recommendedIds.size, 0);
  });
});

describe('既読の前後の変化', () => {
  const index = makeIndex([
    ['2026-11-29', '2026-11-29T06:20:00+09:00', [['ict', 'ict-spectrum'], ['ict', 'ict-spectrum'], ['gov', 'gov-budget']]],
  ]);
  const at = '2026-11-29T07:00:00+09:00';
  const progress = (ids) => computeProgress({
    reads: Object.fromEntries(ids.map((id) => [id, read(at)])),
    index,
    fields: FIELDS,
    today: '2026-11-29',
  });

  test('得た XP と、上がった分野別レベル', () => {
    const d = diffProgress(progress([]), progress(['2026-11-29-01']));
    assert.equal(d.xpGained, 20);
    assert.equal(d.overallUp, null);
    assert.deepEqual(d.fieldUps.map((f) => [f.id, f.level]), [['ict-spectrum', 2]]);
    assert.equal(d.completed, false);
  });

  test('総合レベルが上がり、最新号をすべて読んだ', () => {
    const d = diffProgress(progress(['2026-11-29-01', '2026-11-29-02']), progress(['2026-11-29-01', '2026-11-29-02', '2026-11-29-03']));
    assert.equal(d.xpGained, 15);
    assert.equal(d.overallUp.level, 2); // 40 → 55 XP
    assert.equal(d.overallUp.title, '内定者');
    assert.equal(d.overallUp.titleChanged, false);
    assert.equal(d.completed, true);
  });

  test('取り消しでは XP が減り、レベルアップは出ない', () => {
    const d = diffProgress(progress(['2026-11-29-01']), progress([]));
    assert.equal(d.xpGained, -20);
    assert.equal(d.overallUp, null);
    assert.deepEqual(d.fieldUps, []);
    assert.equal(d.completed, false);
  });
});

describe('日本時間の日時', () => {
  test('+09:00 付きの ISO 8601 にする', () => {
    assert.equal(jstIsoString(new Date('2026-11-29T22:42:10.123Z')), '2026-11-30T07:42:10+09:00');
  });
});
