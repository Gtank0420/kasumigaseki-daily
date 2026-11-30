import { h } from '../dom.js';
import { formatDayLabel } from '../dates.js';
import { SET_STATES } from '../quiz.js';

/**
 * クイズの一覧 #/quiz: 前の週のニュースから作った選択式のクイズを、新しいセットから順に並べる。
 * クイズの索引だけで描き、セットのファイルは読まない。成績の計算は quiz.js の computeQuizStats に従う。
 */
export async function renderQuizList(ctx) {
  if (!ctx.quiz) return quizLoadError(ctx);
  const { sets, latest, answered, correct, rate } = ctx.quiz;

  const node = h('div', { class: 'quiz-list-page' },
    h('h1', { class: 'page-title' }, 'クイズ'),
    answered > 0
      ? h('p', { class: 'quiz-summary' },
          `これまでの正答率 ${percent(rate)} (${correct}/${answered}問) `,
          h('a', { href: '#/stats', class: 'quiz-summary-link' }, '記録を見る'))
      : sets.length > 0 ? h('p', { class: 'quiz-lead' }, '前の週のニュースから作った選択式のクイズ。毎週月曜の朝に届く。') : null,
    latest && latest.state !== SET_STATES.done ? featured(latest) : null,
    sets.length > 0
      ? h('section', { 'aria-labelledby': 'quiz-sets-head' },
          h('h2', { class: 'section-rule', id: 'quiz-sets-head' }, 'これまでのクイズ'),
          h('ul', { class: 'quiz-sets' }, sets.map(setItem)))
      : h('p', { class: 'quiz-empty' }, 'クイズはまだない。毎週月曜の朝に、前の週のニュースから作る。'),
  );
  return node;
}

/** 「11月23日 (月) 〜11月29日 (日) の週」。括弧の前後には半角スペースを入れる */
export function weekLabel(set) {
  return `${formatDayLabel(set.from)} 〜${formatDayLabel(set.to)} の週`;
}

/** 正答率を「72%」の形にする。答えた問題がなければ「—」 */
export function percent(value) {
  return value == null ? '—' : `${Math.round(value * 100)}%`;
}

/** セットの状態を「未着手」「途中 4/10」「7/10 正解」の形にする */
export function stateLabel(result) {
  if (result.state === SET_STATES.new) return '未着手';
  if (result.state === SET_STATES.progress) return `途中 ${result.answered}/${result.count}`;
  return `${result.correct}/${result.count} 正解`;
}

/** 未着手か途中の最新のセット。一覧の上に置き、「始める」か「続きから」のボタンを付ける */
function featured(result) {
  const started = result.state === SET_STATES.progress;
  return h('section', { class: 'quiz-featured', 'aria-labelledby': 'quiz-featured-head' },
    h('p', { class: 'quiz-featured-label', id: 'quiz-featured-head' }, '最新のクイズ'),
    h('p', { class: 'quiz-featured-week' }, weekLabel(result)),
    h('p', { class: 'quiz-featured-meta' }, started ? `${result.count}問中 ${result.answered}問に答えた` : `${result.count}問`),
    h('a', { class: 'button quiz-start', href: setHref(result) }, started ? '続きから' : '始める'),
  );
}

function setItem(result) {
  return h('li', { class: `quiz-set is-${result.state}` },
    h('a', { class: 'quiz-set-link', href: setHref(result) },
      h('span', { class: 'quiz-set-week' }, weekLabel(result)),
      h('span', { class: 'quiz-set-meta' },
        h('span', {}, `${result.count}問`),
        h('span', { class: 'quiz-set-state' }, stateLabel(result)),
      ),
    ),
  );
}

function setHref(result) {
  return `#/quiz/${encodeURIComponent(result.id)}`;
}

/** クイズの索引を読めなかったとき。ニュースの画面は使えるので、クイズの画面にだけ再読み込みボタンを出す */
export function quizLoadError(ctx) {
  return h('div', { class: 'error-box', role: 'alert' },
    h('h1', { class: 'page-title' }, 'クイズを読み込めませんでした'),
    h('p', {}, '通信の状態を確かめてから、もう一度読み込んでください。'),
    ctx.quizError ? h('p', { class: 'error-detail' }, ctx.quizError.message ?? String(ctx.quizError)) : null,
    h('button', { type: 'button', class: 'button', onclick: () => ctx.reloadQuiz() }, 'もう一度読み込む'),
  );
}
