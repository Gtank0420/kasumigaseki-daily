// エントリポイント。ハッシュルーティングと初期化を受け持つ。
import { h } from './dom.js';
import { isSample, loadFields, loadIndex, indexFields } from './data.js';
import { renderToday } from './views/today.js';
import { renderArticle } from './views/article.js';
import { renderStats } from './views/stats.js';
import { renderPlaceholder } from './views/placeholder.js';
import { loadReads } from './store.js';
import { computeProgress } from './progress.js';
import { jstDate } from './dates.js';

// index.html の起動を確かめるスクリプトに、モジュールをすべて読み込めたことを知らせる
if (window.kdBoot) {
  window.kdBoot.started = true;
  clearTimeout(window.kdBoot.timer);
}

// 起動を確かめるスクリプトの再読み込みボタンが付けた _r を URL から消す
{
  const url = new URL(location.href);
  if (url.searchParams.has('_r')) {
    url.searchParams.delete('_r');
    history.replaceState(null, '', url.href);
  }
}

const APP_NAME = 'Kasumigaseki Daily';
const SETTINGS_KEY = 'kd:v1:settings';

const routes = {
  today: { render: renderToday, title: '今日' },
  article: { render: renderArticle, title: '記事' },
  archive: { render: renderPlaceholder('過去の記事', '過去の記事の一覧は準備中です。'), title: '過去' },
  stats: { render: renderStats, title: '記録' },
  settings: { render: renderPlaceholder('設定', '既読データの移行と表示テーマの設定は準備中です。'), title: '設定' },
};

const view = document.getElementById('view');
let base = null;
let renderToken = 0;
let renderCount = 0;

function applyTheme() {
  try {
    const settings = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
    if (settings.theme === 'light' || settings.theme === 'dark') {
      document.documentElement.dataset.theme = settings.theme;
    }
  } catch {
    // 設定が読めなければ端末の設定に従う
  }
}

function parseRoute(hash) {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts.length === 0) return null;
  if (parts[0] === 'article' && parts[1]) return { name: 'article', id: decodeURIComponent(parts[1]), tab: null };
  if (parts.length === 1 && parts[0] in routes && parts[0] !== 'article') return { name: parts[0], tab: parts[0] };
  return null;
}

function updateTabs(activeTab) {
  for (const tab of document.querySelectorAll('.tab')) {
    if (tab.dataset.tab === activeTab) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
}

async function loadBase() {
  const [fields, index] = await Promise.all([loadFields(), loadIndex()]);
  return { index, fields: indexFields(fields) };
}

/**
 * 画面に渡す情報。既読データは画面を描くたびに読み直し、記録 (経験値・レベルなど) もそのつど計算する。
 * 既読を付け外しした画面は refresh() で最新の状態を取り直す。
 */
function makeContext(b) {
  const reads = loadReads();
  const progress = computeProgress({ reads, index: b.index, fields: b.fields, today: jstDate() });
  return {
    ...b,
    reads,
    progress,
    isRead: (id) => progress.readIds.has(id),
    isRecommended: (article) => progress.recommendedIds.has(article.id),
    refresh: () => makeContext(b),
  };
}

async function render() {
  const route = parseRoute(location.hash);
  if (!route) {
    location.replace('#/today');
    return;
  }
  renderCount += 1;
  updateTabs(route.tab);
  const token = ++renderToken;
  const loading = setTimeout(() => {
    if (token === renderToken) view.replaceChildren(h('p', { class: 'status' }, '読み込んでいます'));
  }, 200);

  let node;
  try {
    base ??= await loadBase();
    node = await routes[route.name].render(makeContext(base), route, { canGoBack: renderCount > 1 });
  } catch (err) {
    console.error(err);
    node = errorView(err);
  } finally {
    clearTimeout(loading);
  }
  if (token !== renderToken) return;

  view.replaceChildren(node);
  const pageTitle = node.dataset?.title ?? routes[route.name].title;
  document.title = `${pageTitle} | ${APP_NAME}`;
  window.scrollTo(0, 0);
  view.focus({ preventScroll: true });
}

function errorView(err) {
  return h('div', { class: 'error-box', role: 'alert' },
    h('h1', { class: 'page-title' }, 'データを読み込めませんでした'),
    h('p', {}, '通信の状態を確かめてから、もう一度読み込んでください。'),
    h('p', { class: 'error-detail' }, err?.message ?? String(err)),
    h('button', {
      type: 'button',
      class: 'button',
      onclick: () => {
        base = null;
        render();
      },
    }, 'もう一度読み込む'),
  );
}

applyTheme();
if (isSample) document.getElementById('sample-banner').hidden = false;
window.addEventListener('hashchange', render);
render();
