import { h } from '../dom.js';
import { fieldIcon } from './illustrations.js';

/**
 * 記事の行 (ニュース画面の一覧)。カードにはせず、行を罫線で区切って並べる。
 * 新聞社のアプリで写真を置く位置 (見出しの右) に、分野のイラストを置く。
 * article: index.json の記事 (id、division、field、title、publisher、read_minutes)
 * options.read: 既読かどうか。既読なら見出しをグレーにし、イラストを薄くする
 * options.recommended: 「おすすめ」を添えるか
 */
export function storyItem(article, { fieldsById, read = false, recommended = false }) {
  const field = fieldsById.get(article.field);
  const classes = ['story', `division-${article.division}`, read ? 'is-read' : null].filter(Boolean).join(' ');
  return h('li', { class: classes },
    h('div', { class: 'story-body' },
      h('a', { class: 'story-link', href: `#/article/${encodeURIComponent(article.id)}` },
        h('span', { class: 'story-title' }, article.title),
        read ? h('span', { class: 'visually-hidden' }, ' (既読)') : null,
      ),
      h('p', { class: 'story-meta' },
        h('span', { class: 'story-field' }, field?.short ?? article.field),
        recommended ? h('span', { class: 'story-pick' }, 'おすすめ') : null,
        article.publisher ? h('span', { class: 'story-publisher' }, article.publisher) : null,
        h('span', { class: 'story-minutes' }, `${article.read_minutes}分`),
      ),
    ),
    h('span', { class: 'story-thumb', 'aria-hidden': 'true' }, fieldIcon(article.field)),
  );
}
