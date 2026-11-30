// 操作したときの軽い触覚フィードバック。
// Vibration API (navigator.vibrate) を使う。Android の Chrome などで振動し、
// 対応しないブラウザ (iPhone の Safari、パソコンなど) では何もしない。
// 端末がサイレントモードのとき、Android の Chrome は振動しない。ページの側からは変えられない。

// 「ブーッ」ではなく「コッ」に近い短い感触にするため、短くする。短すぎると端末によっては感じない
const TAP_MS = 6;

/** 軽く1回振動させる。利用者の操作 (タップなど) を受けて呼ぶ */
export function tap() {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(TAP_MS);
  } catch {
    // 振動できなくても操作には影響させない
  }
}
