// SVG の棒グラフ。最近30日の既読数を描く。色は CSS の変数から取る。
import { formatDayLabel } from '../dates.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

const WIDTH = 360;
const HEIGHT = 150;
const PAD = { top: 10, right: 4, bottom: 24, left: 26 };
const BAR_GAP = 3;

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

/** 上の角だけを丸めた棒。下端は基線にそろえる */
function barPath(x, y, w, hgt, r) {
  const rr = Math.min(r, w / 2, hgt);
  return `M${x},${y + hgt}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + hgt}Z`;
}

function shortDate(ymd) {
  const [, m, d] = ymd.split('-').map(Number);
  return `${m}/${d}`;
}

/**
 * 日ごとの件数の棒グラフ。
 * days: [{ date, count }] (古い順) 、today: 今日の日付、label: 読み上げ用の説明
 */
export function dailyBars(days, { today, label }) {
  const root = svg('svg', { class: 'bars', viewBox: `0 0 ${WIDTH} ${HEIGHT}`, role: 'img', 'aria-label': label });
  const n = days.length;
  if (n === 0) return root;

  const peak = Math.max(0, ...days.map((d) => d.count));
  // 目盛りは 0、中間、最大の3本。中間が整数になるよう最大値を偶数に切り上げる
  const yMax = Math.max(4, peak + (peak % 2));
  const plotW = WIDTH - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const band = plotW / n;
  const barW = Math.max(2, band - BAR_GAP);
  const y = (v) => PAD.top + plotH - (plotH * v) / yMax;

  const axis = svg('g', { class: 'bars-axis', 'aria-hidden': 'true' });
  for (const v of [0, yMax / 2, yMax]) {
    axis.append(
      svg('line', { x1: PAD.left, x2: WIDTH - PAD.right, y1: round(y(v)), y2: round(y(v)), class: v === 0 ? 'bars-base' : 'bars-grid' }),
      svg('text', { x: PAD.left - 6, y: round(y(v)) + 4, 'text-anchor': 'end', class: 'bars-tick' }, v),
    );
  }
  // 日付の目盛りは、最初・中ほど・最後 (今日) の3か所だけに付ける
  for (const i of [0, Math.floor((n - 1) / 2), n - 1]) {
    const cx = PAD.left + band * i + band / 2;
    const anchor = i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle';
    const x = i === 0 ? PAD.left : i === n - 1 ? WIDTH - PAD.right : cx;
    axis.append(svg('text', { x: round(x), y: HEIGHT - 6, 'text-anchor': anchor, class: 'bars-tick' }, days[i].date === today ? '今日' : shortDate(days[i].date)));
  }
  root.append(axis);

  days.forEach((d, i) => {
    const x = PAD.left + band * i + (band - barW) / 2;
    const g = svg('g', { class: d.date === today ? 'bars-day is-today' : 'bars-day' },
      svg('title', {}, `${formatDayLabel(d.date)} ${d.count}件`),
      // 当たり判定は棒より広く、プロットの高さいっぱいにとる
      svg('rect', { class: 'bars-hit', x: round(PAD.left + band * i), y: PAD.top, width: round(band), height: plotH }),
    );
    if (d.count > 0) {
      const top = y(d.count);
      g.append(svg('path', { class: 'bars-bar', d: barPath(round(x), round(top), round(barW), round(y(0) - top), 3) }));
    }
    root.append(g);
  });
  return root;
}
