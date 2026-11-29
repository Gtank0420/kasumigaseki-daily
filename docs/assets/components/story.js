import { h } from '../dom.js';
import { formatMonthDay } from '../dates.js';

/**
 * 記事の見出しの行 (「今日」の一覧)。カードにはせず、行を罫線で区切って並べる。
 * article: 日次ファイルの記事
 * options.top: トップ記事として大きく扱い、要約を添えるか
 * options.read: 既読かどうか。既読なら見出しをグレーにする
 * options.recommended: 「おすすめ」を添えるか
 */
export function storyItem(article, { fieldsById, top = false, read = false, recommended = false }) {
  const field = fieldsById.get(article.field);
  const classes = ['story', top ? 'story-top' : null, read ? 'is-read' : null].filter(Boolean).join(' ');
  return h('li', { class: classes },
    h('a', { class: 'story-link', href: `#/article/${encodeURIComponent(article.id)}` },
      h(top ? 'h3' : 'span', { class: 'story-title' }, article.title),
      read ? h('span', { class: 'visually-hidden' }, ' (既読)') : null,
    ),
    top
      ? h('p', { class: 'story-summary' }, article.summary)
      : (article.why_important ? h('p', { class: 'story-why' }, article.why_important) : null),
    storyMeta(article, field, recommended),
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
