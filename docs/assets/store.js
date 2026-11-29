// 既読データと設定 (localStorage) の読み書き。キーと形式は design/architecture.md の「既読データ」に従う。
import { isSample } from './data.js';
import { jstIsoString } from './dates.js';
import { mergeReads } from './transfer.js';

/** 既読データのキー。サンプルを表示している間は別のキーを使い、本番の記録に混ぜない */
export const READS_KEY = isSample ? 'kd:v1:sample:reads' : 'kd:v1:reads';

/** 設定のキー。本番とサンプルで共通にする */
export const SETTINGS_KEY = 'kd:v1:settings';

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

/**
 * 読み込んだ既読を今の既読データに足して保存する (同じ ID なら readAt の早いほうを残す) 。
 * 戻り値: mergeReads の結果に saved (保存できたか) を足したもの
 */
export function importReads(incoming) {
  const result = mergeReads(loadReads(), incoming);
  return { ...result, saved: saveReads(result.reads) };
}

/** 既読データをすべて消す。設定は消さない。消せたら true */
export function clearReads() {
  const ls = storage();
  try {
    if (!ls) throw new Error('localStorage を使えません');
    ls.removeItem(READS_KEY);
    memory = null;
    return true;
  } catch (err) {
    console.warn('既読データを消せませんでした', err);
    memory = {};
    return false;
  }
}

/** 設定を読む。読めなければ空のオブジェクト */
export function loadSettings() {
  try {
    const data = JSON.parse(storage()?.getItem(SETTINGS_KEY) ?? '{}');
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch {
    return {};
  }
}

/** 設定の一部を書き換えて保存する。保存できたら true */
export function saveSettings(patch) {
  const next = { ...loadSettings(), ...patch };
  try {
    storage().setItem(SETTINGS_KEY, JSON.stringify(next));
    return true;
  } catch (err) {
    console.warn('設定を保存できませんでした', err);
    return false;
  }
}
