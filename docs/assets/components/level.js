import { h } from '../dom.js';
import { showToast } from './toast.js';

const num = (n) => n.toLocaleString('ja-JP');

/** 経験値バー。info は progress.js の levelInfo の戻り値 */
export function xpBar(info, { size = 'md' } = {}) {
  const pct = Math.round(info.ratio * 1000) / 10;
  return h('span', {
    class: `xp-bar xp-bar-${size}`,
    role: 'progressbar',
    'aria-label': '次のレベルまでの経験値',
    'aria-valuemin': 0,
    'aria-valuemax': info.span,
    'aria-valuenow': info.into,
    'aria-valuetext': `${num(info.into)} / ${num(info.span)} XP`,
  }, h('span', { class: 'xp-bar-fill', style: `width: ${pct}%` }));
}

/** 「今日」の上部に置く小さな表示: 総合レベル、経験値バー、連続日数 */
export function levelStrip(progress) {
  const { overall, streak } = progress;
  return h('a', { class: 'level-strip', href: '#/stats', 'aria-label': `記録を見る。総合 Lv.${overall.level} ${overall.title}、次のレベルまで ${num(overall.toNext)} XP、連続 ${streak.current}日` },
    h('span', { class: 'level-strip-level', 'aria-hidden': 'true' }, h('span', { class: 'lv' }, 'Lv.'), overall.level),
    h('span', { class: 'level-strip-body', 'aria-hidden': 'true' },
      h('span', { class: 'level-strip-head' },
        h('span', { class: 'level-strip-title' }, overall.title),
        h('span', { class: 'level-strip-next' }, `あと ${num(overall.toNext)} XP`),
      ),
      xpBar(overall, { size: 'sm' }),
    ),
    h('span', { class: 'level-strip-streak', 'aria-hidden': 'true' },
      h('span', { class: 'streak-num' }, streak.current),
      h('span', { class: 'streak-unit' }, '日連続'),
    ),
  );
}

/**
 * 既読にしたあとの演出。diff は progress.js の diffProgress の戻り値。
 * レベルが上がったときと号を読み終えたときは、XP と合わせて少し長めに出す。
 */
export function celebrate(diff, { saved = true } = {}) {
  const lines = [];
  if (diff.overallUp) {
    lines.push(h('span', { class: 'toast-line' },
      `総合レベルが ${diff.overallUp.level} に上がった`,
      diff.overallUp.titleChanged ? `。称号は「${diff.overallUp.title}」` : null));
  }
  for (const f of diff.fieldUps) {
    lines.push(h('span', { class: 'toast-line' }, `${f.short}が Lv.${f.level} に上がった`));
  }
  if (diff.completed) lines.push(h('span', { class: 'toast-line' }, 'この号の記事をすべて読んだ'));
  if (!saved) lines.push(h('span', { class: 'toast-line toast-warn' }, 'この端末に保存できなかったため、閉じると消える'));

  const levelUp = diff.overallUp || diff.fieldUps.length > 0;
  showToast([
    h('span', { class: 'toast-head' },
      levelUp ? h('span', { class: 'toast-badge' }, 'レベルアップ') : null,
      h('span', { class: 'toast-xp' }, `+${diff.xpGained} XP`),
    ),
    lines,
  ], { kind: levelUp ? 'levelup' : 'xp', duration: lines.length > 0 ? 4200 : 2200 });
}
