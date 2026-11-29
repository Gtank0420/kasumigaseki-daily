// 経験値・レベル・連続日数の計算。規則は design/gamification.md に従う。
// DOM と localStorage に触れない。既読データと索引は引数で受け取るので、Node.js のテストから読み込める。
import { jstDate, addDays } from './dates.js';

/** 記事1件を読んだときの XP (区分ごと) */
export const XP_PER_ARTICLE = { ict: 15, gov: 10 };

/** 最新号ボーナス: その号が最新だった間に読むと足す XP */
export const LATEST_BONUS = 5;

/** 総合レベル: レベル L に必要な累計 XP = OVERALL_STEP × L × (L − 1) */
export const OVERALL_STEP = 25;

/** 分野別レベル: レベル L に必要な累計 XP = FIELD_STEP × L × (L − 1) */
export const FIELD_STEP = 10;

/** レーダーチャートの軸の最大値の下限 */
export const RADAR_MIN_MAX = 5;

/** 手薄な分野の候補を探す期間 (日) */
export const WEAK_FIELD_DAYS = 30;

/** 「記録」画面の棒グラフの期間 (日) */
export const DAILY_CHART_DAYS = 30;

/** 称号。minLevel 以上で、次の称号の minLevel 未満のときに付く。minLevel の小さい順に並べる */
export const TITLES = [
  { minLevel: 1, title: '内定者' },
  { minLevel: 5, title: '係員' },
  { minLevel: 10, title: '主任' },
  { minLevel: 15, title: '係長' },
  { minLevel: 20, title: '課長補佐' },
  { minLevel: 30, title: '室長' },
  { minLevel: 40, title: '課長' },
  { minLevel: 50, title: '審議官' },
  { minLevel: 60, title: '局長' },
  { minLevel: 70, title: '事務次官' },
];

/** レベル level に到達するのに必要な累計 XP */
export function xpForLevel(level, step) {
  return step * level * (level - 1);
}

/**
 * 累計 XP からレベルと、次のレベルまでの進み具合を求める。
 * floor: 今のレベルに必要だった累計 XP、next: 次のレベルに必要な累計 XP、
 * into: 今のレベルに入ってから得た XP、span: 今のレベルの幅、toNext: 次のレベルまでの XP、ratio: 0 以上 1 未満
 */
export function levelInfo(xp, step) {
  const total = Math.max(0, xp);
  let level = Math.max(1, Math.floor((1 + Math.sqrt(1 + (4 * total) / step)) / 2));
  // 浮動小数の誤差で1つずれることがあるので整数で確かめ直す
  while (xpForLevel(level + 1, step) <= total) level += 1;
  while (level > 1 && xpForLevel(level, step) > total) level -= 1;
  const floor = xpForLevel(level, step);
  const next = xpForLevel(level + 1, step);
  return {
    level,
    xp: total,
    floor,
    next,
    into: total - floor,
    span: next - floor,
    toNext: next - total,
    ratio: (total - floor) / (next - floor),
  };
}

/** 総合レベル */
export function overallLevel(xp) {
  const info = levelInfo(xp, OVERALL_STEP);
  return { ...info, title: titleFor(info.level) };
}

/** 分野別レベル */
export function fieldLevel(xp) {
  return levelInfo(xp, FIELD_STEP);
}

/** 総合レベルの称号 */
export function titleFor(level) {
  let title = TITLES[0].title;
  for (const t of TITLES) {
    if (level >= t.minLevel) title = t.title;
  }
  return title;
}

/** 日時の文字列をミリ秒にする。読めなければ null */
function toTime(value) {
  if (typeof value !== 'string') return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : t;
}

/**
 * 索引から記事の一覧を作る。id → { id, date, division, field, nextIssueAt }
 * nextIssueAt は次の号 (その号のすぐあとに出た号) の generated_at (ミリ秒) 。次の号がなければ null。
 */
export function indexArticles(index) {
  const days = [...(index?.days ?? [])].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const map = new Map();
  days.forEach((day, i) => {
    const next = i > 0 ? days[i - 1] : null;
    // generated_at が読めないときは、次の号の日付の0時 (日本時間) を代わりに使う
    const nextIssueAt = next ? (toTime(next.generated_at) ?? toTime(`${next.date}T00:00:00+09:00`)) : null;
    for (const a of day.articles ?? []) {
      map.set(a.id, { id: a.id, date: day.date, division: a.division, field: a.field, nextIssueAt });
    }
  });
  return map;
}

/** 記事1件の XP。article は indexArticles の値、readAt は既読にした日時 */
export function articleXp(article, readAt) {
  const base = XP_PER_ARTICLE[article.division] ?? 0;
  const t = toTime(readAt);
  const latest = article.nextIssueAt == null || (t != null && t < article.nextIssueAt);
  const bonus = latest ? LATEST_BONUS : 0;
  return { base, bonus, total: base + bonus };
}

/**
 * 集計の対象になる既読を取り出す。索引にない ID と、readAt が読めないものは除く。
 * 戻り値: [{ id, article, readAt, readDate, xp }] (readAt の古い順)
 */
export function collectReads(reads, articles) {
  const list = [];
  for (const [id, entry] of Object.entries(reads ?? {})) {
    const article = articles.get(id);
    if (!article) continue;
    const t = toTime(entry?.readAt);
    if (t == null) continue;
    list.push({ id, article, readAt: entry.readAt, readDate: jstDate(new Date(t)), xp: articleXp(article, entry.readAt) });
  }
  return list.sort((a, b) => toTime(a.readAt) - toTime(b.readAt));
}

/**
 * 連続日数。dates は読んだ日 (YYYY-MM-DD) の集まり。
 * current: 今日または昨日から過去にさかのぼって途切れずに続いている日数、longest: 最長の連続日数
 */
export function streaks(dates, today) {
  const set = new Set(dates);
  let current = 0;
  let cursor = set.has(today) ? today : addDays(today, -1);
  while (set.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }
  let longest = 0;
  let run = 0;
  let prev = null;
  for (const d of [...set].sort()) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  return { current, longest };
}

/** 直近 days 日の既読数。古い日から順に [{ date, count }] */
export function dailyCounts(entries, today, days = DAILY_CHART_DAYS) {
  const counts = new Map();
  for (const e of entries) counts.set(e.readDate, (counts.get(e.readDate) ?? 0) + 1);
  const list = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = addDays(today, -i);
    list.push({ date, count: counts.get(date) ?? 0 });
  }
  return list;
}

/**
 * 区分ごとの手薄な分野。
 * 候補は過去 WEAK_FIELD_DAYS 日の号に未読の記事がある分野。その中で分野別 XP が最も少ないもの、
 * 同じなら order の小さいものを選ぶ。候補がなければ null。
 * fieldStats: computeProgress の fields (id, division, order, xp を持つ)
 */
export function weakFields({ index, divisions, fieldStats, readIds, today }) {
  const from = addDays(today, -(WEAK_FIELD_DAYS - 1));
  const candidates = new Set();
  for (const day of index?.days ?? []) {
    if (day.date < from || day.date > today) continue;
    for (const a of day.articles ?? []) {
      if (!readIds.has(a.id)) candidates.add(a.field);
    }
  }
  const result = {};
  for (const division of divisions) {
    const pool = fieldStats
      .filter((f) => f.division === division.id && candidates.has(f.id))
      .sort((a, b) => a.xp - b.xp || a.order - b.order);
    result[division.id] = pool[0] ?? null;
  }
  return result;
}

/**
 * 既読データと索引から、画面に出す記録をまとめて求める。
 * reads: 既読データ ({ 記事ID: { readAt } })、index: index.json、fields: fields.json ({ divisions, fields })、
 * today: 今日の日付 (日本時間の YYYY-MM-DD)
 */
export function computeProgress({ reads, index, fields, today = jstDate() }) {
  const articles = indexArticles(index);
  const entries = collectReads(reads, articles);
  const readIds = new Set(entries.map((e) => e.id));

  const totalXp = entries.reduce((sum, e) => sum + e.xp.total, 0);

  const byField = new Map();
  for (const e of entries) {
    const s = byField.get(e.article.field) ?? { xp: 0, readCount: 0 };
    s.xp += e.xp.total;
    s.readCount += 1;
    byField.set(e.article.field, s);
  }

  const divisionOrder = new Map((fields?.divisions ?? []).map((d, i) => [d.id, i]));
  const fieldStats = [...(fields?.fields ?? [])]
    .sort((a, b) => (divisionOrder.get(a.division) ?? 99) - (divisionOrder.get(b.division) ?? 99) || a.order - b.order)
    .map((f) => {
      const s = byField.get(f.id) ?? { xp: 0, readCount: 0 };
      return { ...f, readCount: s.readCount, ...fieldLevel(s.xp) };
    });

  const divisions = (fields?.divisions ?? []).map((d) => {
    const list = fieldStats.filter((f) => f.division === d.id);
    const top = list.reduce((max, f) => Math.max(max, f.level), 0);
    return {
      ...d,
      fields: list,
      xp: list.reduce((sum, f) => sum + f.xp, 0),
      readCount: list.reduce((sum, f) => sum + f.readCount, 0),
      radarMax: Math.max(RADAR_MIN_MAX, top),
    };
  });

  const weak = weakFields({ index, divisions: fields?.divisions ?? [], fieldStats, readIds, today });

  const latestDay = index?.latest ? (index.days ?? []).find((d) => d.date === index.latest) ?? null : null;
  const latestArticles = latestDay?.articles ?? [];
  const recommendedIds = new Set();
  for (const field of Object.values(weak)) {
    if (!field) continue;
    for (const a of latestArticles) {
      if (a.field === field.id && !readIds.has(a.id)) recommendedIds.add(a.id);
    }
  }
  const latestRead = latestArticles.filter((a) => readIds.has(a.id)).length;

  return {
    today,
    totalXp,
    readCount: entries.length,
    readIds,
    overall: overallLevel(totalXp),
    fields: fieldStats,
    divisions,
    streak: streaks(entries.map((e) => e.readDate), today),
    daily: dailyCounts(entries, today),
    weak,
    recommendedIds,
    latest: {
      date: latestDay?.date ?? null,
      total: latestArticles.length,
      read: latestRead,
      complete: latestArticles.length > 0 && latestRead === latestArticles.length,
    },
  };
}

/** 記事1件の XP を、既読データと索引から求める。集計の対象外なら null */
export function xpOfRead(id, reads, index) {
  const article = indexArticles(index).get(id);
  const readAt = reads?.[id]?.readAt;
  if (!article || toTime(readAt) == null) return null;
  return articleXp(article, readAt);
}

/**
 * 既読を付ける前と後の記録を比べ、演出に使う変化を返す。
 * xpGained: 増えた XP (取り消しなら負) 、overallUp: 上がった総合レベル (なければ null) 、
 * fieldUps: 上がった分野 [{ id, name, short, level }]、completed: この操作で最新号をすべて読んだか
 */
export function diffProgress(before, after) {
  const beforeLevels = new Map(before.fields.map((f) => [f.id, f.level]));
  return {
    xpGained: after.totalXp - before.totalXp,
    overallUp: after.overall.level > before.overall.level
      ? { level: after.overall.level, title: after.overall.title, titleChanged: after.overall.title !== before.overall.title }
      : null,
    fieldUps: after.fields
      .filter((f) => f.level > (beforeLevels.get(f.id) ?? 1))
      .map((f) => ({ id: f.id, name: f.name, short: f.short, level: f.level })),
    completed: after.latest.complete && !before.latest.complete,
  };
}
