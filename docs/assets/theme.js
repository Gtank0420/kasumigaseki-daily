// 表示テーマ (自動・ライト・ダーク) を画面に当てる。

export const THEMES = [
  { id: 'auto', label: '自動' },
  { id: 'light', label: 'ライト' },
  { id: 'dark', label: 'ダーク' },
];

// index.html の theme-color と同じ値 (style.css の --paper)
const THEME_COLORS = { light: '#ffffff', dark: '#111111' };

/** テーマを当てる。auto (または知らない値) なら端末の設定に従う */
export function applyTheme(theme) {
  const forced = theme === 'light' || theme === 'dark' ? theme : null;
  const root = document.documentElement;
  if (forced) root.dataset.theme = forced;
  else delete root.dataset.theme;
  // ブラウザの枠の色も合わせる。auto のときは media の指定どおりに戻す
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    const own = (meta.getAttribute('media') ?? '').includes('dark') ? THEME_COLORS.dark : THEME_COLORS.light;
    meta.setAttribute('content', forced ? THEME_COLORS[forced] : own);
  }
}
