// 既読データとクイズの回答のエクスポートとインポート。形式は design/architecture.md の「エクスポートとインポート」に従う。
// DOM と localStorage に触れないので Node.js のテストから読み込める。
import { jstDate, jstIsoString } from './dates.js';
import { isValidAnswer } from './quiz.js';

export const EXPORT_APP = 'kasumigaseki-daily';

/** このアプリが書き出し、読み込める形式の版。2 でクイズの回答 (quiz) を足した。1 のファイルも読める */
export const FORMAT_VERSION = 2;

const ARTICLE_ID_RE = /^\d{4}-\d{2}-\d{2}-\d{2}$/;
const QUESTION_ID_RE = /^\d{4}-W\d{2}-\d{2}$/;

/** 読み込めないファイルのエラー。message は画面にそのまま出す */
export class ImportError extends Error {}

function isValidReadAt(value) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function isPlainObject(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * エクスポートするデータ。readAt が読めない既読と、形の違うクイズの回答は書き出さない。
 * quiz: クイズの回答 ({ 問題ID: { choice, answeredAt } })
 */
export function buildExport(reads, now = new Date(), { quiz = {} } = {}) {
  const out = {};
  for (const [id, entry] of Object.entries(reads ?? {})) {
    if (isValidReadAt(entry?.readAt)) out[id] = { readAt: entry.readAt };
  }
  const quizOut = {};
  for (const [id, entry] of Object.entries(quiz ?? {})) {
    if (QUESTION_ID_RE.test(id) && isValidAnswer(entry)) quizOut[id] = { choice: entry.choice, answeredAt: entry.answeredAt };
  }
  return { app: EXPORT_APP, format_version: FORMAT_VERSION, exported_at: jstIsoString(now), reads: out, quiz: quizOut };
}

/** エクスポートするファイルの名前。既読とクイズの回答をまとめて書き出す。サンプルのデータは名前で区別する */
export function exportFileName(now = new Date(), sample = false) {
  return `kasumigaseki-daily-${sample ? 'sample-' : ''}data-${jstDate(now)}.json`;
}

/**
 * インポートするファイルの中身を読む。読めないファイルは ImportError を投げる。
 * 記事 ID の形が違うものと readAt が読めないものは読み飛ばし、skipped に数える。
 * 版 1 のファイルにはクイズの回答がない。そのときは quiz を null にし、今のクイズの回答を変えない。
 * 戻り値: { reads, skipped, quiz, quizSkipped, exportedAt }
 */
export function parseImport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ImportError('JSON として読めないファイルである。');
  }
  if (!isPlainObject(data) || data.app !== EXPORT_APP) {
    throw new ImportError('このアプリで書き出したファイルではない。');
  }
  const version = data.format_version;
  if (!Number.isInteger(version) || version < 1) {
    throw new ImportError('ファイルの版 (format_version) が読めない。');
  }
  if (version > FORMAT_VERSION) {
    throw new ImportError(`新しい版のアプリで書き出したファイルである (版 ${version}) 。このアプリが読めるのは版 ${FORMAT_VERSION} までである。`);
  }
  if (!isPlainObject(data.reads)) {
    throw new ImportError('ファイルに既読データ (reads) がない。');
  }
  const reads = {};
  let skipped = 0;
  for (const [id, entry] of Object.entries(data.reads)) {
    if (ARTICLE_ID_RE.test(id) && isValidReadAt(entry?.readAt)) reads[id] = { readAt: entry.readAt };
    else skipped += 1;
  }
  let quiz = null;
  let quizSkipped = 0;
  if (version >= 2 && data.quiz !== undefined) {
    if (!isPlainObject(data.quiz)) throw new ImportError('ファイルのクイズの回答 (quiz) が読めない。');
    quiz = {};
    for (const [id, entry] of Object.entries(data.quiz)) {
      if (QUESTION_ID_RE.test(id) && isValidAnswer(entry)) quiz[id] = { choice: entry.choice, answeredAt: entry.answeredAt };
      else quizSkipped += 1;
    }
  }
  return { reads, skipped, quiz, quizSkipped, exportedAt: typeof data.exported_at === 'string' ? data.exported_at : null };
}

/**
 * 今のクイズの回答に、読み込んだ回答を足す。同じ問題が両方にあれば answeredAt の早いほうを残す
 * (成績に数えるのは初めて答えたときの回答のため) 。
 * 戻り値: { answers, added, updated, unchanged }
 */
export function mergeQuizAnswers(current, incoming) {
  const answers = { ...(current ?? {}) };
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  for (const [id, entry] of Object.entries(incoming ?? {})) {
    if (!isValidAnswer(entry)) continue;
    const existing = answers[id];
    if (!isValidAnswer(existing)) {
      answers[id] = { choice: entry.choice, answeredAt: entry.answeredAt };
      added += 1;
    } else if (Date.parse(entry.answeredAt) < Date.parse(existing.answeredAt)) {
      answers[id] = { choice: entry.choice, answeredAt: entry.answeredAt };
      updated += 1;
    } else {
      unchanged += 1;
    }
  }
  return { answers, added, updated, unchanged };
}

/**
 * 既存の既読データに、読み込んだ既読を足す。同じ ID が両方にあれば readAt の早いほうを残す。
 * 戻り値: { reads, added, updated, unchanged }
 *   added: 新しく既読になった件数、updated: readAt を早いほうに直した件数、unchanged: もともと同じか早かった件数
 */
export function mergeReads(current, incoming) {
  const reads = { ...(current ?? {}) };
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  for (const [id, entry] of Object.entries(incoming ?? {})) {
    if (!isValidReadAt(entry?.readAt)) continue;
    const existing = reads[id]?.readAt;
    if (!isValidReadAt(existing)) {
      reads[id] = { readAt: entry.readAt };
      added += 1;
    } else if (Date.parse(entry.readAt) < Date.parse(existing)) {
      reads[id] = { readAt: entry.readAt };
      updated += 1;
    } else {
      unchanged += 1;
    }
  }
  return { reads, added, updated, unchanged };
}
