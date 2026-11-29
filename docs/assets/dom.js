// DOM を組み立てる小さな補助関数。文字列はすべてテキストとして入れる (innerHTML は使わない)。

/**
 * 要素を作る。
 * props: class、dataset、on<イベント名> (関数)、それ以外は属性として設定する。
 * children: Node、文字列、数値、配列。null、undefined、false は無視する。
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, String(value));
  }
  append(el, children);
  return el;
}

/** 子要素を入れ替える。children は h() と同じく配列を受け付け、null、undefined、false は無視する */
export function setChildren(el, ...children) {
  el.replaceChildren();
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
}

/** 値が空 (null、undefined、空文字、空配列) かどうか */
export function isEmpty(value) {
  if (value == null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/** 外部リンク */
export function externalLink(href, text, props = {}) {
  return h('a', { ...props, href, target: '_blank', rel: 'noopener noreferrer' }, text);
}
