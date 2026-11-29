// SVG のレーダーチャート。分野別レベルを区分ごとに描く。色は CSS の変数 (--accent) から取る。

const SVG_NS = 'http://www.w3.org/2000/svg';

const WIDTH = 360;
const RADIUS = 90;
const LABEL_GAP = 14;
const CX = WIDTH / 2;
const CY = RADIUS + LABEL_GAP + 32;
const HEIGHT = CY + RADIUS + LABEL_GAP + 34;

function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v != null) el.setAttribute(k, String(v));
  }
  for (const c of children.flat()) {
    if (c == null) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const round = (n) => Math.round(n * 10) / 10;

/** 軸 i の角度 (真上から時計回り、ラジアン) */
function angle(i, n) {
  return (2 * Math.PI * i) / n;
}

function point(i, n, r) {
  const a = angle(i, n);
  return [round(CX + r * Math.sin(a)), round(CY - r * Math.cos(a))];
}

function polygon(n, r) {
  return Array.from({ length: n }, (_, i) => point(i, n, r).join(',')).join(' ');
}

/** 目盛りの値。最大値が10以下なら1刻み、それより大きければ5等分する */
function ringValues(max) {
  if (max <= 10) return Array.from({ length: max }, (_, i) => i + 1);
  return [1, 2, 3, 4, 5].map((k) => (max * k) / 5);
}

/**
 * レーダーチャート。
 * items: [{ short, level, xp }] (軸の順) 、max: 軸の最大値、label: 読み上げ用の説明
 */
export function radarChart(items, { max, label }) {
  const n = items.length;
  const root = svg('svg', {
    class: 'radar',
    viewBox: `0 0 ${WIDTH} ${HEIGHT}`,
    role: 'img',
    'aria-label': label,
  });
  if (n < 3) return root;

  const grid = svg('g', { class: 'radar-grid', 'aria-hidden': 'true' });
  for (const v of ringValues(max)) {
    grid.append(svg('polygon', { points: polygon(n, (RADIUS * v) / max), class: v === max ? 'radar-ring is-outer' : 'radar-ring' }));
  }
  for (let i = 0; i < n; i += 1) {
    const [x, y] = point(i, n, RADIUS);
    grid.append(svg('line', { x1: CX, y1: CY, x2: x, y2: y, class: 'radar-spoke' }));
  }
  // 外周の目盛りの値を、真上の軸の右に小さく添える
  grid.append(svg('text', { x: CX + 5, y: CY - RADIUS + 11, class: 'radar-scale' }, `Lv.${max}`));
  root.append(grid);

  const values = items.map((item, i) => point(i, n, (RADIUS * Math.min(item.level, max)) / max));
  root.append(svg('polygon', { class: 'radar-area', points: values.map((p) => p.join(',')).join(' '), 'aria-hidden': 'true' }));

  items.forEach((item, i) => {
    const [x, y] = values[i];
    const [lx, ly] = point(i, n, RADIUS + LABEL_GAP);
    const s = Math.sin(angle(i, n));
    const c = Math.cos(angle(i, n));
    const anchor = Math.abs(s) < 0.3 ? 'middle' : s > 0 ? 'start' : 'end';
    // 2行 (分野名とレベル) を、軸の向きに応じて上・中・下にそろえる
    const top = c > 0.3 ? ly - 19 : c < -0.3 ? ly + 12 : ly - 3;
    const g = svg('g', { class: 'radar-axis' },
      svg('title', {}, `${item.short} Lv.${item.level} (${item.xp.toLocaleString('ja-JP')} XP)`),
      svg('circle', { class: 'radar-hit', cx: lx, cy: top, r: 26 }),
      svg('circle', { class: 'radar-dot', cx: x, cy: y, r: 4 }),
      svg('text', { class: 'radar-label', x: lx, y: top, 'text-anchor': anchor }, item.short),
      svg('text', { class: 'radar-level', x: lx, y: top + 15, 'text-anchor': anchor }, `Lv.${item.level}`),
    );
    root.append(g);
  });
  return root;
}
