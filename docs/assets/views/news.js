import { h, setChildren, externalLink } from '../dom.js';
import { jstDate, formatMonthDay } from '../dates.js';
import { storyItem } from '../components/story.js';
import {
  ALL, NEWS_TABS, PAGE_SIZE, DEFAULT_FILTER, findNewsTab, newsTabOfField, isFiltered, queryTerms, listArticles, groupByDay,
  splitContinuation, dayHeading, weeklyMaterials,
} from '../news-list.js';

// ページを開いている間だけ覚えておく値。ページを開き直すと初期値に戻る
const state = {
  ...DEFAULT_FILTER,
  searchOpen: false,
  /** 記事詳細へ移る直前の { tab, limit, scrollY } 。記事詳細から戻ったときに使う */
  saved: null,
  /** 分野タブの列の横のスクロール位置。タブを切り替えると画面を描き直すため、描き直す前の位置を覚える */
  tabsScrollLeft: 0,
  /** タブを押して切り替えたか。描き直したあと、押したタブにフォーカスを戻す */
  focusTab: false,
};

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * ニュース #/news/all、#/news/<タブID>: 索引の記事を新しい順に並べ、号の日付ごとに区切る。
 * タブは近い分野をまとめたもの (news-list.js の NEWS_TABS) 。
 * 「未読のみ」と検索のボタン、分野タブは固定ヘッダーに置く (戻り値の kdMasthead を app.js が差し込む) 。
 * 記事詳細から戻ったときは、表示していた件数とスクロール位置を戻す (kdScrollY) 。
 */
export async function renderNews(ctx, route, nav) {
  const { index, fields } = ctx;
  const tabId = route.newsTab;
  const tab = tabId === ALL ? null : findNewsTab(tabId);
  if (tabId !== ALL && !tab) {
    // 分野 ID の URL (タブをまとめる前の形) は、その分野を入れたタブへ移す。どれにも当たらなければ「すべて」へ
    location.replace(`#/news/${newsTabOfField(tabId)?.id ?? ALL}`);
    return h('p', { class: 'status' }, '読み込んでいます');
  }
  const fieldIds = tab ? tab.fields : ALL;

  const today = jstDate();
  const restore = nav.from === 'article' && state.saved?.tab === tabId ? state.saved : null;
  state.saved = null;

  let limit = restore?.limit ?? PAGE_SIZE;
  let items = [];
  let shown = 0;
  let listEl = null;
  let moreButton = null;

  const content = h('div', { class: 'news-content' });
  const node = h('div', { class: 'news' },
    h('h1', { class: 'visually-hidden' }, tab ? `${tab.label}のニュース` : 'すべてのニュース'),
    // 分野タブでは、そのタブに入れた分野の名前を小さく示す
    tab ? h('p', { class: 'news-tab-fields' }, tab.fields.map((id) => fields.fieldsById.get(id)?.name ?? id).join('、')) : null,
    content,
  );
  node.dataset.title = tab ? `${tab.label}のニュース` : 'ニュース';

  // 記事へ移る直前に、タブ・表示している件数・スクロール位置を覚える
  content.addEventListener('click', (event) => {
    if (event.target.closest('.story-link')) state.saved = { tab: tabId, limit: shown, scrollY: window.scrollY };
  });

  // ---- 固定ヘッダーに置く「未読のみ」と検索 ----

  const unreadButton = h('button', {
    type: 'button',
    class: 'tool-toggle',
    'aria-pressed': String(state.unreadOnly),
    'aria-label': '未読のみ表示',
    onclick: () => {
      state.unreadOnly = !state.unreadOnly;
      unreadButton.setAttribute('aria-pressed', String(state.unreadOnly));
      resetAndDraw();
    },
  }, '未読');

  const searchInput = h('input', {
    type: 'search',
    class: 'search-input',
    id: 'news-search-input',
    placeholder: '見出しで検索',
    enterkeyhint: 'search',
    autocomplete: 'off',
    'aria-label': '見出しで検索',
    value: state.query,
    oninput: () => {
      state.query = searchInput.value;
      resetAndDraw();
    },
    onkeydown: (event) => {
      if (event.key === 'Escape') {
        closeSearch();
        searchButton.focus();
      }
    },
  });

  const searchRow = h('form', {
    class: 'news-search',
    id: 'news-search',
    role: 'search',
    hidden: !state.searchOpen,
    onsubmit: (event) => {
      event.preventDefault();
      searchInput.blur();
    },
  },
    h('label', { class: 'search-field' }, searchIcon('search-icon'), searchInput),
    h('button', { type: 'button', class: 'text-button news-search-close', onclick: () => { closeSearch(); searchButton.focus(); } }, '閉じる'),
  );

  const searchButton = h('button', {
    type: 'button',
    class: 'tool-icon',
    'aria-label': '見出しで検索',
    'aria-controls': 'news-search',
    'aria-expanded': String(state.searchOpen),
    onclick: () => {
      if (state.searchOpen) {
        closeSearch();
      } else {
        state.searchOpen = true;
        searchRow.hidden = false;
        searchButton.setAttribute('aria-expanded', 'true');
        searchInput.focus();
      }
    },
  }, searchIcon('tool-icon-svg'));

  function closeSearch() {
    state.searchOpen = false;
    searchRow.hidden = true;
    searchButton.setAttribute('aria-expanded', 'false');
    if (state.query !== '') {
      state.query = '';
      searchInput.value = '';
      resetAndDraw();
    }
  }

  // ---- 分野タブ ----

  const scroller = h('div', { class: 'field-tabs-scroll' });
  const tabsNav = h('nav', { class: 'field-tabs', 'aria-label': '分野' }, scroller);

  function tabLink(id, label, division) {
    const current = id === tabId;
    return h('a', {
      class: division ? `field-tab division-${division}` : 'field-tab',
      href: `#/news/${id}`,
      'aria-current': current ? 'page' : null,
      onclick: (event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (current) {
          window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
          return;
        }
        state.tabsScrollLeft = scroller.scrollLeft;
        state.focusTab = true;
        // タブの切り替えは履歴に積まない。ブラウザの「戻る」で分野タブを1つずつさかのぼらないようにするため
        location.replace(`#/news/${id}`);
      },
    }, label);
  }

  setChildren(scroller,
    tabLink(ALL, 'すべて', null),
    fields.divisions.map((d, i) => [
      i > 0 ? h('span', { class: 'field-tabs-sep', 'aria-hidden': 'true' }) : null,
      NEWS_TABS.filter((t) => t.division === d.id).map((t) => tabLink(t.id, t.label, d.id)),
    ]),
  );

  // 列の端に隠れたタブがあることを、端を薄くして示す
  function updateEdges() {
    const max = scroller.scrollWidth - scroller.clientWidth;
    tabsNav.classList.toggle('has-before', scroller.scrollLeft > 1);
    tabsNav.classList.toggle('has-after', scroller.scrollLeft < max - 1);
  }
  scroller.addEventListener('scroll', () => {
    state.tabsScrollLeft = scroller.scrollLeft;
    updateEdges();
  }, { passive: true });
  // マウスのホイールでも横に動かす。端まで動かしたら、画面の縦のスクロールに戻す
  scroller.addEventListener('wheel', (event) => {
    if (event.deltaY === 0 || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const max = scroller.scrollWidth - scroller.clientWidth;
    if (max <= 0) return;
    if ((event.deltaY > 0 && scroller.scrollLeft >= max - 1) || (event.deltaY < 0 && scroller.scrollLeft <= 0)) return;
    event.preventDefault();
    scroller.scrollLeft += event.deltaY;
  }, { passive: false });

  /** 選んでいるタブが列の中に見えるよう、列を横にスクロールする */
  function revealCurrentTab(smooth) {
    const tab = scroller.querySelector('[aria-current="page"]');
    if (!tab) return;
    const pad = 32;
    const left = tab.offsetLeft;
    const right = left + tab.offsetWidth;
    let target = scroller.scrollLeft;
    if (left - pad < target) target = left - pad;
    else if (right + pad > target + scroller.clientWidth) target = right + pad - scroller.clientWidth;
    scroller.scrollTo({ left: Math.max(0, target), behavior: smooth && !reducedMotion() ? 'smooth' : 'auto' });
  }

  // ---- 一覧 ----

  function resetAndDraw() {
    limit = PAGE_SIZE;
    draw();
    window.scrollTo(0, 0);
  }

  function draw() {
    const result = listArticles(index, fieldIds, state, ctx.progress.readIds);
    items = result.items;
    shown = Math.min(limit, items.length);
    const filtered = isFiltered(state);
    const searching = queryTerms(state.query).length > 0;

    let body;
    if (result.total === 0) {
      body = h('p', { class: 'news-empty' }, tabId === ALL ? 'まだ記事がありません。毎朝6時台に、その日の号が届きます。' : 'この分野の記事はまだありません');
    } else if (items.length === 0) {
      body = h('div', { class: 'news-empty' }, h('p', {}, '条件に合う記事がない。'), clearButton());
    } else {
      listEl = h('div', { class: 'news-list' }, groupByDay(items.slice(0, shown)).map(daySection));
      moreButton = shown < items.length
        ? h('button', { type: 'button', class: 'more-button', onclick: more }, 'もっと見る')
        : null;
      body = [listEl, moreButton];
    }

    setChildren(content,
      tabId === ALL && !searching ? topBlock() : null,
      filtered && result.total > 0
        ? h('p', { class: 'news-count', role: 'status' }, `条件に合う記事 ${items.length}件`, clearButton())
        : null,
      body,
    );
  }

  /** 「もっと見る」: 次の10件を足す。直前の日付の続きは同じ区切りの中に足し、見出しを重ねない */
  function more() {
    const next = items.slice(shown, shown + PAGE_SIZE);
    const { continued, groups } = splitContinuation(next, items[shown - 1]?.date ?? null);
    const added = [];
    const lastList = listEl.lastElementChild?.querySelector('.story-list');
    for (const item of continued) {
      const li = storyFor(item);
      lastList.append(li);
      added.push(li);
    }
    for (const group of groups) {
      const section = daySection(group);
      listEl.append(section);
      added.push(section.querySelector('.story'));
    }
    shown += next.length;
    limit = shown;
    if (shown >= items.length) {
      moreButton.remove();
      moreButton = null;
    }
    // キーボードと読み上げで続きを読めるよう、足した最初の記事にフォーカスを移す
    added[0]?.querySelector('.story-link')?.focus({ preventScroll: true });
  }

  function clearButton() {
    return h('button', {
      type: 'button',
      class: 'text-button',
      onclick: () => {
        Object.assign(state, DEFAULT_FILTER);
        searchInput.value = '';
        unreadButton.setAttribute('aria-pressed', 'false');
        resetAndDraw();
      },
    }, '条件をクリア');
  }

  function storyFor({ article }) {
    return storyItem(article, { ...fields, read: ctx.isRead(article.id), recommended: ctx.isRecommended(article) });
  }

  function daySection(group) {
    const { label, relative } = dayHeading(group.date, today);
    const headId = `news-day-${group.date}`;
    return h('section', { class: 'news-day', 'aria-labelledby': headId },
      h('h2', { class: 'news-day-head', id: headId },
        h('span', {}, label),
        relative ? h('span', { class: 'news-day-rel' }, relative) : null,
      ),
      h('ul', { class: 'story-list' }, group.items.map(storyFor)),
    );
  }

  /** 「すべて」タブの最上部: 最新の号の総括と、今週読むべき資料 */
  function topBlock() {
    const day = index.latest ? index.days.find((d) => d.date === index.latest) : null;
    const materials = weeklyMaterials(index, today);
    return [
      day?.headline
        ? h('section', { class: 'news-summary', 'aria-labelledby': 'news-summary-head' },
          h('h2', { class: 'section-rule', id: 'news-summary-head' }, `${dayHeading(day.date, today).label}の号の総括`),
          h('p', { class: 'summary-text' }, day.headline),
          day.date !== today ? h('p', { class: 'issue-note' }, '今日の号はまだ届いていない。毎朝6時台に届く。') : null,
        )
        : null,
      materials.length > 0
        ? h('section', { class: 'news-materials', 'aria-labelledby': 'news-materials-head' },
          h('h2', { class: 'news-materials-head', id: 'news-materials-head' }, '今週読むべき資料'),
          h('ul', { class: 'material-list' }, materials.map(materialItem)),
        )
        : null,
    ];
  }

  draw();

  node.kdMasthead = { tools: [unreadButton, searchButton], sub: [searchRow, tabsNav] };
  node.kdScrollY = restore?.scrollY ?? 0;
  node.kdMounted = () => {
    scroller.scrollLeft = state.tabsScrollLeft;
    revealCurrentTab(nav.from === 'news');
    updateEdges();
    if (state.focusTab) {
      state.focusTab = false;
      scroller.querySelector('[aria-current="page"]')?.focus({ preventScroll: true });
    }
  };
  return node;
}

/** 今週読むべき資料の1件。資料名と「発信元・読了目安・号」の2行にし、読む理由と読む箇所は折りたたむ */
function materialItem(m) {
  const more = [m.why ? '読む理由' : null, m.focus ? '読む箇所' : null].filter(Boolean).join('と');
  return h('li', { class: 'material' },
    externalLink(m.url, m.title, { class: 'material-title' }),
    h('p', { class: 'story-meta' },
      m.publisher ? h('span', { class: 'story-publisher' }, m.publisher) : null,
      m.read_minutes ? h('span', {}, `${m.read_minutes}分`) : null,
      h('span', {}, `${formatMonthDay(m.issue)}の号`),
    ),
    more
      ? h('details', { class: 'material-more' },
        h('summary', {}, more),
        m.why ? h('p', { class: 'material-why' }, m.why) : null,
        m.focus ? h('p', { class: 'material-focus' }, h('span', { class: 'material-focus-label' }, '読む箇所'), m.focus) : null,
      )
      : null,
  );
}

/** 虫眼鏡のアイコン。下部のタブのアイコンと同じく線の太さ 1.6 で描く */
function searchIcon(className) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of [['circle', { cx: 10.5, cy: 10.5, r: 6 }], ['path', { d: 'M15 15l4.5 4.5' }]]) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.append(el);
  }
  return svg;
}
