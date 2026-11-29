import { h } from '../dom.js';
import { fieldIcon } from './illustrations.js';

/**
 * 既読の印。既読なら「済」の朱印を描く。未読なら印は描かず、読み上げ用の文字だけを置く。
 * 印は表示だけで、既読にする操作は記事詳細で行う。
 */
export function seal(read) {
  return read
    ? h('span', { class: 'seal', role: 'img', 'aria-label': '既読' }, '済')
    : h('span', { class: 'visually-hidden' }, '未読');
}

/** 分野のイラストを載せたサムネイル。既読なら角に「済」の印を重ねる */
export function thumbnail(fieldId, read = false) {
  const el = h('span', { class: 'thumb' }, seal(read));
  el.prepend(fieldIcon(fieldId));
  return el;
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
  return h('li', { class: `card division-${article.division}${read ? ' is-read' : ''}` },
    thumbnail(article.field, read),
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
  );
}
