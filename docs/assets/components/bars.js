// SVG の棒グラフ。最近30日の既読数と、クイズのセットごとの得点を描く。色は CSS の変数から取る。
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

/**
 * クイズのセットごとの得点の棒グラフ。棒の高さは「正解の数 ÷ 問題の数」。
 * sets: quiz.js の setResult の値 (古い順) 、label: 読み上げ用の説明。
 * 途中のセットは棒を薄くし、日付の目盛りの下に「途中」と添える。棒の上には「正解の数/問題の数」を書く
 */
export function scoreBars(sets, { label }) {
  const root = svg('svg', { class: 'bars score-bars', viewBox: `0 0 ${WIDTH} ${HEIGHT + 14}`, role: 'img', 'aria-label': label });
  const n = sets.length;
  if (n === 0) return root;

  const left = 36; // 「100%」の目盛りが入る幅
  const plotW = WIDTH - left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const band = plotW / n;
  const barW = Math.min(36, Math.max(2, band - BAR_GAP * 4));
  const top = PAD.top + 14; // 棒の上に得点を書く余白
  const usable = plotH - 14;
  const y = (ratio) => top + usable - usable * ratio;

  const axis = svg('g', { class: 'bars-axis', 'aria-hidden': 'true' });
  for (const v of [0, 0.5, 1]) {
    axis.append(
      svg('line', { x1: left, x2: WIDTH - PAD.right, y1: round(y(v)), y2: round(y(v)), class: v === 0 ? 'bars-base' : 'bars-grid' }),
      svg('text', { x: left - 6, y: round(y(v)) + 4, 'text-anchor': 'end', class: 'bars-tick' }, `${v * 100}%`),
    );
  }
  root.append(axis);

  sets.forEach((s, i) => {
    const cx = left + band * i + band / 2;
    const ratio = s.count > 0 ? s.correct / s.count : 0;
    const inProgress = s.answered < s.count;
    const note = inProgress ? ` (途中。${s.answered}問に答えた)` : '';
    const g = svg('g', { class: inProgress ? 'bars-day is-progress' : 'bars-day' },
      svg('title', {}, `${formatDayLabel(s.from)}の週 ${s.correct}/${s.count}問正解${note}`),
      svg('rect', { class: 'bars-hit', x: round(left + band * i), y: PAD.top, width: round(band), height: plotH }),
    );
    if (s.correct > 0) {
      const t = y(ratio);
      g.append(svg('path', { class: 'bars-bar', d: barPath(round(cx - barW / 2), round(t), round(barW), round(y(0) - t), 3) }));
    }
    g.append(
      svg('text', { x: round(cx), y: round(y(ratio)) - 4, 'text-anchor': 'middle', class: 'bars-value', 'aria-hidden': 'true' }, `${s.correct}/${s.count}`),
      svg('text', { x: round(cx), y: HEIGHT - 6, 'text-anchor': 'middle', class: 'bars-tick', 'aria-hidden': 'true' }, shortDate(s.from)),
      inProgress ? svg('text', { x: round(cx), y: HEIGHT + 8, 'text-anchor': 'middle', class: 'bars-tick', 'aria-hidden': 'true' }, '途中') : null,
    );
    root.append(g);
  });
  return root;
}
