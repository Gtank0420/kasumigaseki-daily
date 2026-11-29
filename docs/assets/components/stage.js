import { h, isEmpty } from '../dom.js';
import { POLICY_STAGES, LEGAL_LEVELS, skippedStages } from '../labels.js';

/**
 * 政策の段階の進行表示。
 * stage が other のときは進行表示を出さず、note だけを返す。
 * 法律を通らない話では、通らない段階を灰色にする。
 */
export function policyStage(policy, legalBasis) {
  const note = isEmpty(policy.note) ? null : h('p', { class: 'stage-note' }, policy.note);
  const currentIndex = POLICY_STAGES.findIndex((s) => s.id === policy.stage);
  if (policy.stage === 'other' || currentIndex < 0) {
    return h('div', { class: 'stage-block' }, note ?? h('p', { class: 'stage-note' }, '国内の政策の段階には当てはまりません。'));
  }
  const skipped = skippedStages(legalBasis);
  const items = POLICY_STAGES.map((s, i) => {
    let state;
    if (i === currentIndex) state = 'current';
    else if (skipped.has(s.id)) state = 'skipped';
    else if (i < currentIndex) state = 'done';
    else state = 'upcoming';
    return h('li', { class: `stage is-${state}`, 'aria-current': state === 'current' ? 'step' : null },
      h('span', { class: 'stage-dot', 'aria-hidden': 'true' }),
      h('span', { class: 'stage-label' }, s.label),
      state === 'current' ? h('span', { class: 'stage-tag' }, '現在') : null,
      state === 'skipped' ? h('span', { class: 'stage-skip' }, '通らない') : null,
    );
  });
  return h('div', { class: 'stage-block' }, h('ol', { class: 'stages' }, items), note);
}

/** 法令の階層。5つの階層を上位から並べ、関わるものを強調する */
export function legalBasis(basis) {
  const active = new Set(basis.levels ?? []);
  return h('div', { class: 'legal-block' },
    h('ol', { class: 'levels', 'aria-label': '法令の階層 (上位から)' },
      LEGAL_LEVELS.map((l) => h('li', { class: active.has(l.id) ? 'level is-active' : 'level' },
        l.label,
        active.has(l.id) ? h('span', { class: 'visually-hidden' }, ' (関わる)') : null,
      )),
    ),
    isEmpty(basis.laws) ? null : h('p', { class: 'laws' }, h('span', { class: 'laws-label' }, '関係する法令'), basis.laws.join('、')),
    isEmpty(basis.note) ? null : h('p', { class: 'legal-note' }, basis.note),
  );
}
