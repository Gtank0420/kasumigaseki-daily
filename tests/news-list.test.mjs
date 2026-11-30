// ニュース画面の一覧 (docs/assets/news-list.js) のテスト。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ALL, DEFAULT_FILTER, NEWS_TABS, PAGE_SIZE, SWIPE, adjacentNewsTab, dayHeading, findNewsTab, groupByDay, isFiltered,
  listArticles, newsTabOfField, newsTabOrder, normalizeText, queryTerms, splitContinuation, swipeAxis, swipeStep, weeklyMaterials,
} from '../docs/assets/news-list.js';

// 同じ日の中の記事は、わざと ID の順に並べていない
const index = {
  latest: '2026-11-29',
  days: [
    {
      date: '2026-11-29',
      articles: [
        { id: '2026-11-29-03', division: 'gov', field: 'gov-economy', title: '消費者物価の上昇率が縮小' },
        { id: '2026-11-29-01', division: 'ict', field: 'ict-spectrum', title: '周波数の再割当てに関する省令改正案' },
        { id: '2026-11-29-02', division: 'ict', field: 'ict-ai-infra', title: 'AI データセンターの地方分散' },
      ],
      weekly_materials: [{ title: '白書', url: 'https://example.com/a' }],
    },
    {
      date: '2026-11-28',
      articles: [
        { id: '2026-11-28-01', division: 'ict', field: 'ict-spectrum', title: '電波の利用料の見直し' },
        { id: '2026-11-28-02', division: 'gov', field: 'gov-budget', title: '来年度予算の編成' },
      ],
      weekly_materials: [],
    },
    {
      date: '2026-11-20',
      articles: [{ id: '2026-11-20-01', division: 'ict', field: 'ict-spectrum', title: '周波数オークションの検討' }],
      weekly_materials: [{ title: '古い資料', url: 'https://example.com/b' }],
    },
  ],
};

const ids = (items) => items.map((x) => x.article.id);
const filter = (patch) => ({ ...DEFAULT_FILTER, ...patch });

test('すべてのタブは、号の日付の新しい順に、同じ日の中は記事 ID の順に並べる', () => {
  const { items, total } = listArticles(index, ALL);
  assert.deepEqual(ids(items), ['2026-11-29-01', '2026-11-29-02', '2026-11-29-03', '2026-11-28-01', '2026-11-28-02', '2026-11-20-01']);
  assert.equal(total, 6);
  assert.deepEqual(items.map((x) => x.date), ['2026-11-29', '2026-11-29', '2026-11-29', '2026-11-28', '2026-11-28', '2026-11-20']);
});

test('索引の days の順が崩れていても、新しい日付から並べる', () => {
  const shuffled = { days: [index.days[2], index.days[0], index.days[1]] };
  assert.deepEqual(ids(listArticles(shuffled, ALL).items), ids(listArticles(index, ALL).items));
});

test('分野のタブは、タブに入れた分野の記事だけを返す', () => {
  assert.deepEqual(ids(listArticles(index, ['ict-spectrum']).items), ['2026-11-29-01', '2026-11-28-01', '2026-11-20-01']);
  assert.deepEqual(ids(listArticles(index, ['ict-spectrum', 'ict-ai-infra']).items), ['2026-11-29-01', '2026-11-29-02', '2026-11-28-01', '2026-11-20-01']);
  assert.deepEqual(listArticles(index, ['ict-postal']), { items: [], total: 0 });
});

for (const dir of ['data', 'data-sample']) {
  test(`fields.json (${dir}) のどの分野も、区分の同じタブのどれか1つだけに入っている`, () => {
    const fields = JSON.parse(readFileSync(new URL(`../docs/${dir}/fields.json`, import.meta.url), 'utf8'));
    const known = new Map(fields.fields.map((f) => [f.id, f]));
    for (const f of fields.fields) {
      const tabs = NEWS_TABS.filter((t) => t.fields.includes(f.id));
      assert.equal(tabs.length, 1, `分野「${f.id}」が入っているタブの数が ${tabs.length}`);
      assert.equal(tabs[0].division, f.division, `分野「${f.id}」の区分とタブ「${tabs[0].id}」の区分が違う`);
    }
    for (const t of NEWS_TABS) {
      for (const id of t.fields) assert.ok(known.has(id), `タブ「${t.id}」の分野「${id}」が fields.json にない`);
    }
  });
}

test('タブは区分①から区分②の順に並び、ID は重複しない', () => {
  assert.deepEqual(NEWS_TABS.map((t) => t.division), ['ict', 'ict', 'ict', 'ict', 'gov', 'gov', 'gov']);
  assert.equal(new Set(NEWS_TABS.map((t) => t.id)).size, NEWS_TABS.length);
  assert.ok(!NEWS_TABS.some((t) => t.id === ALL));
});

test('タブ ID と分野 ID からタブを引く', () => {
  assert.equal(findNewsTab('telecom-postal').label, '通信・郵政');
  assert.equal(findNewsTab('ict-telecom'), null);
  assert.equal(newsTabOfField('ict-postal').id, 'telecom-postal');
  assert.equal(newsTabOfField('gov-digital-growth').id, 'economy-finance');
  assert.equal(newsTabOfField('unknown'), null);
});

test('タブの並びは「すべて」→ 区分①のタブ → 区分②のタブ', () => {
  const fieldsJson = JSON.parse(readFileSync(new URL('../docs/data/fields.json', import.meta.url), 'utf8'));
  assert.deepEqual(newsTabOrder(fieldsJson.divisions), [
    ALL, 'telecom-postal', 'spectrum-broadcast', 'net-ai', 'research-intl', 'politics-admin', 'economy-finance', 'diplomacy',
  ]);
  // 区分の順を入れ替えると、タブの並びも入れ替わる
  assert.deepEqual(newsTabOrder([{ id: 'gov' }, { id: 'ict' }]).slice(0, 2), [ALL, 'politics-admin']);
});

test('横に払って移る先は隣のタブで、端からは回り込まない', () => {
  const order = [ALL, 'a', 'b'];
  assert.equal(adjacentNewsTab(order, ALL, 1), 'a');
  assert.equal(adjacentNewsTab(order, 'a', -1), ALL);
  assert.equal(adjacentNewsTab(order, 'a', 1), 'b');
  assert.equal(adjacentNewsTab(order, ALL, -1), null);
  assert.equal(adjacentNewsTab(order, 'b', 1), null);
  assert.equal(adjacentNewsTab(order, 'unknown', 1), null);
});

test('指が少し動くまでは向きを決めず、決めたら大きく動いた方を向きにする', () => {
  assert.equal(swipeAxis(3, 4), null);
  assert.equal(swipeAxis(SWIPE.lock, 0), 'x');
  assert.equal(swipeAxis(-8, 7), 'x');
  assert.equal(swipeAxis(6, -9), 'y');
  // 斜め45度ちょうどは縦とみなし、スクロールを止めない
  assert.equal(swipeAxis(10, 10), 'y');
});

test('横に十分動き、横の移動が縦の2倍以上のときだけ切り替える', () => {
  assert.equal(swipeStep(-SWIPE.distance, 0), 1);
  assert.equal(swipeStep(SWIPE.distance, 0), -1);
  assert.equal(swipeStep(-(SWIPE.distance - 1), 0), 0);
  assert.equal(swipeStep(-100, 50), 1);
  assert.equal(swipeStep(-100, 51), 0);
  assert.equal(swipeStep(100, -51), 0);
});

test('未読のみに絞り込む。total は絞り込む前のタブの記事数', () => {
  const read = new Set(['2026-11-29-01', '2026-11-28-01']);
  const r = listArticles(index, ['ict-spectrum'], filter({ unreadOnly: true }), read);
  assert.deepEqual(ids(r.items), ['2026-11-20-01']);
  assert.equal(r.total, 3);
});

test('見出しの文字列で検索する。空白で区切った語はすべてを含むものだけを残す', () => {
  assert.deepEqual(ids(listArticles(index, ALL, filter({ query: '省令' })).items), ['2026-11-29-01']);
  assert.deepEqual(ids(listArticles(index, ALL, filter({ query: '周波数　省令' })).items), ['2026-11-29-01']);
  assert.deepEqual(ids(listArticles(index, ALL, filter({ query: '周波数 予算' })).items), []);
  assert.deepEqual(ids(listArticles(index, ['ict-spectrum'], filter({ query: '周波数' })).items), ['2026-11-29-01', '2026-11-20-01']);
});

test('検索は全角と半角、大文字と小文字を区別しない', () => {
  assert.deepEqual(ids(listArticles(index, ALL, filter({ query: 'ａｉ' })).items), ['2026-11-29-02']);
  assert.deepEqual(ids(listArticles(index, ALL, filter({ query: 'Ai' })).items), ['2026-11-29-02']);
  assert.equal(normalizeText('  ＡＢＣ　 def '), 'abc def');
  assert.deepEqual(queryTerms(''), []);
});

test('空の索引では何も返さない', () => {
  assert.deepEqual(listArticles({ latest: null, days: [] }, ALL), { items: [], total: 0 });
  assert.deepEqual(listArticles(null, ALL), { items: [], total: 0 });
});

test('isFiltered は未読のみか検索語があるかを返す。空白だけの検索語は条件にしない', () => {
  assert.equal(isFiltered(DEFAULT_FILTER), false);
  assert.equal(isFiltered(filter({ query: '  ' })), false);
  assert.equal(isFiltered(filter({ query: 'a' })), true);
  assert.equal(isFiltered(filter({ unreadOnly: true })), true);
});

test('号の日付ごとにまとめる', () => {
  const groups = groupByDay(listArticles(index, ALL).items);
  assert.deepEqual(groups.map((g) => [g.date, g.items.length]), [['2026-11-29', 3], ['2026-11-28', 2], ['2026-11-20', 1]]);
  assert.deepEqual(groupByDay([]), []);
});

test('もっと見るで足す記事は、直前の日付の続きを分けて返す', () => {
  const { items } = listArticles(index, ALL);
  // 最初の2件 (11月29日の途中まで) を表示していて、残りを足す
  const next = splitContinuation(items.slice(2), items[1].date);
  assert.deepEqual(ids(next.continued), ['2026-11-29-03']);
  assert.deepEqual(next.groups.map((g) => g.date), ['2026-11-28', '2026-11-20']);
  // 日付の切れ目で足すときは、続きはない
  const fresh = splitContinuation(items.slice(3), items[2].date);
  assert.deepEqual(fresh.continued, []);
  assert.deepEqual(fresh.groups.map((g) => g.date), ['2026-11-28', '2026-11-20']);
  // 1件も表示していないとき
  assert.deepEqual(splitContinuation(items, null).continued, []);
});

test('一度に表示する件数は10件', () => {
  assert.equal(PAGE_SIZE, 10);
});

test('区切り見出しは、今日と昨日の号に印を添え、今年でない日付には年を付ける', () => {
  assert.deepEqual(dayHeading('2026-11-29', '2026-11-29'), { label: '11月29日 (日)', relative: '今日' });
  assert.deepEqual(dayHeading('2026-11-28', '2026-11-29'), { label: '11月28日 (土)', relative: '昨日' });
  assert.deepEqual(dayHeading('2026-11-27', '2026-11-29'), { label: '11月27日 (金)', relative: null });
  assert.deepEqual(dayHeading('2025-12-31', '2026-01-01'), { label: '2025年12月31日 (水)', relative: '昨日' });
});

test('今週読むべき資料は、今日を含む直近7日の号から集める', () => {
  assert.deepEqual(weeklyMaterials(index, '2026-11-29').map((m) => [m.title, m.issue]), [['白書', '2026-11-29']]);
  assert.deepEqual(weeklyMaterials(index, '2026-11-26').map((m) => m.title), ['古い資料']);
  assert.deepEqual(weeklyMaterials(index, '2026-12-10'), []);
});
