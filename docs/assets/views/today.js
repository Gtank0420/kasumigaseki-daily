import { h, externalLink } from '../dom.js';
import { findDay, loadDaily } from '../data.js';
import { jstDate, addDays, formatDayLabel } from '../dates.js';
import { articleCard } from '../components/card.js';
import { skyline } from '../components/illustrations.js';
import { levelStrip } from '../components/level.js';

/** 今日 #/today: 最新の号を表示する */
export async function renderToday(ctx) {
  const { index, fields } = ctx;
  if (!index.latest) {
    return h('div', { class: 'empty' },
      h('h1', { class: 'page-title' }, '今日のニュース'),
      h('p', {}, 'まだ記事がありません。毎朝6時台に、その日の号が届きます。'),
    );
  }

  const day = findDay(index, index.latest);
  const daily = await loadDaily(day);
  const today = jstDate();

  const hero = h('div', { class: 'hero' },
    h('h1', { class: 'issue-date' }, `${formatDayLabel(daily.date)}の号`),
    h('p', { class: 'issue-count' }, `${daily.articles.length}件のニュース`),
  );
  hero.append(skyline());

  const { latest } = ctx.progress;
  const complete = latest.complete && latest.date === daily.date;

  const head = h('header', { class: 'issue-head' },
    levelStrip(ctx.progress),
    hero,
    daily.date !== today
      ? h('p', { class: 'issue-stale' }, '今日の号はまだ届いていません。届くまでは、この号が最新です。')
      : null,
    h('p', { class: 'headline' }, daily.headline),
    complete ? completeNote(daily.date === today) : null,
  );

  const sections = fields.divisions.map((division) => {
    const articles = daily.articles.filter((a) => a.division === division.id);
    if (articles.length === 0) return null;
    return h('section', { class: `division division-${division.id}`, 'aria-labelledby': `division-${division.id}` },
      h('h2', { class: 'division-head', id: `division-${division.id}` },
        h('span', { class: 'division-label' }, division.label),
        h('span', { class: 'division-name' }, division.short),
        h('span', { class: 'count' }, `${articles.length}件`),
      ),
      h('ul', { class: 'card-list' },
        articles.map((a) => articleCard(a, { ...fields, read: ctx.isRead(a.id), recommended: ctx.isRecommended(a) })),
      ),
    );
  });

  return h('div', { class: 'today' }, head, sections, weeklyMaterials(index, today));
}

/** 号の記事をすべて読んだときの表示 */
function completeNote(isToday) {
  return h('div', { class: 'complete-note', role: 'status' },
    h('span', { class: 'seal', 'aria-hidden': 'true' }, '了'),
    h('p', {},
      h('span', { class: 'complete-head' }, 'この号の記事をすべて読んだ'),
      h('span', { class: 'complete-sub' }, isToday ? '次の号は明日の朝6時台に届く。' : '次の号が届くまで、記録の画面で手薄な分野を確かめられる。'),
    ),
  );
}

/** 直近7日の号にある「今週読むべき資料」 */
function weeklyMaterials(index, today) {
  const from = addDays(today, -6);
  const items = index.days
    .filter((d) => d.date >= from && d.date <= today && Array.isArray(d.weekly_materials))
    .flatMap((d) => d.weekly_materials.map((m) => ({ ...m, issue: d.date })));
  if (items.length === 0) return null;

  return h('section', { class: 'materials', 'aria-labelledby': 'materials-head' },
    h('h2', { class: 'section-head', id: 'materials-head' }, '今週読むべき資料'),
    h('ul', { class: 'material-list' },
      items.map((m) => h('li', { class: 'material' },
        externalLink(m.url, m.title, { class: 'material-title' }),
        h('p', { class: 'material-meta' },
          h('span', {}, m.publisher),
          m.read_minutes ? h('span', {}, `${m.read_minutes}分`) : null,
          h('span', {}, `${formatDayLabel(m.issue)}の号`),
        ),
        m.why ? h('p', { class: 'material-why' }, m.why) : null,
        m.focus ? h('p', { class: 'material-focus' }, h('span', { class: 'material-focus-label' }, '読む箇所'), m.focus) : null,
      )),
    ),
  );
}
