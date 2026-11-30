import { h, isEmpty, externalLink } from '../dom.js';
import { findIndexArticle, loadDaily } from '../data.js';
import { dateOfArticleId, formatDayLabel, formatFullDate, formatDateTime } from '../dates.js';
import { EXPLAINER_SECTIONS, SOURCE_GROUPS, SOURCE_KIND_LABELS, ACCESS_LABELS } from '../labels.js';
import { policyStage, legalBasis } from '../components/stage.js';
import { fieldIcon } from '../components/illustrations.js';
import { celebrate } from '../components/level.js';
import { showToast } from '../components/toast.js';
import { markRead, unmarkRead } from '../store.js';
import { tap } from '../haptics.js';
import { indexArticles, articleXp, xpOfRead, diffProgress } from '../progress.js';
import { jstIsoString } from '../dates.js';
import { buildAskPrompt, CLAUDE_URL } from '../ask-prompt.js';

/** 記事詳細 #/article/<記事ID> */
export async function renderArticle(ctx, route, nav) {
  const { index, fields } = ctx;
  const found = dateOfArticleId(route.id) ? findIndexArticle(index, route.id) : null;
  if (!found) return notFound(nav);

  const daily = await loadDaily(found.day);
  const article = daily.articles.find((a) => a.id === route.id);
  if (!article) return notFound(nav);

  const division = fields.divisionsById.get(article.division);
  const field = fields.fieldsById.get(article.field);
  const previous = article.follow_up_of ? findIndexArticle(index, article.follow_up_of) : null;
  const hasCorrections = !isEmpty(article.corrections);

  // 冒頭: 「今日」の一覧と同じ大きさの分野のイラストと、区分・分野・号・読了目安
  const node = h('article', { class: `article division-${article.division}` },
    backButton(nav),
    h('header', { class: 'article-head' },
      h('div', { class: 'article-banner' },
        h('span', { class: 'story-thumb', 'aria-hidden': 'true' }, fieldIcon(article.field)),
        h('p', { class: 'article-meta' },
          h('span', { class: 'article-division' }, `${division?.label ?? article.division} ${division?.short ?? ''}`),
          h('span', { class: 'article-field' }, field?.name ?? article.field),
          h('span', { class: 'article-sub' }, `${formatFullDate(daily.date)}の号`, h('span', { class: 'article-minutes' }, `読了の目安 ${article.read_minutes}分`)),
        ),
      ),
      h('h1', { class: 'article-title' }, article.title),
      h('div', { class: 'article-why' },
        h('p', { class: 'article-why-label' }, 'なぜ重要か'),
        h('p', { class: 'article-why-text' }, article.why_important),
      ),
      previous
        ? h('p', { class: 'article-flag' }, h('span', { class: 'article-flag-label' }, '続報'), `前回は${formatDayLabel(previous.day.date)}の記事: `,
            h('a', { href: `#/article/${encodeURIComponent(previous.article.id)}` }, previous.article.title))
        : null,
      hasCorrections ? h('p', { class: 'article-flag' }, h('span', { class: 'article-flag-label' }, '訂正あり'), '内容は末尾に載せています。') : null,
    ),
    section('要約', h('p', {}, article.summary)),
    explainer(article.explainer),
    isEmpty(article.terms) ? null : section('用語解説',
      h('dl', { class: 'terms' }, article.terms.flatMap((t) => [h('dt', {}, t.term), h('dd', {}, t.description)]))),
    sources(article.sources),
    hasCorrections ? section('訂正',
      h('ul', { class: 'corrections' }, article.corrections.map((c) =>
        h('li', {}, h('span', { class: 'correction-at' }, formatDateTime(c.at)), c.note)))) : null,
    askButton(() => buildAskPrompt({
      article,
      date: daily.date,
      divisionName: division ? `${division.label} ${division.short}` : article.division,
      fieldName: field?.name ?? article.field,
      previousTitle: previous?.article.title ?? null,
    })),
    readPanel(ctx, article),
  );
  node.dataset.title = article.title;
  return node;
}

/**
 * 末尾の「読んだ」ボタン。押すと既読になり、得た経験値を短く表示する。もう一度押すと取り消せる。
 * 画面全体は描き直さず、この欄だけを更新する (ボタンのフォーカスを保つため) 。既読にすると「済」の朱印を押す。
 */
function readPanel(ctx, article) {
  const id = article.id;
  let current = ctx;
  const status = h('div', { class: 'read-status' });
  const button = h('button', { type: 'button', class: 'read-button' });
  const panel = h('section', { class: 'read-panel', 'aria-label': '既読' }, status, button);

  const update = () => {
    const read = current.isRead(id);
    panel.classList.toggle('is-read', read);
    if (read) {
      const xp = xpOfRead(id, current.reads, current.index);
      status.replaceChildren(
        h('span', { class: 'seal', 'aria-hidden': 'true' }, '済'),
        h('span', { class: 'read-status-text' },
          h('span', { class: 'read-status-head' }, `${formatDateTime(current.reads[id].readAt)} に読んだ`),
          xp ? h('span', { class: 'read-status-xp' }, `${xp.total} XP`, xp.bonus ? ` (最新号ボーナス +${xp.bonus} を含む)` : null) : null,
        ),
      );
      button.textContent = '既読を取り消す';
    } else {
      const info = indexArticles(current.index).get(id);
      const xp = info ? articleXp(info, jstIsoString()) : null;
      status.replaceChildren(
        h('span', { class: 'read-status-text' },
          h('span', { class: 'read-status-head' }, '読み終えたら押す'),
          xp ? h('span', { class: 'read-status-xp' }, `今読むと ${xp.total} XP`, xp.bonus ? ` (最新号ボーナス +${xp.bonus} を含む)` : null) : null,
        ),
      );
      button.textContent = '読んだ';
    }
  };

  button.addEventListener('click', () => {
    tap();
    const before = current.refresh();
    const wasRead = before.isRead(id);
    const lostXp = wasRead ? xpOfRead(id, before.reads, before.index)?.total ?? 0 : 0;
    const { saved } = wasRead ? unmarkRead(id) : markRead(id);
    current = current.refresh();
    update();
    if (wasRead) {
      showToast(`既読を取り消した (−${lostXp} XP)`, { kind: 'info' });
    } else {
      celebrate(diffProgress(before.progress, current.progress), { saved });
    }
  });

  update();
  return panel;
}

/**
 * 右下に固定する丸いボタン。押すと、記事の内容を Claude に渡すためのテキストをコピーする。
 * コピーできたら、アイコンをしばらくチェックの印に変え、Claude を開くリンク付きの通知を出す。
 * makeText はボタンを押したときに呼ぶ。
 */
function askButton(makeText) {
  const label = 'Claude に質問するためにコピー';
  const button = h('button', { type: 'button', class: 'ask-fab', 'aria-label': label, title: label }, askIcon(), doneIcon());
  let timer = null;
  button.addEventListener('click', async () => {
    const ok = await copyText(makeText());
    if (!ok) {
      showToast('コピーできなかった', { kind: 'info' });
      return;
    }
    tap();
    button.classList.add('is-done');
    clearTimeout(timer);
    timer = setTimeout(() => button.classList.remove('is-done'), 2000);
    showToast(h('span', { class: 'toast-head' },
      'コピーした',
      externalLink(CLAUDE_URL, 'Claude を開く', { class: 'toast-action' }),
    ), { kind: 'info', duration: 6000 });
  });
  return button;
}

/** 質問のアイコン: 吹き出しの中に「?」 */
function askIcon() {
  return icon('ask-fab-icon',
    ['path', { d: 'M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-7l-4.5 3.5v-3.5H5A1.5 1.5 0 0 1 3.5 16V7A1.5 1.5 0 0 1 5 5.5z' }],
    ['path', { d: 'M10.4 9.5a1.6 1.6 0 1 1 2.3 1.45c-.45.25-.7.6-.7 1.1v.25' }],
    ['circle', { cx: '12', cy: '14.3', r: '1', class: 'dot' }],
  );
}

/** コピーしたあとのアイコン: チェックの印 */
function doneIcon() {
  return icon('ask-fab-done', ['path', { d: 'M6 12.5l4 4 8-9' }]);
}

function icon(className, ...shapes) {
  const ns = 'http://www.w3.org/2000/svg';
  const el = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', class: className, 'aria-hidden': 'true', focusable: 'false' })) el.setAttribute(k, v);
  for (const [tag, attrs] of shapes) {
    const shape = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) shape.setAttribute(k, v);
    el.append(shape);
  }
  return el;
}

/** クリップボードに書く。Clipboard API が使えなければ、選択してコピーする方法を試す */
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = h('textarea', { readonly: true, class: 'visually-hidden' });
    area.value = text;
    document.body.append(area);
    area.select();
    area.setSelectionRange(0, text.length);
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

function section(title, ...body) {
  return h('section', { class: 'article-section' }, h('h2', { class: 'section-rule' }, title), body);
}

function explainer(ex) {
  const items = EXPLAINER_SECTIONS.map(({ key, label }) => {
    const value = ex?.[key];
    if (isEmpty(value)) return null;
    const body = explainerBody(key, value, ex);
    if (!body) return null;
    return h('div', { class: `explainer-item explainer-${key}` }, h('h3', {}, label), body);
  });
  if (items.every((i) => i === null)) return null;
  return section('解説', items);
}

function explainerBody(key, value, ex) {
  switch (key) {
    case 'points':
      return h('ul', { class: 'points' }, value.map((p) => h('li', {}, p)));
    case 'policy_stage':
      return policyStage(value, ex.legal_basis);
    case 'legal_basis':
      return legalBasis(value);
    case 'stakeholders':
      return h('dl', { class: 'stakeholders' }, value.flatMap((s) => [h('dt', {}, s.name), h('dd', {}, s.position)]));
    default:
      return typeof value === 'string' ? h('p', {}, value) : null;
  }
}

function sources(list) {
  if (isEmpty(list)) return null;
  const groups = SOURCE_GROUPS.map((g) => {
    const items = list.filter((s) => g.kinds.includes(s.kind));
    if (items.length === 0) return null;
    return h('div', { class: 'source-group' },
      h('h3', {}, g.label),
      h('ul', { class: 'sources' }, items.map(sourceItem)),
    );
  });
  return section('出典', groups);
}

function sourceItem(s) {
  const kindLabel = SOURCE_KIND_LABELS[s.kind];
  const accessLabel = ACCESS_LABELS[s.access];
  return h('li', { class: 'source' },
    externalLink(s.url, s.title, { class: 'source-title' }),
    h('p', { class: 'source-meta' },
      h('span', {}, s.publisher),
      s.published_at ? h('span', {}, formatFullDate(s.published_at)) : null,
      kindLabel ? h('span', {}, kindLabel) : null,
      accessLabel ? h('span', { class: 'access-badge' }, accessLabel) : null,
    ),
  );
}

function backButton(nav) {
  return h('nav', { class: 'article-nav', 'aria-label': '記事の移動' },
    h('button', {
      type: 'button',
      class: 'back',
      onclick: () => (nav.canGoBack ? history.back() : (location.hash = '#/news/all')),
    }, nav.canGoBack ? '戻る' : 'ニュースへ'),
  );
}

function notFound(nav) {
  return h('div', { class: 'empty' },
    backButton(nav),
    h('h1', { class: 'page-title' }, '記事が見つかりません'),
    h('p', {}, 'リンクの記事 ID が正しいかを確かめてください。過去の記事は「ニュース」のタブから探せます。'),
  );
}
