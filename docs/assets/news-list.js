// ニュース画面の一覧の並べ方、絞り込み、日付ごとの区切り。DOM に触れないので Node.js のテストから読み込める。
import { addDays, formatDayLabel } from './dates.js';

/** 一度に表示する件数。「もっと見る」を押すたびに同じ件数ずつ足す */
export const PAGE_SIZE = 10;

/** 「すべて」のタブを表す値 */
export const ALL = 'all';

/**
 * ニュース画面の分野タブ。15の分野を、近いものどうし7つのタブにまとめる (見せ方だけの決まりで、分野 ID と分野別レベルは変えない) 。
 * id は URL (#/news/<id>) に使うので、一度使ったら変えない。fields はそのタブに入れる分野 ID。
 * fields.json に分野を足したときは、どれかのタブの fields にも足す (tests/news-list.test.mjs が確かめる) 。
 */
export const NEWS_TABS = Object.freeze([
  { id: 'telecom-postal', division: 'ict', label: '通信・郵政', fields: ['ict-telecom', 'ict-postal'] },
  { id: 'spectrum-broadcast', division: 'ict', label: '電波・放送', fields: ['ict-spectrum', 'ict-broadcast'] },
  { id: 'net-ai', division: 'ict', label: 'ネット・AI', fields: ['ict-platform', 'ict-security', 'ict-ai-infra'] },
  { id: 'research-intl', division: 'ict', label: '研究・国際', fields: ['ict-rd-intl'] },
  { id: 'politics-admin', division: 'gov', label: '政治・行政', fields: ['gov-politics', 'gov-civil-service', 'gov-mic-other'] },
  { id: 'economy-finance', division: 'gov', label: '経済・財政', fields: ['gov-budget', 'gov-economy', 'gov-digital-growth'] },
  { id: 'diplomacy', division: 'gov', label: '外交', fields: ['gov-diplomacy'] },
].map((tab) => Object.freeze({ ...tab, fields: Object.freeze(tab.fields) })));

/** タブ ID からタブを引く。なければ null */
export function findNewsTab(id) {
  return NEWS_TABS.find((tab) => tab.id === id) ?? null;
}

/** 分野 ID から、その分野を入れたタブを引く。なければ null */
export function newsTabOfField(fieldId) {
  return NEWS_TABS.find((tab) => tab.fields.includes(fieldId)) ?? null;
}

/**
 * 分野タブの並び。「すべて」→ 区分①のタブ → 区分②のタブ (区分の順は fields.json の divisions) 。
 * 分野タブの列と、横に払ったときに移る先の両方がこの並びを使う
 */
export function newsTabOrder(divisions) {
  return [ALL, ...divisions.flatMap((d) => NEWS_TABS.filter((tab) => tab.division === d.id).map((tab) => tab.id))];
}

/** 並び order の中で、id のタブから step (1 で右隣、-1 で左隣) だけ進んだタブ ID。端を越えるときや id がないときは null */
export function adjacentNewsTab(order, id, step) {
  const i = order.indexOf(id);
  if (i < 0) return null;
  return order[i + step] ?? null;
}

/**
 * 横に払ってタブを切り替える操作の数値 (px) 。
 * lock: 縦か横かを決めるまでに指が動く距離。distance: 切り替えるのに要る横の距離。
 * ratio: 横の移動が縦の移動の何倍以上なら切り替えるか。edge: 画面の左右の端から何 px の内側で始めた操作を除くか
 */
export const SWIPE = Object.freeze({ lock: 10, distance: 64, ratio: 2, edge: 24 });

/** 指の移動量 (dx, dy) から、動かしている向きを決める。まだ決められないときは null、横なら 'x'、縦なら 'y' */
export function swipeAxis(dx, dy) {
  if (Math.hypot(dx, dy) < SWIPE.lock) return null;
  return Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
}

/** 指を離したときの移動量から、切り替える向きを返す。左へ払ったら 1 (右隣) 、右へ払ったら -1 (左隣) 、切り替えないなら 0 */
export function swipeStep(dx, dy) {
  if (Math.abs(dx) < SWIPE.distance || Math.abs(dx) < Math.abs(dy) * SWIPE.ratio) return 0;
  return dx < 0 ? 1 : -1;
}

/** 絞り込みの初期値 */
export const DEFAULT_FILTER = Object.freeze({ unreadOnly: false, query: '' });

/** 検索用に文字列をそろえる。全角と半角、大文字と小文字の違いを無視し、空白をまとめる */
export function normalizeText(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** 検索語を空白で分ける。すべての語を含む見出しだけを残す */
export function queryTerms(query) {
  return normalizeText(query).split(' ').filter(Boolean);
}

/** 未読のみか検索語で絞り込んでいるか (分野のタブは絞り込みに数えない) */
export function isFiltered(filter) {
  return Boolean(filter.unreadOnly) || queryTerms(filter.query).length > 0;
}

/**
 * 索引の記事を、号の日付の新しい順に、同じ日の中は記事 ID の順に並べる。
 * fieldIds: 'all' か、残す分野 ID の配列 (タブの fields) 。filter: DEFAULT_FILTER と同じ形。readIds: 既読の記事 ID の Set
 * 戻り値: { items: [{ date, article }], total }
 *   items は条件に合う記事、total はそのタブの記事数 (未読のみと検索語で絞る前)
 */
export function listArticles(index, fieldIds = ALL, filter = DEFAULT_FILTER, readIds = new Set()) {
  const terms = queryTerms(filter.query);
  const days = [...(index?.days ?? [])].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const items = [];
  let total = 0;
  for (const day of days) {
    const articles = (day.articles ?? [])
      .filter((a) => fieldIds === ALL || fieldIds.includes(a.field))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    total += articles.length;
    for (const article of articles) {
      if (filter.unreadOnly && readIds.has(article.id)) continue;
      if (terms.length > 0) {
        const title = normalizeText(article.title);
        if (!terms.every((t) => title.includes(t))) continue;
      }
      items.push({ date: day.date, article });
    }
  }
  return { items, total };
}

/** 並べた記事を号の日付ごとにまとめる。戻り値: [{ date, items }] */
export function groupByDay(items) {
  const groups = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last && last.date === item.date) last.items.push(item);
    else groups.push({ date: item.date, items: [item] });
  }
  return groups;
}

/**
 * 「もっと見る」で足す記事を、直前に表示していた日付の続きと、新しい日付のまとまりに分ける。
 * lastDate: 表示している最後の記事の号の日付 (なければ null)
 * 戻り値: { continued: [{ date, article }], groups: [{ date, items }] }
 *   continued は直前の区切り見出しの下に足す記事。groups は新しい区切り見出しを付けて足す記事
 */
export function splitContinuation(items, lastDate) {
  let i = 0;
  while (i < items.length && items[i].date === lastDate) i += 1;
  return { continued: items.slice(0, i), groups: groupByDay(items.slice(i)) };
}

/**
 * 区切り見出しの文字。label は「11月29日 (日)」(今年でなければ年を付ける) 、
 * relative は今日の号なら「今日」、前日の号なら「昨日」、ほかは null
 */
export function dayHeading(date, today) {
  const label = date.slice(0, 4) === today.slice(0, 4) ? formatDayLabel(date) : `${date.slice(0, 4)}年${formatDayLabel(date)}`;
  let relative = null;
  if (date === today) relative = '今日';
  else if (date === addDays(today, -1)) relative = '昨日';
  return { label, relative };
}

/**
 * 「今週読むべき資料」: 直近7日 (今日を含む) の号にある weekly_materials を、新しい号から順に集める。
 * 戻り値: [{ ...資料, issue: 号の日付 }]
 */
export function weeklyMaterials(index, today) {
  const from = addDays(today, -6);
  return (index?.days ?? [])
    .filter((d) => d.date >= from && d.date <= today && Array.isArray(d.weekly_materials))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .flatMap((d) => d.weekly_materials.map((m) => ({ ...m, issue: d.date })));
}
