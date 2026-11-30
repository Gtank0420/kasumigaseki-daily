// 日本時間の日付を扱う関数。DOM に触れないので Node.js のテストからも読み込める。

const JST = 'Asia/Tokyo';
const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: JST,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Date を日本時間の YYYY-MM-DD にする */
export function jstDate(date = new Date()) {
  const parts = Object.fromEntries(partsFormatter.formatToParts(date).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** Date を日本時間の ISO 8601 (+09:00 付き、秒まで) にする。例: 2026-11-30T07:42:10+09:00 */
export function jstIsoString(date = new Date()) {
  const shifted = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  return `${shifted.toISOString().slice(0, 19)}+09:00`;
}

/** YYYY-MM-DD に日数を足す (負の数で引く) */
export function addDays(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

/** YYYY-MM-DD の曜日。月曜を 0、日曜を 6 とする */
export function weekdayFromMonday(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/**
 * YYYY-MM-DD を含む週の ISO 8601 の週番号を「2026-W49」の形で返す。クイズのセット ID に使う。
 * 週は月曜に始まる。年は、その週の木曜日が属する年 (ISO 8601 の年) にする。2027-01-01 は 2026-W53 になる
 */
export function isoWeekId(ymd) {
  const thursday = addDays(ymd, 3 - weekdayFromMonday(ymd));
  const year = Number(thursday.slice(0, 4));
  const dayOfYear = (Date.parse(`${thursday}T00:00:00Z`) - Date.UTC(year, 0, 1)) / 86400000;
  const week = Math.floor(dayOfYear / 7) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/** YYYY-MM-DD を「11月29日 (日)」の形にする */
export function formatDayLabel(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}月${d}日 (${weekday})`;
}

/** YYYY-MM-DD を「11月29日」の形にする */
export function formatMonthDay(ymd) {
  const [, m, d] = ymd.split('-').map(Number);
  return `${m}月${d}日`;
}

/** YYYY-MM-DD を「2026年11月29日」の形にする */
export function formatFullDate(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return `${y}年${m}月${d}日`;
}

/** ISO 8601 の日時を、日本時間の「11月28日 12:10」の形にする */
export function formatDateTime(iso) {
  const date = new Date(iso);
  const ymd = jstDate(date);
  const time = new Intl.DateTimeFormat('ja-JP', { timeZone: JST, hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
  const [, m, d] = ymd.split('-').map(Number);
  return `${m}月${d}日 ${time}`;
}

/** 記事 ID (YYYY-MM-DD-NN) から日付を取り出す。形式が違えば null */
export function dateOfArticleId(id) {
  const match = /^(\d{4}-\d{2}-\d{2})-\d{2}$/.exec(id);
  return match ? match[1] : null;
}
