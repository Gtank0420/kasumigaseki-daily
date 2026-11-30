// 既読データと設定 (localStorage) の読み書き。キーと形式は design/architecture.md の「既読データ」に従う。
import { isSample } from './data.js';
import { jstIsoString } from './dates.js';
import { mergeReads, mergeQuizAnswers } from './transfer.js';
import { changesBetween } from './sync-merge.js';
import { recordAnswer } from './quiz.js';

/** 既読データのキー。サンプルを表示している間は別のキーを使い、本番の記録に混ぜない */
export const READS_KEY = isSample ? 'kd:v1:sample:reads' : 'kd:v1:reads';

/** クイズの回答のキー。既読データと同じく、サンプルを表示している間は別のキーを使う */
export const QUIZ_KEY = isSample ? 'kd:v1:sample:quiz' : 'kd:v1:quiz';

/** 設定のキー。本番とサンプルで共通にする */
export const SETTINGS_KEY = 'kd:v1:settings';

// localStorage が使えないとき (プライベートブラウズの制限など) は、このページを開いている間だけメモリに残す
let memory = null;

// 既読を付け外ししたときに呼ぶ関数 (既読の同期が、まだ送っていない変更に積むのに使う)
const listeners = new Set();

/** 端末で既読が変わったら呼ぶ関数を登録する。関数は { 記事ID: 既読にした日時 (外したなら null) } を受け取る */
export function onReadsChanged(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify(before, after) {
  const changes = changesBetween(before, after);
  if (Object.keys(changes).length === 0) return;
  for (const fn of listeners) fn(changes);
}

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
  const before = loadReads();
  const reads = { ...before };
  const current = reads[id]?.readAt;
  if (typeof current !== 'string' || Number.isNaN(Date.parse(current))) reads[id] = { readAt: jstIsoString(date) };
  const saved = saveReads(reads);
  notify(before, reads);
  return { reads, saved };
}

/** 既読を取り消す */
export function unmarkRead(id) {
  const before = loadReads();
  const reads = { ...before };
  delete reads[id];
  const saved = saveReads(reads);
  notify(before, reads);
  return { reads, saved };
}

/**
 * 読み込んだ既読を今の既読データに足して保存する (同じ ID なら readAt の早いほうを残す) 。
 * 戻り値: mergeReads の結果に saved (保存できたか) を足したもの
 */
export function importReads(incoming) {
  const before = loadReads();
  const result = mergeReads(before, incoming);
  const saved = saveReads(result.reads);
  notify(before, result.reads);
  return { ...result, saved };
}

/** 同期で取り込んだ既読を書く。取り込んだ変更を送り返さないよう、onReadsChanged の関数は呼ばない */
export function saveSyncedReads(reads) {
  return saveReads(reads);
}

/** 既読データをすべて消す。設定は消さない。消せたら true */
export function clearReads() {
  const before = loadReads();
  const ls = storage();
  let ok;
  try {
    if (!ls) throw new Error('localStorage を使えません');
    ls.removeItem(READS_KEY);
    memory = null;
    ok = true;
  } catch (err) {
    console.warn('既読データを消せませんでした', err);
    memory = {};
    ok = false;
  }
  notify(before, {});
  return ok;
}

// ---- クイズの回答 (design/architecture.md の「クイズの回答」) ----

// localStorage に書けないときは、このページを開いている間だけメモリに残す
let quizMemory = null;

/** クイズの回答を読む。{ 問題ID: { choice, answeredAt } } */
export function loadQuizAnswers() {
  if (quizMemory) return { ...quizMemory };
  const ls = storage();
  let raw = null;
  try {
    raw = ls?.getItem(QUIZ_KEY) ?? null;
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
  try {
    ls.setItem(`${QUIZ_KEY}:broken`, raw);
    ls.removeItem(QUIZ_KEY);
  } catch {
    // 退避できなくても回答は空として扱う
  }
  return {};
}

function saveQuizAnswers(answers) {
  const ls = storage();
  try {
    if (!ls) throw new Error('localStorage を使えません');
    ls.setItem(QUIZ_KEY, JSON.stringify(answers));
    quizMemory = null;
    return true;
  } catch (err) {
    console.warn('クイズの回答を保存できませんでした', err);
    quizMemory = { ...answers };
    return false;
  }
}

/**
 * 問題に初めて答えたときの回答を保存する。すでに回答がある問題は変えない。
 * 戻り値: { answers, recorded, saved }。saved は localStorage に保存できたか
 */
export function answerQuiz(questionId, choice, date = new Date()) {
  const result = recordAnswer(loadQuizAnswers(), questionId, choice, date);
  const saved = result.recorded ? saveQuizAnswers(result.answers) : true;
  return { ...result, saved };
}

/**
 * 読み込んだクイズの回答を今の回答に足して保存する (同じ問題なら answeredAt の早いほうを残す) 。
 * 戻り値: mergeQuizAnswers の結果に saved (保存できたか) を足したもの
 */
export function importQuizAnswers(incoming) {
  const result = mergeQuizAnswers(loadQuizAnswers(), incoming);
  const saved = saveQuizAnswers(result.answers);
  return { ...result, saved };
}

/** クイズの回答をすべて消す。既読データと設定は消さない。消せたら true */
export function clearQuizAnswers() {
  const ls = storage();
  try {
    if (!ls) throw new Error('localStorage を使えません');
    ls.removeItem(QUIZ_KEY);
    quizMemory = null;
    return true;
  } catch (err) {
    console.warn('クイズの回答を消せませんでした', err);
    quizMemory = {};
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
