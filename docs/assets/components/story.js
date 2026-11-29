import { h } from '../dom.js';
import { formatMonthDay } from '../dates.js';
import { fieldIcon } from './illustrations.js';

/**
 * 記事の行 (「今日」の一覧)。カードにはせず、行を罫線で区切って並べる。
 * 新聞社のアプリで写真を置く位置 (見出しの右) に、分野のイラストを置く。トップ記事も同じ大きさにする。
 * article: 日次ファイルの記事
 * options.top: トップ記事として、見出しを大きくし「なぜ重要か」を添えるか
 * options.read: 既読かどうか。既読なら見出しをグレーにし、イラストを薄くする
 * options.recommended: 「おすすめ」を添えるか
 */
export function storyItem(article, { fieldsById, top = false, read = false, recommended = false }) {
  const field = fieldsById.get(article.field);
  const classes = ['story', `division-${article.division}`, top ? 'story-top' : null, read ? 'is-read' : null].filter(Boolean).join(' ');
  return h('li', { class: classes },
    h('div', { class: 'story-body' },
      h('a', { class: 'story-link', href: `#/article/${encodeURIComponent(article.id)}` },
        h(top ? 'h3' : 'span', { class: 'story-title' }, article.title),
        read ? h('span', { class: 'visually-hidden' }, ' (既読)') : null,
      ),
      top && article.why_important ? h('p', { class: 'story-lead' }, article.why_important) : null,
      storyMeta(article, field, recommended),
    ),
    h('span', { class: 'story-thumb', 'aria-hidden': 'true' }, fieldIcon(article.field)),
  );
}

/** 分野、発信元、公表日、読了目安を1行に並べる。発信元と公表日は sources の1件目から取る */
function storyMeta(article, field, recommended) {
  const source = article.sources?.[0];
  return h('p', { class: 'story-meta' },
    h('span', { class: 'story-field' }, field?.short ?? article.field),
    recommended ? h('span', { class: 'story-pick' }, 'おすすめ') : null,
    source?.publisher ? h('span', { class: 'story-publisher' }, source.publisher) : null,
    source?.published_at ? h('time', { class: 'story-date', datetime: source.published_at }, formatMonthDay(source.published_at)) : null,
    h('span', { class: 'story-minutes' }, `${article.read_minutes}分`),
  );
}
