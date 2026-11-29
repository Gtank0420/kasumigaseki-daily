import { h, externalLink } from '../dom.js';
import { findDay, loadDaily } from '../data.js';
import { jstDate, addDays, formatDayLabel } from '../dates.js';
import { storyItem } from '../components/story.js';

/**
 * 今日 #/today: 最新の号を表示する。
 * 区分①の1本目をトップ記事として大きく扱い、残りは見出し中心の一覧にする。
 * 幅の広い画面では、区分①を左の列、今日の総括と区分②を右の列に置く (style.css の .today-grid) 。
 */
export async function renderToday(ctx) {
  const { index, fields } = ctx;
  if (!index.latest) {
    return h('div', { class: 'today empty' },
      h('h1', { class: 'page-title' }, '今日のニュース'),
      h('p', {}, 'まだ記事がありません。毎朝6時台に、その日の号が届きます。'),
    );
  }

  const day = findDay(index, index.latest);
  const daily = await loadDaily(day);
  const today = jstDate();

  const { latest } = ctx.progress;
  const complete = latest.complete && latest.date === daily.date;
  const isToday = daily.date === today;

  const head = h('header', { class: 'issue-head' },
    h('h1', { class: 'visually-hidden' }, `${formatDayLabel(daily.date)}の号、${daily.articles.length}件のニュース`),
    isToday ? null : h('p', { class: 'issue-note' }, `${formatDayLabel(daily.date)}の号を表示しています。今日の号はまだ届いていません。`),
    issueProgress(daily.articles, ctx.isRead),
    complete ? h('p', { class: 'issue-note', role: 'status' },
      h('span', { class: 'issue-note-head' }, 'この号の記事をすべて読んだ。'),
      isToday ? '次の号は明日の朝6時台に届く。' : '次の号が届くまで、記録の画面で手薄な分野を確かめられる。',
    ) : null,
  );

  const topId = daily.articles.find((a) => a.division === fields.divisions[0]?.id)?.id;
  const sections = fields.divisions.map((division) => {
    const articles = daily.articles.filter((a) => a.division === division.id);
    if (articles.length === 0) return null;
    return h('section', { class: `today-section today-${division.id} division-${division.id}`, 'aria-labelledby': `division-${division.id}` },
      h('h2', { class: 'section-rule', id: `division-${division.id}` },
        h('span', { class: 'section-rule-label' }, division.label),
        h('span', {}, division.short),
        h('span', { class: 'section-rule-count' }, `${articles.length}件`),
      ),
      h('ul', { class: 'story-list' },
        articles.map((a) => storyItem(a, {
          ...fields,
          top: a.id === topId,
          read: ctx.isRead(a.id),
          recommended: ctx.isRecommended(a),
        })),
      ),
    );
  });

  const summary = daily.headline
    ? h('section', { class: 'today-section today-summary', 'aria-labelledby': 'summary-head' },
      h('h2', { class: 'section-rule', id: 'summary-head' }, '今日の総括'),
      h('p', { class: 'summary-text' }, daily.headline),
    )
    : null;

  return h('div', { class: 'today' },
    head,
    h('div', { class: 'today-grid' }, sections, summary),
    weeklyMaterials(index, today),
  );
}

/** 号の記事を何本読んだか。記事1本を1目盛りとし、読んだ記事の目盛りを塗る (区分の色) */
function issueProgress(articles, isRead) {
  const readCount = articles.filter((a) => isRead(a.id)).length;
  return h('div', { class: 'issue-progress' },
    h('p', { class: 'issue-progress-text' },
      h('span', {}, `${articles.length}本のうち`),
      h('strong', { class: 'issue-progress-num' }, readCount),
      h('span', {}, '本を読んだ'),
    ),
    h('span', {
      class: 'issue-progress-bar',
      role: 'img',
      'aria-label': `${articles.length}本のうち${readCount}本を読んだ`,
    }, articles.map((a) => h('span', { class: `issue-progress-tick division-${a.division}${isRead(a.id) ? ' is-read' : ''}` }))),
  );
}

/** 直近7日の号にある「今週読むべき資料」 */
function weeklyMaterials(index, today) {
  const from = addDays(today, -6);
  const items = index.days
    .filter((d) => d.date >= from && d.date <= today && Array.isArray(d.weekly_materials))
    .flatMap((d) => d.weekly_materials.map((m) => ({ ...m, issue: d.date })));
  if (items.length === 0) return null;

  return h('section', { class: 'today-section materials', 'aria-labelledby': 'materials-head' },
    h('h2', { class: 'section-rule', id: 'materials-head' }, '今週読むべき資料'),
    h('ul', { class: 'material-list' },
      items.map((m) => h('li', { class: 'material' },
        externalLink(m.url, m.title, { class: 'material-title' }),
        h('p', { class: 'story-meta' },
          h('span', { class: 'story-publisher' }, m.publisher),
          m.read_minutes ? h('span', {}, `${m.read_minutes}分`) : null,
          h('span', {}, `${formatDayLabel(m.issue)}の号`),
        ),
        m.why ? h('p', { class: 'material-why' }, m.why) : null,
        m.focus ? h('p', { class: 'material-focus' }, h('span', { class: 'material-focus-label' }, '読む箇所'), m.focus) : null,
      )),
    ),
  );
}
