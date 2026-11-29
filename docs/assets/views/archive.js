import { h, setChildren } from '../dom.js';
import { jstDate, formatDayLabel } from '../dates.js';
import { storyItem } from '../components/story.js';
import { DEFAULT_FILTER, filterArchive, isFiltered } from '../archive-filter.js';

/** 一度に表示する日数。「さらに表示」で同じ日数ずつ増やす */
const PAGE_DAYS = 14;

// 絞り込みの条件は、記事詳細から戻ったときにも残るよう、ページを開いている間だけ覚えておく
const state = { ...DEFAULT_FILTER, limit: PAGE_DAYS };

/** 過去 #/archive: 索引から日付ごとに記事を並べ、区分・分野・未読で絞り込み、タイトルで検索する */
export async function renderArchive(ctx) {
  const { index, fields } = ctx;
  if (index.days.length === 0) {
    return h('div', { class: 'empty' },
      h('h1', { class: 'page-title' }, '過去の記事'),
      h('p', {}, 'まだ記事がない。号が届くと、ここに日付ごとに並ぶ。'),
    );
  }

  const count = h('p', { class: 'archive-count', role: 'status' });
  const results = h('div', { class: 'archive-results' });
  const clearButton = h('button', { type: 'button', class: 'text-button', onclick: () => reset() }, '条件をクリア');

  const search = h('input', {
    type: 'search',
    class: 'search-input',
    placeholder: 'タイトルで検索',
    enterkeyhint: 'search',
    autocomplete: 'off',
    'aria-label': 'タイトルで検索',
    value: state.query,
    oninput: () => update({ query: search.value }),
  });

  const divisionRadios = [{ id: 'all', label: 'すべて' }, ...fields.divisions].map((d) =>
    h('label', { class: 'segment' },
      h('input', {
        type: 'radio',
        name: 'archive-division',
        value: d.id,
        checked: state.division === d.id,
        onchange: () => update({ division: d.id }),
      }),
      h('span', {}, d.label),
    ));

  const fieldSelect = h('select', {
    class: 'select',
    'aria-label': '分野',
    onchange: () => update({ field: fieldSelect.value }),
  });

  const unread = h('input', {
    type: 'checkbox',
    checked: state.unreadOnly,
    onchange: () => update({ unreadOnly: unread.checked }),
  });

  const form = h('form', { class: 'archive-filters', role: 'search', onsubmit: (e) => {
    e.preventDefault();
    search.blur();
  } },
    // 検索欄の虫眼鏡は、下部のタブのアイコンと同じく線の太さ 1.6 で描く
    h('label', { class: 'search-field' }, searchIcon(), search),
    h('fieldset', { class: 'segmented' },
      h('legend', { class: 'visually-hidden' }, '区分'),
      divisionRadios,
    ),
    h('div', { class: 'filter-row' },
      fieldSelect,
      h('label', { class: 'check' }, unread, h('span', {}, '未読のみ')),
    ),
  );

  function fillFieldOptions() {
    const groups = fields.divisions
      .filter((d) => state.division === 'all' || state.division === d.id)
      .map((d) => h('optgroup', { label: `${d.label} ${d.short}` },
        fields.fields
          .filter((f) => f.division === d.id)
          .sort((a, b) => a.order - b.order)
          .map((f) => h('option', { value: f.id, selected: state.field === f.id }, f.name))));
    setChildren(fieldSelect, h('option', { value: 'all', selected: state.field === 'all' }, 'すべての分野'), groups);
  }

  function update(patch) {
    Object.assign(state, patch, { limit: PAGE_DAYS });
    if ('division' in patch) {
      // 選んでいた分野が新しい区分になければ、分野の絞り込みを外す
      const fieldDivision = fields.fieldsById.get(state.field)?.division;
      if (state.division !== 'all' && fieldDivision !== state.division) state.field = 'all';
      fillFieldOptions();
    }
    drawResults();
  }

  function reset() {
    Object.assign(state, DEFAULT_FILTER, { limit: PAGE_DAYS });
    search.value = '';
    for (const radio of form.querySelectorAll('input[type="radio"]')) radio.checked = radio.value === 'all';
    unread.checked = false;
    fillFieldOptions();
    drawResults();
  }

  function drawResults() {
    const { days, total, matched } = filterArchive(index, state, ctx.progress.readIds);
    const filtered = isFiltered(state);
    setChildren(count,
      filtered ? `${matched}件 (全${total}件) ` : `全${total}件・${index.days.length}号`,
      filtered ? clearButton : null,
    );
    if (days.length === 0) {
      setChildren(results, h('p', { class: 'archive-empty' }, '条件に合う記事がない。'));
      return;
    }
    const shown = days.slice(0, state.limit);
    const rest = days.length - shown.length;
    setChildren(results,
      shown.map(({ day, articles }) => daySection(ctx, day, articles, filtered)),
      rest > 0
        ? h('button', {
          type: 'button',
          class: 'more-button',
          onclick: () => {
            state.limit += PAGE_DAYS;
            drawResults();
          },
        }, `さらに表示 (残り${rest}号)`)
        : null,
    );
  }

  fillFieldOptions();
  drawResults();

  return h('div', { class: 'archive' },
    h('h1', { class: 'page-title' }, '過去の記事'),
    form,
    count,
    results,
  );
}

/** 1日分の記事 */
function daySection(ctx, day, articles, filtered) {
  const headId = `archive-${day.date}`;
  const all = day.articles.length;
  return h('section', { class: 'archive-day', 'aria-labelledby': headId },
    h('h2', { class: 'section-rule', id: headId },
      h('span', {}, `${dayLabel(day.date)}の号`),
      h('span', { class: 'section-rule-count' }, filtered && articles.length !== all ? `${articles.length} / ${all}件` : `${all}件`),
    ),
    // 「今日」と同じ行で並べる。索引には出典がないので、発信元と公表日は出ない
    h('ul', { class: 'story-list' },
      articles.map((a) => storyItem(a, { ...ctx.fields, read: ctx.isRead(a.id), recommended: ctx.isRecommended(a) })),
    ),
  );
}

function searchIcon() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'search-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of [['circle', { cx: 10.5, cy: 10.5, r: 6 }], ['path', { d: 'M15 15l4.5 4.5' }]]) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.append(el);
  }
  return svg;
}

/** 今年の日付は「11月29日 (日)」、ほかの年は年を付ける */
function dayLabel(date) {
  const year = date.slice(0, 4);
  return year === jstDate().slice(0, 4) ? formatDayLabel(date) : `${year}年${formatDayLabel(date)}`;
}
