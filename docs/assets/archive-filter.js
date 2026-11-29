// 過去の記事の絞り込みとタイトル検索。DOM に触れないので Node.js のテストから読み込める。

/** 絞り込みの初期値。division と field は 'all' か ID */
export const DEFAULT_FILTER = Object.freeze({ division: 'all', field: 'all', unreadOnly: false, query: '' });

/** 検索用に文字列をそろえる。全角と半角、大文字と小文字の違いを無視し、空白をまとめる */
export function normalizeText(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** 検索語を空白で分ける。すべての語を含むタイトルだけを残す */
export function queryTerms(query) {
  return normalizeText(query).split(' ').filter(Boolean);
}

/** 絞り込みが初期値から変わっているか */
export function isFiltered(filter) {
  return filter.division !== 'all' || filter.field !== 'all' || filter.unreadOnly || queryTerms(filter.query).length > 0;
}

/**
 * 索引の記事を絞り込む。
 * index: index.json、filter: DEFAULT_FILTER と同じ形、readIds: 既読の記事 ID の Set
 * 戻り値: { days: [{ day, articles }], total, matched }
 *   days は条件に合う記事が1件以上ある日だけを索引の順に並べたもの。total は索引の記事数、matched は条件に合う記事数
 */
export function filterArchive(index, filter, readIds = new Set()) {
  const terms = queryTerms(filter.query);
  const days = [];
  let total = 0;
  let matched = 0;
  for (const day of index?.days ?? []) {
    const all = day.articles ?? [];
    total += all.length;
    const articles = all.filter((a) => {
      if (filter.division !== 'all' && a.division !== filter.division) return false;
      if (filter.field !== 'all' && a.field !== filter.field) return false;
      if (filter.unreadOnly && readIds.has(a.id)) return false;
      if (terms.length > 0) {
        const title = normalizeText(a.title);
        if (!terms.every((t) => title.includes(t))) return false;
      }
      return true;
    });
    if (articles.length > 0) {
      days.push({ day, articles });
      matched += articles.length;
    }
  }
  return { days, total, matched };
}
