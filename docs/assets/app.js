// エントリポイント。ハッシュルーティングと初期化を受け持つ。
import { h, setChildren } from './dom.js';
import { isSample, loadFields, loadIndex, loadQuizIndex, indexFields } from './data.js';
import { renderNews } from './views/news.js';
import { renderArticle } from './views/article.js';
import { renderStats } from './views/stats.js';
import { renderSettings } from './views/settings.js';
import { renderMaterials } from './views/materials.js';
import { renderQuizList } from './views/quiz.js';
import { renderQuizSet } from './views/quiz-set.js';
import { loadReads, loadQuizAnswers, loadSettings } from './store.js';
import { startSync, onRemoteReads } from './sync.js';
import { applyTheme } from './theme.js';
import { computeProgress } from './progress.js';
import { computeQuizStats } from './quiz.js';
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
  news: { render: renderNews, title: 'ニュース' },
  article: { render: renderArticle, title: '記事' },
  materials: { render: renderMaterials, title: '今週読むべき資料' },
  stats: { render: renderStats, title: '記録' },
  settings: { render: renderSettings, title: '設定' },
  quiz: { render: renderQuizList, title: 'クイズ' },
  quizSet: { render: renderQuizSet, title: 'クイズ' },
};

/** 最初に開く画面。旧 URL (#/today、#/archive) と、どの画面にも当たらない URL もここへ移す */
const HOME = '#/news/all';

const view = document.getElementById('view');
const mastheadTools = document.getElementById('masthead-tools');
const mastheadSub = document.getElementById('masthead-sub');
let base = null;
let renderToken = 0;
let renderCount = 0;
/** 直前に表示した画面の名前。ニュース画面が、記事詳細から戻ったかどうかを知るのに使う */
let previousRoute = null;
/** 最後に開いた分野タブ。下部の「ニュース」はこのタブへ移る */
let lastNewsTab = 'all';

function parseRoute(hash) {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts.length === 0) return null;
  if (parts[0] === 'article' && parts.length === 2) return { name: 'article', id: decodeURIComponent(parts[1]), tab: null };
  if (parts[0] === 'news' && parts.length <= 2) return { name: 'news', newsTab: parts[1] ? decodeURIComponent(parts[1]) : 'all', tab: 'news' };
  // 今週読むべき資料はニュース画面から移るので、下部のタブは「ニュース」を選んだままにする
  if (parts.length === 1 && parts[0] === 'materials') return { name: 'materials', tab: 'news' };
  if (parts.length === 1 && (parts[0] === 'stats' || parts[0] === 'settings')) return { name: parts[0], tab: parts[0] };
  if (parts[0] === 'quiz') {
    if (parts.length === 1) return { name: 'quiz', tab: 'quiz' };
    const id = decodeURIComponent(parts[1]);
    if (parts.length === 2) return { name: 'quizSet', id, practice: false, tab: 'quiz' };
    if (parts.length === 3 && parts[2] === 'practice') return { name: 'quizSet', id, practice: true, tab: 'quiz' };
  }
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
  document.querySelector('.tab[data-tab="news"]')?.setAttribute('href', `#/news/${encodeURIComponent(lastNewsTab)}`);
  for (const tab of document.querySelectorAll('.tab')) {
    if (tab.dataset.tab === activeTab) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
}

/**
 * 下部の「クイズ」のタブの点。最新のクイズが未着手のときに付ける。
 * quiz が null (クイズの索引を読めなかったとき) は付けない
 */
function updateQuizBadge(quiz) {
  const tab = document.querySelector('.tab[data-tab="quiz"]');
  if (!tab) return;
  const show = Boolean(quiz?.hasNew);
  tab.classList.toggle('has-badge', show);
  tab.querySelector('.tab-badge-label').hidden = !show;
}

/**
 * クイズの索引を読む。読めなくてもニュースの画面は使えるよう、エラーは投げずに quizError に入れる。
 * 索引のファイルがないときは、セットがないものとして扱う (data.js の loadQuizIndex)
 */
async function loadQuizState() {
  try {
    return { quizIndex: await loadQuizIndex(), quizError: null };
  } catch (err) {
    console.error(err);
    return { quizIndex: null, quizError: err };
  }
}

async function loadBase() {
  const [fields, index, quizState] = await Promise.all([loadFields(), loadIndex(), loadQuizState()]);
  return { index, fields: indexFields(fields), ...quizState };
}

/**
 * 画面に渡す情報。既読データは画面を描くたびに読み直し、記録 (経験値・レベルなど) もそのつど計算する。
 * 既読を付け外しした画面は refresh() で最新の状態を取り直す。取り直すとヘッダーの総合レベルも描き直す
 * (記事詳細の「読んだ」や、設定のインポート・全削除は画面全体を描き直さないため) 。
 */
function makeContext(b) {
  const reads = loadReads();
  const progress = computeProgress({ reads, index: b.index, fields: b.fields, today: jstDate() });
  const quizAnswers = loadQuizAnswers();
  const quiz = b.quizIndex ? computeQuizStats({ answers: quizAnswers, quizIndex: b.quizIndex, fields: b.fields }) : null;
  return {
    ...b,
    reads,
    progress,
    quizAnswers,
    quiz,
    isRead: (id) => progress.readIds.has(id),
    isRecommended: (article) => progress.recommendedIds.has(article.id),
    refresh: () => {
      const next = makeContext(b);
      updateMasthead(next.progress);
      updateQuizBadge(next.quiz);
      return next;
    },
    // クイズの索引を読み直して、今の画面を描き直す (クイズの画面の「もう一度読み込む」)
    reloadQuiz: async () => {
      Object.assign(b, await loadQuizState());
      render();
    },
  };
}

/**
 * 今の URL の画面を描く。
 * rerender: 同期で既読が変わったときに、同じ画面を描き直す。履歴の数を数えず、スクロール位置とフォーカスを動かさない。
 * ニュース画面は kdSnapshot で、表示している件数とスクロール位置を引き継ぐ
 */
async function render({ rerender = false } = {}) {
  const route = parseRoute(location.hash);
  if (!route) {
    location.replace(HOME);
    return;
  }
  if (route.name === 'news') lastNewsTab = route.newsTab;
  if (!rerender) renderCount += 1;
  const snapshot = rerender ? view.firstElementChild?.kdSnapshot?.() ?? null : null;
  const keepY = window.scrollY;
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
    updateQuizBadge(ctx.quiz);
    node = await routes[route.name].render(ctx, route, { canGoBack: renderCount > 1, from: previousRoute, snapshot });
  } catch (err) {
    console.error(err);
    node = errorView(err);
  } finally {
    clearTimeout(loading);
  }
  if (token !== renderToken) return;

  updateMasthead(progress);
  view.replaceChildren(node);
  // ニュース画面は、固定ヘッダーに「未読のみ」と検索のボタン、分野タブを置く。ほかの画面では空にする
  setChildren(mastheadTools, node.kdMasthead?.tools ?? null);
  setChildren(mastheadSub, node.kdMasthead?.sub ?? null);
  previousRoute = route.name;
  const pageTitle = node.dataset?.title ?? routes[route.name].title;
  document.title = `${pageTitle} | ${APP_NAME}`;
  // 記事詳細から戻ったニュース画面は、画面が指定した位置まで戻す。ほかは先頭から表示する。描き直しでは位置を保つ
  window.scrollTo(0, node.kdScrollY ?? (rerender ? keepY : 0));
  if (!rerender) view.focus({ preventScroll: true });
  node.kdMounted?.();
}

// 固定ヘッダーの高さ。ニュース画面の区切り見出しを、ヘッダーのすぐ下に貼り付けるのに使う (style.css の --masthead-h)
new ResizeObserver(([entry]) => {
  document.documentElement.style.setProperty('--masthead-h', `${entry.target.offsetHeight}px`);
}).observe(document.getElementById('masthead'));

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

/**
 * 同期で既読が変わったら、今の画面を描き直す。
 * 設定の画面は描き直さず (インポートの結果などの表示を消さないため) 、画面が自分で件数を直す。
 * 入力欄に文字を入れている間も描き直さない (フォーカスが外れるため) 。どちらもヘッダーの総合レベルだけは直す
 */
function onRemoteChange() {
  const route = parseRoute(location.hash);
  const typing = document.activeElement?.matches?.('input, textarea');
  if (!route || route.name === 'settings' || typing) {
    if (base) updateMasthead(makeContext(base).progress);
    return;
  }
  render({ rerender: true });
}

applyTheme(loadSettings().theme);
if (isSample) document.getElementById('sample-banner').hidden = false;
window.addEventListener('hashchange', () => render());
render();
onRemoteReads(onRemoteChange);
startSync();
