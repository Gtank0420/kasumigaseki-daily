// エントリポイント。ハッシュルーティングと初期化を受け持つ。
import { h } from './dom.js';
import { isSample, loadFields, loadIndex, indexFields } from './data.js';
import { renderToday } from './views/today.js';
import { renderArticle } from './views/article.js';
import { renderStats } from './views/stats.js';
import { renderArchive } from './views/archive.js';
import { renderSettings } from './views/settings.js';
import { loadReads, loadSettings } from './store.js';
import { applyTheme } from './theme.js';
import { computeProgress } from './progress.js';
import { jstDate, formatDayLabel } from './dates.js';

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

const routes = {
  today: { render: renderToday, title: '今日' },
  article: { render: renderArticle, title: '記事' },
  archive: { render: renderArchive, title: '過去' },
  stats: { render: renderStats, title: '記録' },
  settings: { render: renderSettings, title: '設定' },
};

const view = document.getElementById('view');
let base = null;
let renderToken = 0;
let renderCount = 0;

function parseRoute(hash) {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts.length === 0) return null;
  if (parts[0] === 'article' && parts[1]) return { name: 'article', id: decodeURIComponent(parts[1]), tab: null };
  if (parts.length === 1 && parts[0] in routes && parts[0] !== 'article') return { name: parts[0], tab: parts[0] };
  return null;
}

/**
 * 画面上部のヘッダー。日付 (日本時間の今日) と総合レベルを出す。レベルはタップで記録の画面へ移る。
 * progress が null (データを読み込めなかったとき) はレベルを隠す。
 */
function updateMasthead(progress) {
  const today = jstDate();
  const date = document.getElementById('masthead-date');
  date.dateTime = today;
  // 年は狭い画面では隠す (style.css の .masthead-year)
  date.replaceChildren(h('span', { class: 'masthead-year' }, `${today.slice(0, 4)}年`), formatDayLabel(today));

  const level = document.getElementById('masthead-level');
  if (!progress) {
    level.hidden = true;
    return;
  }
  const { overall } = progress;
  level.textContent = `Lv.${overall.level}`;
  level.setAttribute('aria-label', `記録を見る。総合 Lv.${overall.level} ${overall.title}`);
  level.hidden = false;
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
 * 既読を付け外しした画面は refresh() で最新の状態を取り直す。取り直すとヘッダーの総合レベルも描き直す
 * (記事詳細の「読んだ」や、設定のインポート・全削除は画面全体を描き直さないため) 。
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
    refresh: () => {
      const next = makeContext(b);
      updateMasthead(next.progress);
      return next;
    },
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
  // 画面ごとに CSS を変えるための印 (style.css の :root[data-route])
  document.documentElement.dataset.route = route.name;
  const token = ++renderToken;
  const loading = setTimeout(() => {
    if (token === renderToken) view.replaceChildren(h('p', { class: 'status' }, '読み込んでいます'));
  }, 200);

  let node;
  let progress = null;
  try {
    base ??= await loadBase();
    const ctx = makeContext(base);
    progress = ctx.progress;
    node = await routes[route.name].render(ctx, route, { canGoBack: renderCount > 1 });
  } catch (err) {
    console.error(err);
    node = errorView(err);
  } finally {
    clearTimeout(loading);
  }
  if (token !== renderToken) return;

  updateMasthead(progress);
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

applyTheme(loadSettings().theme);
if (isSample) document.getElementById('sample-banner').hidden = false;
window.addEventListener('hashchange', render);
render();
