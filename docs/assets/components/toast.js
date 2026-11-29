import { h } from '../dom.js';

// 画面の下 (タブの上) に短く出す通知。読み上げにも伝わるよう、role="status" の領域に入れる。

let region = null;
let timer = null;

function ensureRegion() {
  if (!region || !region.isConnected) {
    region = h('div', { class: 'toast-region', role: 'status', 'aria-live': 'polite' });
    document.body.append(region);
  }
  return region;
}

/**
 * 通知を出す。前の通知が残っていれば置き換える。
 * kind: 'xp' (経験値) 、'levelup' (レベルアップ) 、'info' (そのほか)
 */
export function showToast(content, { kind = 'info', duration = 2600 } = {}) {
  const box = ensureRegion();
  clearTimeout(timer);
  const el = h('div', { class: `toast toast-${kind}` }, content);
  box.replaceChildren(el);
  timer = setTimeout(() => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 250);
  }, duration);
}
