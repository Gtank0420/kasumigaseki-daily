import { h, externalLink } from '../dom.js';
import { jstDate, formatMonthDay } from '../dates.js';
import { weeklyMaterials } from '../news-list.js';

/**
 * 今週読むべき資料 #/materials: 直近7日の号にある weekly_materials を、新しい号から順に並べる。
 * ニュースの「すべて」タブの最上部にある1行の入口から移る。下部のタブは「ニュース」を選んだままにする。
 */
export async function renderMaterials(ctx, route, nav) {
  const materials = weeklyMaterials(ctx.index, jstDate());
  return h('div', { class: 'materials' },
    h('nav', { class: 'article-nav', 'aria-label': '画面の移動' },
      h('button', {
        type: 'button',
        class: 'back',
        onclick: () => (nav.canGoBack ? history.back() : (location.hash = '#/news/all')),
      }, nav.canGoBack ? '戻る' : 'ニュースへ'),
    ),
    h('h1', { class: 'page-title' }, '今週読むべき資料'),
    h('p', { class: 'materials-lead' }, '直近7日の号で挙げた資料。新しい号から順に並べる。'),
    materials.length > 0
      ? h('ul', { class: 'material-list' }, materials.map(materialItem))
      : h('p', { class: 'materials-empty' }, '今週の号には、読むべき資料が挙がっていない。'),
  );
}

/** 資料の1件。資料名、「発信元・読了目安・号」、読む理由、読む箇所の順に並べる */
function materialItem(m) {
  return h('li', { class: 'material' },
    externalLink(m.url, m.title, { class: 'material-title' }),
    h('p', { class: 'story-meta' },
      m.publisher ? h('span', { class: 'story-publisher' }, m.publisher) : null,
      m.read_minutes ? h('span', {}, `${m.read_minutes}分`) : null,
      h('span', {}, `${formatMonthDay(m.issue)}の号`),
    ),
    m.why ? h('p', { class: 'material-why' }, m.why) : null,
    m.focus ? h('p', { class: 'material-focus' }, h('span', { class: 'material-focus-label' }, '読む箇所'), m.focus) : null,
  );
}
