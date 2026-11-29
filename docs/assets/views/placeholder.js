import { h } from '../dom.js';

/** まだ作っていない画面 (過去・記録・設定) */
export function renderPlaceholder(title, description) {
  return async () => h('div', { class: 'empty' },
    h('h1', { class: 'page-title' }, title),
    h('p', {}, description),
  );
}
