// JSON の読み込みとキャッシュ。?sample=1 のときは data-sample/ を読む。

const params = new URLSearchParams(location.search);

/** サンプルデータを表示しているか */
export const isSample = params.get('sample') === '1';

const BASE = isSample ? 'data-sample/' : 'data/';
const dailyCache = new Map();
const quizSetCache = new Map();

export class LoadError extends Error {
  constructor(message, { status = null, ...options } = {}) {
    super(message, options);
    this.status = status;
  }
}

async function getJson(path) {
  let res;
  try {
    res = await fetch(path);
  } catch (err) {
    throw new LoadError(`${path} に接続できませんでした`, { cause: err });
  }
  if (!res.ok) throw new LoadError(`${path} を読み込めませんでした (HTTP ${res.status})`, { status: res.status });
  try {
    return await res.json();
  } catch (err) {
    throw new LoadError(`${path} の形式が正しくありません`, { cause: err });
  }
}

export function loadFields() {
  return getJson(`${BASE}fields.json`);
}

/** 索引はキャッシュを避けるため、毎回クエリ文字列を付けて読む */
export function loadIndex() {
  return getJson(`${BASE}index.json?t=${Date.now()}`);
}

/** 索引の中のその日の項目。なければ null */
export function findDay(index, date) {
  return index.days.find((d) => d.date === date) ?? null;
}

/** 索引の中の記事の項目と、その日の項目。なければ null */
export function findIndexArticle(index, id) {
  for (const day of index.days) {
    const article = day.articles.find((a) => a.id === id);
    if (article) return { day, article };
  }
  return null;
}

/**
 * 日次ファイルを読む。訂正したファイルを古いまま表示しないよう、
 * 索引の updated_at (なければ generated_at) をクエリ文字列に付ける。
 */
export async function loadDaily(day) {
  const version = day.updated_at ?? day.generated_at ?? '';
  const key = `${day.date}@${version}`;
  if (!dailyCache.has(key)) {
    const promise = getJson(`${BASE}daily/${day.date}.json?v=${encodeURIComponent(version)}`);
    dailyCache.set(key, promise);
    promise.catch(() => dailyCache.delete(key));
  }
  return dailyCache.get(key);
}

/** クイズのセットがまだないときのクイズの索引 */
export const EMPTY_QUIZ_INDEX = Object.freeze({ schema_version: 1, latest: null, sets: Object.freeze([]) });

/**
 * クイズの索引を読む。キャッシュを避けるため、毎回クエリ文字列を付ける。
 * ファイルがない (404) ときは、セットがないものとして EMPTY_QUIZ_INDEX を返す
 */
export async function loadQuizIndex() {
  try {
    return await getJson(`${BASE}quiz/index.json?t=${Date.now()}`);
  } catch (err) {
    if (err instanceof LoadError && err.status === 404) return EMPTY_QUIZ_INDEX;
    throw err;
  }
}

/**
 * クイズのセットのファイルを読む。entry はクイズの索引の sets の要素。
 * 訂正したファイルを古いまま表示しないよう、索引の updated_at (なければ generated_at) をクエリ文字列に付ける
 */
export async function loadQuizSet(entry) {
  const version = entry.updated_at ?? entry.generated_at ?? '';
  const key = `${entry.id}@${version}`;
  if (!quizSetCache.has(key)) {
    const promise = getJson(`${BASE}quiz/${entry.id}.json?v=${encodeURIComponent(version)}`);
    quizSetCache.set(key, promise);
    promise.catch(() => quizSetCache.delete(key));
  }
  return quizSetCache.get(key);
}

/** 分野マスタを引きやすい形にする。divisions と fields は fields.json のまま残す (progress.js が使う) */
export function indexFields(fields) {
  return {
    divisions: fields.divisions,
    fields: fields.fields,
    divisionsById: new Map(fields.divisions.map((d) => [d.id, d])),
    fieldsById: new Map(fields.fields.map((f) => [f.id, f])),
  };
}
