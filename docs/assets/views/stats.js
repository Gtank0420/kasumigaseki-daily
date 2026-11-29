import { h } from '../dom.js';
import { xpBar } from '../components/level.js';
import { radarChart } from '../components/radar.js';
import { dailyBars } from '../components/bars.js';
import { fieldIcon } from '../components/illustrations.js';
import { DAILY_CHART_DAYS } from '../progress.js';
import { newsTabOfField } from '../news-list.js';

const num = (n) => n.toLocaleString('ja-JP');

/** 記録 #/stats: レベル、連続日数、分野別のレーダーチャートと表 */
export async function renderStats(ctx) {
  const p = ctx.progress;
  const node = h('div', { class: 'stats' },
    h('h1', { class: 'page-title' }, '学習記録'),
    p.readCount === 0
      ? h('p', { class: 'stats-empty' }, 'まだ読んだ記事がない。記事の末尾で「読んだ」を押すと、ここに記録がたまる。')
      : null,
    overallCard(p),
    streakTiles(p),
    weakFieldsBox(ctx),
    recentChart(p),
    p.divisions.map((d) => divisionSection(d)),
  );
  return node;
}

function overallCard(p) {
  const o = p.overall;
  return h('section', { class: 'overall', 'aria-labelledby': 'overall-head' },
    h('h2', { class: 'visually-hidden', id: 'overall-head' }, '総合レベル'),
    h('div', { class: 'overall-main' },
      h('p', { class: 'overall-level' }, h('span', { class: 'lv' }, 'Lv.'), o.level),
      h('div', { class: 'overall-body' },
        h('p', { class: 'overall-title' }, o.title),
        h('p', { class: 'overall-next' }, `次のレベルまで ${num(o.toNext)} XP`),
      ),
    ),
    xpBar(o),
    h('p', { class: 'overall-meta' },
      h('span', {}, `${num(o.into)} / ${num(o.span)} XP`),
      h('span', {}, `累計 ${num(p.totalXp)} XP`),
      h('span', {}, `既読 ${num(p.readCount)}件`),
    ),
  );
}

function streakTiles(p) {
  return h('section', { class: 'tiles', 'aria-label': '連続日数' },
    tile('連続日数', p.streak.current, '日'),
    tile('最長連続日数', p.streak.longest, '日'),
  );
}

function tile(label, value, unit) {
  return h('div', { class: 'tile' },
    h('p', { class: 'tile-label' }, label),
    h('p', { class: 'tile-value' }, num(value), h('span', { class: 'tile-unit' }, unit)),
  );
}

/** 区分ごとに最も手薄な分野。候補がない区分は出さない */
function weakFieldsBox(ctx) {
  const { progress: p, fields } = ctx;
  const items = fields.divisions
    .map((d) => ({ division: d, field: p.weak[d.id] }))
    .filter((x) => x.field);
  if (items.length === 0) return null;

  const latestDay = ctx.index.days.find((d) => d.date === p.latest.date);
  return h('section', { class: 'weak', 'aria-labelledby': 'weak-head' },
    h('h2', { class: 'section-rule', id: 'weak-head' }, '次に読むと伸びる分野'),
    // 「今日」の一覧と同じく、分野のイラストを右に置く
    h('ul', { class: 'weak-list' }, items.map(({ division, field }) => {
      const pick = latestDay?.articles.find((a) => p.recommendedIds.has(a.id) && a.field === field.id);
      const tab = newsTabOfField(field.id);
      return h('li', { class: `weak-item division-${division.id}` },
        h('div', { class: 'weak-body' },
          h('p', { class: 'weak-division' }, `${division.label} ${division.short}`),
          h('p', { class: 'weak-text' }, '次は', h('strong', {}, field.name), 'を読むと伸びる'),
          h('p', { class: 'weak-meta' }, `Lv.${field.level}・${num(field.xp)} XP`),
          // ニュース画面の、その分野を入れたタブへ移る
          tab ? h('a', { class: 'weak-link', href: `#/news/${encodeURIComponent(tab.id)}` }, `「${tab.label}」の記事を見る`) : null,
          pick ? h('a', { class: 'weak-link', href: `#/article/${encodeURIComponent(pick.id)}` }, `最新の号の記事: ${pick.title}`) : null,
        ),
        h('span', { class: 'story-thumb', 'aria-hidden': 'true' }, fieldIcon(field.id)),
      );
    })),
  );
}

function recentChart(p) {
  const total = p.daily.reduce((s, d) => s + d.count, 0);
  const days = p.daily.filter((d) => d.count > 0).length;
  return h('section', { class: 'recent', 'aria-labelledby': 'recent-head' },
    h('h2', { class: 'section-rule', id: 'recent-head' }, `最近${DAILY_CHART_DAYS}日の既読数`),
    h('p', { class: 'recent-summary' },
      h('span', {}, h('strong', {}, num(total)), '件'),
      h('span', {}, `読んだ日 ${days}日`),
    ),
    h('div', { class: 'chart-box' },
      dailyBars(p.daily, {
        today: p.today,
        label: `最近${DAILY_CHART_DAYS}日の既読数の棒グラフ。合計 ${total}件、読んだ日は ${days}日。`,
      }),
    ),
  );
}

function divisionSection(d) {
  const headId = `stats-${d.id}`;
  return h('section', { class: `stats-division division-${d.id}`, 'aria-labelledby': headId },
    h('h2', { class: 'section-rule', id: headId },
      h('span', { class: 'section-rule-label' }, d.label),
      h('span', {}, d.short),
      h('span', { class: 'section-rule-count' }, `${num(d.readCount)}件・${num(d.xp)} XP`),
    ),
    h('div', { class: 'chart-box' },
      radarChart(d.fields, {
        max: d.radarMax,
        label: `${d.label}の分野別レベルのレーダーチャート。${d.fields.map((f) => `${f.short} Lv.${f.level}`).join('、')}。値は下の表にもある。`,
      }),
    ),
    fieldTable(d),
  );
}

function fieldTable(d) {
  return h('table', { class: 'field-table' },
    h('caption', { class: 'visually-hidden' }, `${d.label} ${d.short}の分野別の記録`),
    h('thead', {},
      h('tr', {},
        h('th', { scope: 'col' }, '分野'),
        h('th', { scope: 'col', class: 'num' }, 'Lv'),
        h('th', { scope: 'col', class: 'num' }, '既読'),
        h('th', { scope: 'col', class: 'num' }, 'XP'),
      ),
    ),
    h('tbody', {},
      d.fields.map((f) => h('tr', {},
        h('th', { scope: 'row' },
          h('span', { class: 'field-cell-icon', 'aria-hidden': 'true' }, fieldIcon(f.id)),
          h('span', { class: 'field-cell-name' }, f.name),
          h('span', { class: 'field-cell-bar', 'aria-hidden': 'true' },
            h('span', { style: `width: ${Math.round(f.ratio * 100)}%` })),
        ),
        h('td', { class: 'num' }, f.level),
        h('td', { class: 'num' }, num(f.readCount)),
        h('td', { class: 'num' }, num(f.xp)),
      )),
    ),
  );
}
