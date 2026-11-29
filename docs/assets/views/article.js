import { h, isEmpty, externalLink } from '../dom.js';
import { findIndexArticle, loadDaily } from '../data.js';
import { dateOfArticleId, formatDayLabel, formatFullDate, formatDateTime } from '../dates.js';
import { EXPLAINER_SECTIONS, SOURCE_GROUPS, SOURCE_KIND_LABELS, ACCESS_LABELS } from '../labels.js';
import { policyStage, legalBasis } from '../components/stage.js';
import { thumbnail } from '../components/card.js';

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

  const node = h('article', { class: `article division-${article.division}` },
    backButton(nav),
    h('header', { class: 'article-head' },
      h('div', { class: 'article-banner' },
        thumbnail(article.field),
        h('p', { class: 'article-meta' },
          h('span', { class: 'division-label' }, `${division?.label ?? article.division} ${division?.short ?? ''}`),
          h('span', { class: 'field-name' }, field?.name ?? article.field),
          h('span', { class: 'minutes' }, `読了の目安 ${article.read_minutes}分`),
        ),
      ),
      h('h1', { class: 'article-title' }, article.title),
      h('p', { class: 'why' }, h('span', { class: 'why-label' }, 'なぜ重要か'), article.why_important),
      h('p', { class: 'article-issue' }, `${formatFullDate(daily.date)}の号`),
      previous
        ? h('p', { class: 'follow-up' }, `続報です。前回は${formatDayLabel(previous.day.date)}の記事: `,
            h('a', { href: `#/article/${encodeURIComponent(previous.article.id)}` }, previous.article.title))
        : null,
      hasCorrections ? h('p', { class: 'correction-flag' }, '訂正があります。内容は末尾に載せています。') : null,
    ),
    section('要約', h('p', {}, article.summary)),
    explainer(article.explainer),
    isEmpty(article.terms) ? null : section('用語解説',
      h('dl', { class: 'terms' }, article.terms.flatMap((t) => [h('dt', {}, t.term), h('dd', {}, t.description)]))),
    sources(article.sources),
    hasCorrections ? section('訂正',
      h('ul', { class: 'corrections' }, article.corrections.map((c) =>
        h('li', {}, h('span', { class: 'correction-at' }, formatDateTime(c.at)), c.note)))) : null,
  );
  node.dataset.title = article.title;
  return node;
}

function section(title, ...body) {
  return h('section', { class: 'article-section' }, h('h2', {}, title), body);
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
      onclick: () => (nav.canGoBack ? history.back() : (location.hash = '#/today')),
    }, nav.canGoBack ? '戻る' : '今日のニュースへ'),
  );
}

function notFound(nav) {
  return h('div', { class: 'empty' },
    backButton(nav),
    h('h1', { class: 'page-title' }, '記事が見つかりません'),
    h('p', {}, 'リンクの記事 ID が正しいかを確かめてください。過去の記事は「過去」のタブから探せます。'),
  );
}
