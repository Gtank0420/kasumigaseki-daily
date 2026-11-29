// 過去の記事の絞り込み (docs/assets/archive-filter.js) のテスト。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_FILTER, filterArchive, isFiltered, normalizeText, queryTerms } from '../docs/assets/archive-filter.js';

const index = {
  latest: '2026-11-29',
  days: [
    {
      date: '2026-11-29',
      articles: [
        { id: '2026-11-29-01', division: 'ict', field: 'ict-spectrum', title: '周波数の再割当てに関する省令改正案' },
        { id: '2026-11-29-02', division: 'ict', field: 'ict-ai-infra', title: 'AI データセンターの地方分散' },
        { id: '2026-11-29-03', division: 'gov', field: 'gov-economy', title: '消費者物価の上昇率が縮小' },
      ],
    },
    {
      date: '2026-11-28',
      articles: [
        { id: '2026-11-28-01', division: 'ict', field: 'ict-spectrum', title: '電波の利用料の見直し' },
        { id: '2026-11-28-02', division: 'gov', field: 'gov-budget', title: '来年度予算の編成' },
      ],
    },
  ],
};

const ids = (result) => result.days.flatMap((d) => d.articles.map((a) => a.id));
const filter = (patch) => ({ ...DEFAULT_FILTER, ...patch });

test('絞り込まなければ、すべての記事を索引の順に返す', () => {
  const r = filterArchive(index, DEFAULT_FILTER);
  assert.equal(r.total, 5);
  assert.equal(r.matched, 5);
  assert.deepEqual(r.days.map((d) => d.day.date), ['2026-11-29', '2026-11-28']);
});

test('区分で絞り込む', () => {
  assert.deepEqual(ids(filterArchive(index, filter({ division: 'gov' }))), ['2026-11-29-03', '2026-11-28-02']);
});

test('分野で絞り込む', () => {
  assert.deepEqual(ids(filterArchive(index, filter({ field: 'ict-spectrum' }))), ['2026-11-29-01', '2026-11-28-01']);
});

test('未読のみに絞り込む。記事が残らない日は返さない', () => {
  const read = new Set(['2026-11-28-01', '2026-11-28-02', '2026-11-29-02']);
  const r = filterArchive(index, filter({ unreadOnly: true }), read);
  assert.deepEqual(ids(r), ['2026-11-29-01', '2026-11-29-03']);
  assert.deepEqual(r.days.map((d) => d.day.date), ['2026-11-29']);
  assert.equal(r.total, 5);
  assert.equal(r.matched, 2);
});

test('タイトルの文字列で検索する。空白で区切った語はすべてを含むものだけを残す', () => {
  assert.deepEqual(ids(filterArchive(index, filter({ query: '省令' }))), ['2026-11-29-01']);
  assert.deepEqual(ids(filterArchive(index, filter({ query: '周波数　省令' }))), ['2026-11-29-01']);
  assert.deepEqual(ids(filterArchive(index, filter({ query: '周波数 予算' }))), []);
});

test('検索は全角と半角、大文字と小文字を区別しない', () => {
  assert.deepEqual(ids(filterArchive(index, filter({ query: 'ａｉ' }))), ['2026-11-29-02']);
  assert.deepEqual(ids(filterArchive(index, filter({ query: 'ai' }))), ['2026-11-29-02']);
  assert.equal(normalizeText('  ＡＢＣ　 def '), 'abc def');
});

test('条件を組み合わせる', () => {
  const read = new Set(['2026-11-29-01']);
  assert.deepEqual(ids(filterArchive(index, filter({ division: 'ict', field: 'ict-spectrum', unreadOnly: true }), read)), ['2026-11-28-01']);
});

test('空の索引では何も返さない', () => {
  assert.deepEqual(filterArchive({ latest: null, days: [] }, DEFAULT_FILTER), { days: [], total: 0, matched: 0 });
});

test('isFiltered は初期値から変わっているかを返す。空白だけの検索語は条件にしない', () => {
  assert.equal(isFiltered(DEFAULT_FILTER), false);
  assert.equal(isFiltered(filter({ query: '  ' })), false);
  assert.equal(isFiltered(filter({ query: 'a' })), true);
  assert.equal(isFiltered(filter({ unreadOnly: true })), true);
  assert.equal(isFiltered(filter({ division: 'ict' })), true);
  assert.deepEqual(queryTerms(''), []);
});
