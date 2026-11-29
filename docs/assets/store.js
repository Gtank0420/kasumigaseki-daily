// 既読データ (localStorage) の読み書き。キーと形式は design/architecture.md の「既読データ」に従う。
import { isSample } from './data.js';
import { jstIsoString } from './dates.js';

/** 既読データのキー。サンプルを表示している間は別のキーを使い、本番の記録に混ぜない */
export const READS_KEY = isSample ? 'kd:v1:sample:reads' : 'kd:v1:reads';

// localStorage が使えないとき (プライベートブラウズの制限など) は、このページを開いている間だけメモリに残す
let memory = null;

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** 既読データを読む。{ 記事ID: { readAt } } */
export function loadReads() {
  if (memory) return { ...memory };
  const ls = storage();
  let raw = null;
  try {
    raw = ls?.getItem(READS_KEY) ?? null;
  } catch {
    raw = null;
  }
  if (raw == null) return {};
  try {
    const data = JSON.parse(raw);
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch {
    // 下で退避する
  }
  // 壊れたデータは上書きする前に別のキーへ退避しておく
  try {
    ls.setItem(`${READS_KEY}:broken`, raw);
    ls.removeItem(READS_KEY);
  } catch {
    // 退避できなくても既読データは空として扱う
  }
  return {};
}

/** 既読データを書く。保存できたら true、メモリにしか残せなかったら false */
function saveReads(reads) {
  const ls = storage();
  try {
    if (!ls) throw new Error('localStorage を使えません');
    ls.setItem(READS_KEY, JSON.stringify(reads));
    memory = null;
    return true;
  } catch (err) {
    console.warn('既読データを保存できませんでした', err);
    memory = { ...reads };
    return false;
  }
}

/** 既読にする。すでに既読なら readAt は変えない (読めない readAt だけは付け直す) */
export function markRead(id, date = new Date()) {
  const reads = loadReads();
  const current = reads[id]?.readAt;
  if (typeof current !== 'string' || Number.isNaN(Date.parse(current))) reads[id] = { readAt: jstIsoString(date) };
  return { reads, saved: saveReads(reads) };
}

/** 既読を取り消す */
export function unmarkRead(id) {
  const reads = loadReads();
  delete reads[id];
  return { reads, saved: saveReads(reads) };
}
