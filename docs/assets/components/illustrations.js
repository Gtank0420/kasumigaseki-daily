// 分野のイラストと「今日」の挿絵。すべて自作の SVG で、色は CSS の変数から取る。
// クラスの意味 (style.css の .ill を参照):
//   f: 面 (地の色)   s: 線 (区分の色)   a: 塗り (区分の色)   w: 塗りの上の線 (地の色)

const SVG_NS = 'http://www.w3.org/2000/svg';

/** 分野ごとのイラスト (48×48) */
const FIELD_ICONS = {
  // 電気通信事業・競争政策: スマートフォンと電波
  'ict-telecom': `
    <rect class="f s" x="11" y="7" width="19" height="34" rx="3.5"/>
    <rect class="a" x="14.5" y="11.5" width="12" height="20" rx="1.5" opacity=".22"/>
    <path class="s" d="M18 36.5h5"/>
    <path class="s" d="M34.5 15a7 7 0 0 1 0 9"/>
    <path class="s" d="M38.5 11a12.5 12.5 0 0 1 0 17"/>`,

  // 電波・周波数: 電波塔
  'ict-spectrum': `
    <path class="f s" d="M24 11 16.5 42h15z"/>
    <path class="s" d="M21.4 22h5.2M19.6 30h8.8M18.2 36h11.6M18.6 36l7.4-14M29.4 36 22 22"/>
    <circle class="a" cx="24" cy="8.5" r="2.6"/>
    <path class="s" d="M18.8 5.5a6 6 0 0 0 0 6M29.2 5.5a6 6 0 0 1 0 6M14.6 3a11 11 0 0 0 0 11M33.4 3a11 11 0 0 1 0 11"/>
    <path class="s" d="M10 42h28"/>`,

  // サイバーセキュリティ・通信の秘密・利用者情報: 盾と鍵穴
  'ict-security': `
    <path class="f s" d="M24 5 38 10v12c0 9-6 16-14 20-8-4-14-11-14-20V10z"/>
    <circle class="a" cx="24" cy="20.5" r="3.6"/>
    <path class="a" d="M22.3 22.5h3.4l1.2 8h-5.8z"/>`,

  // インターネット上の情報流通・プラットフォーム: ブラウザと吹き出し
  'ict-platform': `
    <rect class="f s" x="5" y="8" width="38" height="29" rx="3"/>
    <path class="s" d="M5 14h38"/>
    <circle class="a" cx="9.5" cy="11" r="1.1"/>
    <circle class="a" cx="13" cy="11" r="1.1"/>
    <path class="s" d="M12 18.5h13a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-8l-3.2 3v-3H12a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z"/>
    <path class="a" d="M30 23h8a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-.5v3L34 30h-4a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2z"/>`,

  // 放送: アンテナ付きのテレビ
  'ict-broadcast': `
    <path class="s" d="M17 5.5 24 13l7-7.5"/>
    <rect class="f s" x="6" y="13" width="36" height="24" rx="3"/>
    <rect class="a" x="10" y="17" width="22" height="16" rx="1.5"/>
    <path class="w" d="M13 27.5c2-4 4-4 6 0s4 4 6 0 4-4 4-2"/>
    <circle class="s" cx="37" cy="21" r="1.6"/>
    <circle class="s" cx="37" cy="28" r="1.6"/>
    <path class="s" d="M13 37l-2 4.5M35 37l2 4.5"/>`,

  // AI・データ・デジタルインフラ: 半導体チップ
  'ict-ai-infra': `
    <path class="s" d="M19 13V7.5M24 13V7.5M29 13V7.5M19 35v5.5M24 35v5.5M29 35v5.5M13 19H7.5M13 24H7.5M13 29H7.5M35 19h5.5M35 24h5.5M35 29h5.5"/>
    <rect class="f s" x="13" y="13" width="22" height="22" rx="3.5"/>
    <rect class="a" x="18.5" y="18.5" width="11" height="11" rx="2"/>
    <path class="w" d="M21.5 24h5M24 21.5v5"/>`,

  // 研究開発・国際標準化・海外展開: 地球儀と衛星
  'ict-rd-intl': `
    <circle class="f s" cx="22" cy="26" r="15"/>
    <path class="s" d="M7 26h30M22 11c-6.5 5.5-6.5 24.5 0 30 6.5-5.5 6.5-24.5 0-30M10 18.5h24M10 33.5h24"/>
    <rect class="a" x="36" y="4.5" width="7" height="7" rx="1.2" transform="rotate(45 39.5 8)"/>
    <path class="s" d="M33.5 14.5 36.5 11.5"/>`,

  // 郵政: 封筒と郵便記号
  'ict-postal': `
    <rect class="f s" x="5" y="14" width="34" height="25" rx="2.5"/>
    <path class="s" d="M6 16.5 22 28l16-11.5"/>
    <circle class="a" cx="37" cy="13" r="7.5"/>
    <path class="w" d="M33.2 10h7.6M33.2 13h7.6M37 13v5"/>`,

  // 政治・国会: 国会議事堂
  'gov-politics': `
    <path class="s" d="M2.5 42h43"/>
    <rect class="f s" x="4" y="29" width="40" height="13"/>
    <rect class="f s" x="16" y="21" width="16" height="21"/>
    <path class="f s" d="M19 21v-7.5h10V21"/>
    <path class="a" d="M19.5 13.5 24 6l4.5 7.5z"/>
    <path class="s" d="M20 42V31M24 42V31M28 42V31M8 34h5M35 34h5"/>`,

  // 予算・財政・税制: 積んだ硬貨と円
  'gov-budget': `
    <path class="f s" d="M7 26.5v9c0 2 4.5 3.6 10 3.6s10-1.6 10-3.6v-9"/>
    <ellipse class="f s" cx="17" cy="26.5" rx="10" ry="3.6"/>
    <path class="s" d="M7 31c0 2 4.5 3.6 10 3.6S27 33 27 31"/>
    <circle class="a" cx="33" cy="15" r="9.5"/>
    <path class="w" d="M29.3 9.8 33 15l3.7-5.2M33 15v6.5M29.8 16.3h6.4M29.8 19h6.4"/>`,

  // 経済・社会: 棒グラフと上向きの線
  'gov-economy': `
    <path class="s" d="M7 7v33h35"/>
    <rect class="f s" x="12" y="28" width="6" height="12"/>
    <rect class="f s" x="21" y="22" width="6" height="18"/>
    <rect class="f s" x="30" y="25" width="6" height="15"/>
    <path class="s" d="M11 23l8-8 7 5 13-12"/>
    <path class="a" d="M34 6.5h6.5V13z"/>`,

  // 総務省の他分野: 庁舎
  'gov-mic-other': `
    <path class="s" d="M3.5 41h41"/>
    <path class="s" d="M24 12.5V5"/>
    <path class="a" d="M24 5h7l-1.8 2.2L31 9.5h-7z"/>
    <rect class="f s" x="9" y="22" width="30" height="19"/>
    <path class="a" d="M6 23.5 24 12l18 11.5z"/>
    <rect class="a" x="21" y="31" width="6" height="10"/>
    <path class="s" d="M13.5 27v8M17.5 27v8M30.5 27v8M34.5 27v8"/>`,

  // 政府全体のデジタル政策・成長戦略: 歯車と上向きの矢印
  'gov-digital-growth': `
    <circle class="t" cx="19" cy="28" r="11.5" stroke-dasharray="4 5.03"/>
    <circle class="f s" cx="19" cy="28" r="9"/>
    <circle class="a" cx="19" cy="28" r="3.2"/>
    <path class="s s-bold" d="M28 19 40.5 6.5"/>
    <path class="a" d="M33 5.5h8.5V14z"/>`,

  // 外交・安全保障・国際情勢: 並んだ2本の旗
  'gov-diplomacy': `
    <path class="s" d="M6 42h36M11 8v34M37 8v34"/>
    <path class="f s" d="M11 9c4-2 6.5 2 11 0v12c-4.5 2-7-2-11 0z"/>
    <circle class="a" cx="16.5" cy="15" r="2.6"/>
    <path class="a" d="M37 9c-4-2-6.5 2-11 0v12c4.5 2 7-2 11 0z"/>`,

  // 公務員制度・行政のあり方: ネクタイの職員
  'gov-civil-service': `
    <path class="f s" d="M9 42c0-10 6.5-15.5 15-15.5S39 32 39 42z"/>
    <circle class="f s" cx="24" cy="14.5" r="7.5"/>
    <path class="s" d="M19.5 27 24 31l4.5-4"/>
    <path class="a" d="M22.4 30.5h3.2l1 3-2.6 8.5-2.6-8.5z"/>`,
};

function svg(viewBox, markup, attrs = {}) {
  const el = document.createElementNS(SVG_NS, 'svg');
  el.setAttribute('viewBox', viewBox);
  el.setAttribute('aria-hidden', 'true');
  el.setAttribute('focusable', 'false');
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  // markup はこのファイルの定数だけ。データから来た文字列は入れない
  el.innerHTML = markup;
  return el;
}

/** 分野のイラスト。見つからない分野は区分の色の円だけを描く */
export function fieldIcon(fieldId) {
  const markup = FIELD_ICONS[fieldId] ?? '<circle class="f s" cx="24" cy="24" r="14"/>';
  return svg('0 0 48 48', markup, { class: 'ill' });
}

/**
 * 「今日」の挿絵: 朝の霞が関。
 * 左の電波塔は区分① (情報通信行政)、中央の国会議事堂は区分② (行政官の基礎) の色で描く。
 */
export function skyline() {
  const windows = [];
  for (let y = 52; y <= 104; y += 7) windows.push(`M240 ${y}h16`);
  for (let y = 64; y <= 104; y += 7) windows.push(`M266 ${y}h14`);
  return svg('0 0 360 120', `
    <circle class="sky-sun" cx="300" cy="38" r="15"/>
    <g class="sky-far">
      <rect x="6" y="72" width="30" height="42"/>
      <rect x="40" y="58" width="24" height="56"/>
      <rect x="112" y="66" width="30" height="48"/>
      <rect x="196" y="54" width="26" height="60"/>
      <rect x="292" y="62" width="36" height="52"/>
      <rect x="330" y="80" width="30" height="34"/>
    </g>
    <path class="sky-antenna" d="M86 8v12"/>
    <g class="sky-ict">
      <path d="M86 18 83.5 52 77 114h18l-6.5-62z"/>
      <rect x="80" y="50" width="12" height="5" rx="1"/>
      <rect x="232" y="44" width="28" height="70"/>
      <rect x="262" y="58" width="22" height="56"/>
    </g>
    <path class="sky-cut" d="M80.5 82h11M79 98h14"/>
    <path class="sky-win" d="${windows.join('')}"/>
    <g class="sky-gov">
      <rect x="136" y="92" width="78" height="22"/>
      <rect x="160" y="78" width="30" height="36"/>
      <rect x="166" y="62" width="18" height="17"/>
      <path d="M166.5 62 175 46l8.5 16z"/>
    </g>
    <path class="sky-cut" d="M167 114V98M175 114V98M183 114V98M142 100h10M198 100h10"/>
    <rect class="sky-ground" x="0" y="113" width="360" height="7"/>`,
    { class: 'skyline', preserveAspectRatio: 'xMidYMax meet' });
}
