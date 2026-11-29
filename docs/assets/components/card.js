import { h } from '../dom.js';

/**
 * 既読の印。未読なら空の押印欄、既読なら「済」の印を描く。
 * 印は表示だけで、既読にする操作は記事詳細で行う。
 */
export function seal(read) {
  return h('span', { class: read ? 'seal is-read' : 'seal', role: 'img', 'aria-label': read ? '既読' : '未読' }, read ? '済' : null);
}

/**
 * 記事カード。
 * article: 日次ファイルの記事 (why_important を含む)
 * options.read: 既読かどうか
 * options.recommended: 「おすすめ」の印を付けるか
 */
export function articleCard(article, { fieldsById, divisionsById, read = false, recommended = false }) {
  const field = fieldsById.get(article.field);
  const division = divisionsById.get(article.division);
  return h('li', { class: `card division-${article.division}` },
    h('a', { class: 'card-link', href: `#/article/${encodeURIComponent(article.id)}` },
      h('span', { class: 'card-meta' },
        h('span', { class: 'division-label' }, division?.label ?? article.division),
        h('span', { class: 'field-tag' }, field?.short ?? article.field),
        recommended ? h('span', { class: 'recommend-tag' }, 'おすすめ') : null,
        h('span', { class: 'minutes' }, `${article.read_minutes}分`),
      ),
      h('span', { class: 'card-title' }, article.title),
      article.why_important ? h('span', { class: 'card-why' }, article.why_important) : null,
    ),
    seal(read),
  );
}
