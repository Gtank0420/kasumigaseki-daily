// データ (fields.json、index.json、history.json、daily/*.json) を、design/data-schema.md の「8. 検証」に沿って確かめる。
// クイズ (quiz/index.json、quiz/YYYY-Www.json) は「9. クイズ」の「検証」に沿って確かめる。quiz/ がなければ飛ばす。
// Node.js の標準機能だけで書く。
//
// 使い方:
//   node scripts/validate-data.mjs                         本番のデータ (docs/data/) を確かめる
//   node scripts/validate-data.mjs --dir docs/data-sample  サンプルデータを確かめる
// 問題があれば一覧を出し、終了コード 1 で終わる。
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { POLICY_STAGES, LEGAL_LEVELS, EXPLAINER_SECTIONS, SOURCE_KIND_LABELS, ACCESS_LABELS } from '../docs/assets/labels.js';
import { addDays, isoWeekId, weekdayFromMonday } from '../docs/assets/dates.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const DEFAULT_DIR = join(ROOT, 'docs', 'data');

export const SCHEMA_VERSION = 2;
/** クイズのファイルの schema_version。ニュースのファイルとは別に数える */
export const QUIZ_SCHEMA_VERSION = 1;
const STAGE_VALUES = [...POLICY_STAGES.map((s) => s.id), 'other'];
const LEVEL_VALUES = LEGAL_LEVELS.map((l) => l.id);
const EXPLAINER_KEYS = EXPLAINER_SECTIONS.map((s) => s.key);
const SOURCE_KINDS = Object.keys(SOURCE_KIND_LABELS);
const SOURCE_ACCESS = Object.keys(ACCESS_LABELS);
/** 区分②で null にしてはいけない解説の項目 */
const GOV_REQUIRED = ['background', 'points', 'next'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_RE = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d+)?\+09:00$/;
const ARTICLE_ID_RE = /^(\d{4}-\d{2}-\d{2})-(\d{2})$/;
const DAILY_NAME_RE = /^(\d{4}-\d{2}-\d{2})\.json$/;
const FULLWIDTH_PAREN_RE = /[（）]/;
const QUIZ_SET_ID_RE = /^\d{4}-W\d{2}$/;
const QUIZ_QUESTION_ID_RE = /^(\d{4}-W\d{2})-(\d{2})$/;
const QUIZ_NAME_RE = /^(\d{4}-W\d{2})\.json$/;
/** 選択肢の数 */
const QUIZ_CHOICES = 4;

// ---- 値の確かめ方。正しければ true、違えば直し方を書いた文を返す ----

function kindOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
}

function isDate(v) {
  if (typeof v !== 'string' || !DATE_RE.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

function isDateTime(v) {
  const m = typeof v === 'string' ? DATETIME_RE.exec(v) : null;
  return Boolean(m) && isDate(m[1]) && !Number.isNaN(Date.parse(v));
}

const is = {
  str: (v) => (typeof v === 'string' && v.trim() !== '') || '空でない文字列にする',
  text: (v) => typeof v === 'string' || '文字列にする (空文字でもよい)',
  date: (v) => isDate(v) || 'YYYY-MM-DD の日付にする',
  datetime: (v) => isDateTime(v) || '+09:00 付きの日時 (例: 2026-11-30T06:24:51+09:00) にする',
  positive: (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0) || '正の数にする',
  count: (v) => (Number.isInteger(v) && v >= 0) || '0 以上の整数にする',
  int: (v) => Number.isInteger(v) || '整数にする',
  array: (v) => Array.isArray(v) || '配列にする',
  object: (v) => kindOf(v) === 'object' || 'オブジェクトにする',
  https: (v) => (typeof v === 'string' && /^https:\/\/\S+$/.test(v)) || 'https:// で始まる URL にする',
  schema: (v) => v === SCHEMA_VERSION || `${SCHEMA_VERSION} にする`,
  quizSchema: (v) => v === QUIZ_SCHEMA_VERSION || `${QUIZ_SCHEMA_VERSION} にする (クイズのファイルはニュースのファイルと別に数える)`,
  quizSetId: (v) => (typeof v === 'string' && QUIZ_SET_ID_RE.test(v)) || 'YYYY-Www の形 (例: 2026-W49) にする',
  quizQuestionId: (v) => (typeof v === 'string' && QUIZ_QUESTION_ID_RE.test(v)) || 'YYYY-Www-NN の形 (例: 2026-W49-01) にする',
  articleId: (v) => (typeof v === 'string' && ARTICLE_ID_RE.test(v) && isDate(v.slice(0, 10))) || 'YYYY-MM-DD-NN の形にする',
  nullable: (check) => (v) => v === null || check(v),
  oneOf: (values) => (v) => values.includes(v) || `次のどれかにする: ${values.join(', ')}`,
  strings: (v) => (Array.isArray(v) && v.every((x) => typeof x === 'string' && x.trim() !== '')) || '空でない文字列の配列にする',
};

// ---- 問題の記録 ----

class Report {
  constructor() {
    this.errors = [];
  }

  error(file, path, message) {
    this.errors.push({ file, path, message });
  }
}

/** JSON の中の位置を「articles[0].explainer」の形で書く */
function at(path, key) {
  if (typeof key === 'number') return `${path}[${key}]`;
  return path ? `${path}.${key}` : key;
}

/**
 * obj[key] を確かめる。キーがなければ「必須項目がない」とする (optional なら何もしない) 。
 * 正しければ true を返す。
 */
function field(r, file, path, obj, key, check, { optional = false } = {}) {
  if (!Object.hasOwn(obj, key)) {
    if (!optional) r.error(file, at(path, key), '必須項目がない');
    return false;
  }
  const result = check(obj[key]);
  if (result !== true) {
    r.error(file, at(path, key), result);
    return false;
  }
  return true;
}

/** 値がオブジェクトでなければ記録して false を返す */
function object(r, file, path, value) {
  if (kindOf(value) === 'object') return true;
  r.error(file, path || '(ファイル全体)', `オブジェクトにする (今は ${kindOf(value)})`);
  return false;
}

/** 文字列の中に全角の括弧がないか、JSON 全体をたどって確かめる */
function checkParens(r, file, value, path = '') {
  if (typeof value === 'string') {
    if (FULLWIDTH_PAREN_RE.test(value)) r.error(file, path || '(値)', '全角の括弧「（」「）」がある。半角の () にし、前後に半角スペースを入れる');
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => checkParens(r, file, v, at(path, i)));
  } else if (kindOf(value) === 'object') {
    for (const [k, v] of Object.entries(value)) checkParens(r, file, v, at(path, k));
  }
}

function parse(r, file, text) {
  if (text == null) {
    r.error(file, '', 'ファイルがない');
    return undefined;
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    r.error(file, '', `JSON として読めない: ${err.message}`);
    return undefined;
  }
}

// ---- 分野マスタ ----

function validateFields(r, file, data) {
  const divisions = new Map();
  const fields = new Map();
  if (!object(r, file, '', data)) return { divisions, fields };
  field(r, file, '', data, 'schema_version', is.schema);
  if (field(r, file, '', data, 'divisions', is.array)) {
    data.divisions.forEach((d, i) => {
      const path = at('divisions', i);
      if (!object(r, file, path, d)) return;
      for (const key of ['id', 'label', 'name', 'short']) field(r, file, path, d, key, is.str);
      if (typeof d.id !== 'string') return;
      if (divisions.has(d.id)) r.error(file, at(path, 'id'), `区分 ID「${d.id}」が重複している`);
      divisions.set(d.id, d);
    });
  }
  if (field(r, file, '', data, 'fields', is.array)) {
    data.fields.forEach((f, i) => {
      const path = at('fields', i);
      if (!object(r, file, path, f)) return;
      for (const key of ['id', 'name', 'short']) field(r, file, path, f, key, is.str);
      field(r, file, path, f, 'order', is.int);
      if (field(r, file, path, f, 'division', is.str) && !divisions.has(f.division)) {
        r.error(file, at(path, 'division'), `区分「${f.division}」が divisions にない`);
      }
      if (typeof f.id !== 'string') return;
      if (fields.has(f.id)) r.error(file, at(path, 'id'), `分野 ID「${f.id}」が重複している`);
      fields.set(f.id, f);
    });
  }
  return { divisions, fields };
}

// ---- 日次ファイル ----

function validateSource(r, file, path, s) {
  if (!object(r, file, path, s)) return;
  field(r, file, path, s, 'title', is.str);
  field(r, file, path, s, 'publisher', is.str);
  field(r, file, path, s, 'url', is.https);
  field(r, file, path, s, 'kind', is.oneOf(SOURCE_KINDS));
  field(r, file, path, s, 'access', is.oneOf(SOURCE_ACCESS));
  field(r, file, path, s, 'published_at', is.nullable(is.date));
}

function validateMaterial(r, file, path, m) {
  if (!object(r, file, path, m)) return;
  field(r, file, path, m, 'title', is.str);
  field(r, file, path, m, 'publisher', is.str);
  field(r, file, path, m, 'url', is.https);
  field(r, file, path, m, 'why', is.str);
  field(r, file, path, m, 'focus', is.text, { optional: true });
  field(r, file, path, m, 'read_minutes', is.positive, { optional: true });
}

function validateExplainer(r, file, path, ex, division) {
  if (!object(r, file, path, ex)) return;
  for (const key of EXPLAINER_KEYS) {
    if (!Object.hasOwn(ex, key)) r.error(file, at(path, key), '項目がない。書かない項目もキーを省かず null にする');
  }
  for (const key of Object.keys(ex)) {
    if (!EXPLAINER_KEYS.includes(key)) r.error(file, at(path, key), `知らない項目である。使える項目: ${EXPLAINER_KEYS.join(', ')}`);
  }
  if (division === 'gov') {
    for (const key of GOV_REQUIRED) {
      if (Object.hasOwn(ex, key) && ex[key] === null) r.error(file, at(path, key), '区分②では null にしない');
    }
  }
  const opt = { optional: true };
  field(r, file, path, ex, 'background', is.nullable(is.str), opt);
  field(r, file, path, ex, 'points', is.nullable(is.strings), opt);
  field(r, file, path, ex, 'jurisdiction', is.nullable(is.str), opt);
  field(r, file, path, ex, 'tech_view', is.nullable(is.str), opt);
  field(r, file, path, ex, 'media_tone', is.nullable(is.str), opt);
  field(r, file, path, ex, 'next', is.nullable(is.str), opt);

  const stage = ex.policy_stage;
  if (stage != null && object(r, file, at(path, 'policy_stage'), stage)) {
    field(r, file, at(path, 'policy_stage'), stage, 'stage', is.oneOf(STAGE_VALUES));
    field(r, file, at(path, 'policy_stage'), stage, 'note', is.text);
  }

  const legal = ex.legal_basis;
  const legalPath = at(path, 'legal_basis');
  if (legal != null && object(r, file, legalPath, legal)) {
    if (field(r, file, legalPath, legal, 'levels', is.array)) {
      if (legal.levels.length === 0) r.error(file, at(legalPath, 'levels'), '1つ以上入れる。法令に直接関わらない場合は legal_basis を null にする');
      legal.levels.forEach((level, i) => {
        const result = is.oneOf(LEVEL_VALUES)(level);
        if (result !== true) r.error(file, at(at(legalPath, 'levels'), i), result);
      });
      const order = legal.levels.map((l) => LEVEL_VALUES.indexOf(l)).filter((n) => n >= 0);
      if (order.some((n, i) => i > 0 && n <= order[i - 1])) {
        r.error(file, at(legalPath, 'levels'), `重複させず、上位の階層から順に並べる (${LEVEL_VALUES.join(', ')} の順)`);
      }
    }
    field(r, file, legalPath, legal, 'laws', is.strings);
    field(r, file, legalPath, legal, 'note', is.text);
  }

  const holders = ex.stakeholders;
  if (holders != null && field(r, file, path, ex, 'stakeholders', is.array)) {
    holders.forEach((s, i) => {
      const p = at(at(path, 'stakeholders'), i);
      if (!object(r, file, p, s)) return;
      field(r, file, p, s, 'name', is.str);
      field(r, file, p, s, 'position', is.str);
    });
  }
}

function validateArticle(r, file, path, a, ctx) {
  if (!object(r, file, path, a)) return;
  field(r, file, path, a, 'id', is.articleId);
  for (const key of ['title', 'why_important', 'summary']) field(r, file, path, a, key, is.str);
  field(r, file, path, a, 'read_minutes', is.positive);

  checkDivisionField(r, file, path, a, ctx);

  if (Object.hasOwn(a, 'explainer')) validateExplainer(r, file, at(path, 'explainer'), a.explainer, a.division);
  else r.error(file, at(path, 'explainer'), '必須項目がない');

  if (field(r, file, path, a, 'sources', is.array)) {
    if (a.sources.length === 0) r.error(file, at(path, 'sources'), '出典を1件以上書く');
    a.sources.forEach((s, i) => validateSource(r, file, at(at(path, 'sources'), i), s));
  }

  if (field(r, file, path, a, 'terms', is.array, { optional: true })) {
    a.terms.forEach((t, i) => {
      const p = at(at(path, 'terms'), i);
      if (!object(r, file, p, t)) return;
      field(r, file, p, t, 'term', is.str);
      field(r, file, p, t, 'description', is.str);
    });
  }

  field(r, file, path, a, 'follow_up_of', is.nullable(is.articleId), { optional: true });

  validateCorrections(r, file, path, a);
}

/** 訂正の記録 (記事とクイズの問題で同じ形) */
function validateCorrections(r, file, path, obj) {
  if (!field(r, file, path, obj, 'corrections', is.array, { optional: true })) return;
  obj.corrections.forEach((c, i) => {
    const p = at(at(path, 'corrections'), i);
    if (!object(r, file, p, c)) return;
    field(r, file, p, c, 'at', is.datetime);
    field(r, file, p, c, 'note', is.str);
  });
}

/** division と field が fields.json にあり、分野がその区分に属しているか */
function checkDivisionField(r, file, path, obj, ctx) {
  if (field(r, file, path, obj, 'division', is.str) && ctx.fields.divisions.size > 0 && !ctx.fields.divisions.has(obj.division)) {
    r.error(file, at(path, 'division'), `区分「${obj.division}」が fields.json にない`);
  }
  if (field(r, file, path, obj, 'field', is.str) && ctx.fields.fields.size > 0) {
    const f = ctx.fields.fields.get(obj.field);
    if (!f) r.error(file, at(path, 'field'), `分野「${obj.field}」が fields.json にない`);
    else if (f.division !== obj.division) r.error(file, at(path, 'field'), `分野「${obj.field}」は fields.json で区分「${f.division}」に属している (division は「${obj.division}」)`);
  }
}

function validateDaily(r, file, name, data, ctx) {
  const nameDate = DAILY_NAME_RE.exec(name)?.[1] ?? null;
  if (!nameDate || !isDate(nameDate)) r.error(file, '', 'ファイル名を YYYY-MM-DD.json にする');
  if (!object(r, file, '', data)) return;

  field(r, file, '', data, 'schema_version', is.schema);
  if (field(r, file, '', data, 'date', is.date) && nameDate && data.date !== nameDate) {
    r.error(file, 'date', `ファイル名の日付 (${nameDate}) と一致させる`);
  }
  field(r, file, '', data, 'generated_at', is.datetime);
  field(r, file, '', data, 'updated_at', is.nullable(is.datetime));
  field(r, file, '', data, 'headline', is.str);
  field(r, file, '', data, 'notes', is.text);
  if (field(r, file, '', data, 'weekly_materials', is.array)) {
    data.weekly_materials.forEach((m, i) => validateMaterial(r, file, at('weekly_materials', i), m));
  }
  if (!field(r, file, '', data, 'articles', is.array)) return;
  if (data.articles.length === 0) r.error(file, 'articles', '記事を1件以上入れる。記事がない日は日次ファイルを作らない');

  const date = nameDate ?? data.date;
  data.articles.forEach((a, i) => {
    const path = at('articles', i);
    validateArticle(r, file, path, a, ctx);
    if (kindOf(a) !== 'object' || typeof a.id !== 'string') return;
    const m = ARTICLE_ID_RE.exec(a.id);
    if (m) {
      if (m[1] !== date) r.error(file, at(path, 'id'), `記事 ID の日付の部分をファイル名の日付 (${date}) にする`);
      const expected = String(i + 1).padStart(2, '0');
      if (m[2] !== expected) r.error(file, at(path, 'id'), `連番を 01 から順に付ける。${i + 1}件目なので ${date}-${expected} にする`);
    }
    const seen = ctx.articles.get(a.id);
    if (seen) r.error(file, at(path, 'id'), `記事 ID「${a.id}」が ${seen.file} の ${seen.path} と重複している`);
    else ctx.articles.set(a.id, { file, path, date, article: a });
  });

  const corrected = data.articles.some((a) => Array.isArray(a?.corrections) && a.corrections.length > 0);
  if (corrected && data.updated_at === null) r.error(file, 'updated_at', '訂正した記事があるので、直した日時にする');
}

/** 続報の参照先が、実在する過去の記事かを確かめる。日次ファイルをすべて読んでから行う */
function validateFollowUps(r, ctx) {
  for (const [id, { file, path, date, article }] of ctx.articles) {
    const ref = article.follow_up_of;
    if (typeof ref !== 'string' || !ARTICLE_ID_RE.test(ref)) continue;
    const target = ctx.articles.get(ref) ?? ctx.indexArticles.get(ref);
    if (!target) r.error(file, at(path, 'follow_up_of'), `記事「${ref}」が見つからない`);
    else if (ref.slice(0, 10) >= date || ref === id) r.error(file, at(path, 'follow_up_of'), `前の日の記事を指す (「${ref}」は ${date} より前の記事ではない)`);
  }
}

// ---- 索引 ----

function validateIndex(r, file, data, ctx) {
  if (!object(r, file, '', data)) return;
  field(r, file, '', data, 'schema_version', is.schema);
  field(r, file, '', data, 'latest', is.nullable(is.date));
  field(r, file, '', data, 'last_generated_at', is.nullable(is.datetime));
  if (!field(r, file, '', data, 'days', is.array)) return;

  const days = data.days;
  if (days.length === 0) {
    if (data.latest != null) r.error(file, 'latest', 'days が空なので null にする');
  } else if (data.latest !== days[0]?.date) {
    r.error(file, 'latest', `days の先頭の日付 (${days[0]?.date}) と一致させる`);
  }

  const seenDates = new Set();
  days.forEach((day, i) => {
    const path = at('days', i);
    if (!object(r, file, path, day)) return;
    field(r, file, path, day, 'date', is.date);
    field(r, file, path, day, 'generated_at', is.datetime);
    field(r, file, path, day, 'updated_at', is.nullable(is.datetime));
    field(r, file, path, day, 'headline', is.str);
    field(r, file, path, day, 'count', is.count);
    const hasMaterials = field(r, file, path, day, 'weekly_materials', is.array);
    const hasArticles = field(r, file, path, day, 'articles', is.array);

    if (typeof day.date === 'string') {
      if (seenDates.has(day.date)) r.error(file, at(path, 'date'), `日付「${day.date}」が重複している`);
      seenDates.add(day.date);
      const prev = days[i - 1]?.date;
      if (i > 0 && typeof prev === 'string' && prev <= day.date) {
        r.error(file, at(path, 'date'), `新しい日付の順に並べる (前の項目は ${prev})`);
      }
    }

    if (hasArticles) {
      if (Number.isInteger(day.count) && day.count !== day.articles.length) {
        r.error(file, at(path, 'count'), `articles の件数 (${day.articles.length}) と一致させる`);
      }
      day.articles.forEach((a, j) => {
        const p = at(at(path, 'articles'), j);
        if (!object(r, file, p, a)) return;
        field(r, file, p, a, 'id', is.articleId);
        field(r, file, p, a, 'title', is.str);
        field(r, file, p, a, 'why_important', is.str);
        field(r, file, p, a, 'publisher', is.str);
        field(r, file, p, a, 'read_minutes', is.positive);
        checkDivisionField(r, file, p, a, ctx);
        if (typeof a.id !== 'string') return;
        if (ctx.indexArticles.has(a.id)) r.error(file, at(p, 'id'), `記事 ID「${a.id}」が索引の中で重複している`);
        else ctx.indexArticles.set(a.id, a);
      });
    }

    // 日次ファイルとの突き合わせ
    if (typeof day.date !== 'string') return;
    const daily = ctx.dailyByDate.get(day.date);
    if (!daily) {
      if (ctx.dailyNames.has(day.date)) return; // 日次ファイルは読めなかった。問題はそちらで報告している
      r.error(file, at(path, 'date'), `日次ファイル daily/${day.date}.json がない`);
      return;
    }
    for (const key of ['generated_at', 'updated_at', 'headline']) {
      if (Object.hasOwn(day, key) && day[key] !== daily[key]) {
        r.error(file, at(path, key), `日次ファイルと一致させる (索引: ${JSON.stringify(day[key])}、日次ファイル: ${JSON.stringify(daily[key])})`);
      }
    }
    if (hasMaterials && Array.isArray(daily.weekly_materials) && !isDeepStrictEqual(day.weekly_materials, daily.weekly_materials)) {
      r.error(file, at(path, 'weekly_materials'), '日次ファイルの weekly_materials と同じ内容にする');
    }
    if (hasArticles && Array.isArray(daily.articles)) {
      if (day.articles.length !== daily.articles.length) {
        r.error(file, at(path, 'articles'), `記事数を日次ファイル (${daily.articles.length}件) と一致させる (今は ${day.articles.length}件)`);
      }
      const n = Math.min(day.articles.length, daily.articles.length);
      for (let j = 0; j < n; j += 1) {
        const a = day.articles[j];
        const d = daily.articles[j];
        if (kindOf(a) !== 'object' || kindOf(d) !== 'object') continue;
        if (a.id !== d.id) {
          r.error(file, at(at(at(path, 'articles'), j), 'id'), `日次ファイルの ${j + 1}件目の ID (${d.id}) と一致させる`);
          continue;
        }
        for (const key of ['division', 'field', 'title', 'why_important', 'read_minutes']) {
          if (a[key] !== d[key]) r.error(file, at(at(at(path, 'articles'), j), key), `日次ファイルの記事と一致させる (日次ファイル: ${JSON.stringify(d[key])})`);
        }
        // 一覧に発信元を出すため、出典の1件目の発信元を索引に写す
        const publisher = Array.isArray(d.sources) ? d.sources[0]?.publisher : undefined;
        if (a.publisher !== publisher) r.error(file, at(at(at(path, 'articles'), j), 'publisher'), `日次ファイルの記事の sources[0].publisher と一致させる (日次ファイル: ${JSON.stringify(publisher)})`);
      }
    }
  });

  for (const date of ctx.dailyNames) {
    if (!seenDates.has(date)) r.error(file, 'days', `日次ファイル daily/${date}.json の日付が索引にない`);
  }
}

// ---- 履歴 ----

function validateHistory(r, file, data, ctx) {
  if (!object(r, file, '', data)) return;
  field(r, file, '', data, 'schema_version', is.schema);
  if (field(r, file, '', data, 'items', is.array)) {
    data.items.forEach((item, i) => {
      const path = at('items', i);
      if (!object(r, file, path, item)) return;
      field(r, file, path, item, 'date', is.date);
      field(r, file, path, item, 'title', is.str);
      field(r, file, path, item, 'topic_key', is.str);
      if (field(r, file, path, item, 'urls', is.array)) {
        item.urls.forEach((u, j) => {
          const result = is.https(u);
          if (result !== true) r.error(file, at(at(path, 'urls'), j), result);
        });
      }
      if (!field(r, file, path, item, 'id', is.articleId)) return;
      const indexed = ctx.indexArticles.get(item.id);
      if (!indexed) r.error(file, at(path, 'id'), `記事「${item.id}」が索引にない`);
      else if (typeof item.title === 'string' && indexed.title !== item.title) r.error(file, at(path, 'title'), `索引のタイトルと一致させる (索引: ${indexed.title})`);
      if (typeof item.date === 'string' && item.id.slice(0, 10) !== item.date) r.error(file, at(path, 'date'), `記事 ID の日付 (${item.id.slice(0, 10)}) と一致させる`);
    });
  }
  if (field(r, file, '', data, 'materials', is.array)) {
    data.materials.forEach((m, i) => {
      const path = at('materials', i);
      if (!object(r, file, path, m)) return;
      field(r, file, path, m, 'date', is.date);
      field(r, file, path, m, 'title', is.str);
      field(r, file, path, m, 'url', is.https);
    });
  }
}

// ---- クイズ ----

function validateQuizQuestion(r, file, path, q, i, set, ctx) {
  if (!object(r, file, path, q)) return;
  if (field(r, file, path, q, 'id', is.quizQuestionId)) {
    const [, setId, nn] = QUIZ_QUESTION_ID_RE.exec(q.id);
    const expected = String(i + 1).padStart(2, '0');
    if (typeof set.id === 'string' && setId !== set.id) r.error(file, at(path, 'id'), `セット ID (${set.id}) で始める`);
    else if (nn !== expected) r.error(file, at(path, 'id'), `連番を 01 から順に付ける。${i + 1}問目なので ${set.id}-${expected} にする`);
  }
  checkDivisionField(r, file, path, q, ctx);
  field(r, file, path, q, 'question', is.str);
  field(r, file, path, q, 'explanation', is.str);
  if (field(r, file, path, q, 'answer', is.int) && (q.answer < 0 || q.answer >= QUIZ_CHOICES)) {
    r.error(file, at(path, 'answer'), `0 から ${QUIZ_CHOICES - 1} の整数にする`);
  }
  if (field(r, file, path, q, 'choices', is.strings)) {
    if (q.choices.length !== QUIZ_CHOICES) r.error(file, at(path, 'choices'), `ちょうど${QUIZ_CHOICES}つにする (今は ${q.choices.length}つ)`);
    if (new Set(q.choices.map((c) => c.trim())).size !== q.choices.length) r.error(file, at(path, 'choices'), '同じ文の選択肢を重ねない');
  }
  validateCorrections(r, file, path, q);

  if (!field(r, file, path, q, 'article_ids', is.array)) return;
  if (q.article_ids.length === 0) r.error(file, at(path, 'article_ids'), '出題のもとにした記事の ID を1件以上入れる');
  q.article_ids.forEach((id, j) => {
    const p = at(at(path, 'article_ids'), j);
    const result = is.articleId(id);
    if (result !== true) {
      r.error(file, p, result);
      return;
    }
    if (!ctx.indexArticles.has(id)) {
      r.error(file, p, `記事「${id}」が index.json にない`);
      return;
    }
    const date = id.slice(0, 10);
    if (isDate(set.from) && isDate(set.to) && (date < set.from || date > set.to)) {
      r.error(file, p, `対象の週 (${set.from}〜${set.to}) の号の記事にする (「${id}」は ${date} の号)`);
    }
  });
  // 分野別の正答率を数えるため、division と field は1件目の記事にそろえる
  const first = ctx.indexArticles.get(q.article_ids[0]);
  if (!first) return;
  for (const key of ['division', 'field']) {
    if (typeof q[key] === 'string' && q[key] !== first[key]) {
      r.error(file, at(path, key), `article_ids の1件目の記事 (${q.article_ids[0]}) と同じ「${first[key]}」にする`);
    }
  }
}

function validateQuizSet(r, file, name, data, ctx) {
  const nameId = QUIZ_NAME_RE.exec(name)?.[1] ?? null;
  if (!nameId) r.error(file, '', 'ファイル名を YYYY-Www.json (例: 2026-W49.json) にする');
  if (!object(r, file, '', data)) return;

  field(r, file, '', data, 'schema_version', is.quizSchema);
  if (field(r, file, '', data, 'id', is.quizSetId) && nameId && data.id !== nameId) {
    r.error(file, 'id', `ファイル名のセット ID (${nameId}) と一致させる`);
  }
  if (field(r, file, '', data, 'from', is.date)) {
    if (weekdayFromMonday(data.from) !== 0) r.error(file, 'from', '対象の週の月曜の日付にする');
    else if (typeof data.id === 'string' && isoWeekId(data.from) !== data.id) {
      r.error(file, 'id', `from (${data.from}) の週番号 ${isoWeekId(data.from)} にする`);
    }
  }
  if (field(r, file, '', data, 'to', is.date) && isDate(data.from) && data.to !== addDays(data.from, 6)) {
    r.error(file, 'to', `from の6日後 (${addDays(data.from, 6)}) にする`);
  }
  field(r, file, '', data, 'generated_at', is.datetime);
  field(r, file, '', data, 'updated_at', is.nullable(is.datetime));
  field(r, file, '', data, 'notes', is.text);
  if (!field(r, file, '', data, 'questions', is.array)) return;
  if (data.questions.length === 0) r.error(file, 'questions', '問題を1問以上入れる。問題がない週はセットのファイルを作らない');

  const divisionOrder = [...ctx.fields.divisions.keys()];
  let prevRank = -1;
  data.questions.forEach((q, i) => {
    const path = at('questions', i);
    validateQuizQuestion(r, file, path, q, i, data, ctx);
    const rank = divisionOrder.indexOf(q?.division);
    if (rank < 0) return;
    if (rank < prevRank) r.error(file, at(path, 'division'), `区分の順 (${divisionOrder.join(' → ')}) に並べる`);
    prevRank = Math.max(prevRank, rank);
  });

  const corrected = data.questions.some((q) => Array.isArray(q?.corrections) && q.corrections.length > 0);
  if (corrected && data.updated_at === null) r.error(file, 'updated_at', '訂正した問題があるので、直した日時にする');
}

function validateQuizIndex(r, file, data, setsById, setNames) {
  if (!object(r, file, '', data)) return;
  field(r, file, '', data, 'schema_version', is.quizSchema);
  field(r, file, '', data, 'latest', is.nullable(is.quizSetId));
  if (!field(r, file, '', data, 'sets', is.array)) return;

  const sets = data.sets;
  if (sets.length === 0) {
    if (data.latest != null) r.error(file, 'latest', 'sets が空なので null にする');
  } else if (data.latest !== sets[0]?.id) {
    r.error(file, 'latest', `sets の先頭のセット ID (${sets[0]?.id}) と一致させる`);
  }

  const seen = new Set();
  sets.forEach((entry, i) => {
    const path = at('sets', i);
    if (!object(r, file, path, entry)) return;
    field(r, file, path, entry, 'id', is.quizSetId);
    field(r, file, path, entry, 'from', is.date);
    field(r, file, path, entry, 'to', is.date);
    field(r, file, path, entry, 'generated_at', is.datetime);
    field(r, file, path, entry, 'updated_at', is.nullable(is.datetime));
    field(r, file, path, entry, 'count', is.count);
    const hasQuestions = field(r, file, path, entry, 'questions', is.array);
    if (hasQuestions) {
      if (Number.isInteger(entry.count) && entry.count !== entry.questions.length) {
        r.error(file, at(path, 'count'), `questions の数 (${entry.questions.length}) と一致させる`);
      }
      entry.questions.forEach((q, j) => {
        const p = at(at(path, 'questions'), j);
        if (!object(r, file, p, q)) return;
        field(r, file, p, q, 'id', is.quizQuestionId);
        field(r, file, p, q, 'division', is.str);
        field(r, file, p, q, 'field', is.str);
        field(r, file, p, q, 'answer', is.int);
      });
    }

    if (typeof entry.id !== 'string') return;
    if (seen.has(entry.id)) r.error(file, at(path, 'id'), `セット ID「${entry.id}」が重複している`);
    seen.add(entry.id);
    const prev = sets[i - 1]?.id;
    if (i > 0 && typeof prev === 'string' && prev <= entry.id) r.error(file, at(path, 'id'), `新しいセットの順に並べる (前の項目は ${prev})`);

    // セットのファイルとの突き合わせ
    const set = setsById.get(entry.id);
    if (!set) {
      if (!setNames.has(entry.id)) r.error(file, at(path, 'id'), `セットのファイル quiz/${entry.id}.json がない`);
      return;
    }
    for (const key of ['from', 'to', 'generated_at', 'updated_at']) {
      if (Object.hasOwn(entry, key) && entry[key] !== set[key]) {
        r.error(file, at(path, key), `セットのファイルと一致させる (索引: ${JSON.stringify(entry[key])}、セットのファイル: ${JSON.stringify(set[key])})`);
      }
    }
    if (!hasQuestions || !Array.isArray(set.questions)) return;
    if (entry.questions.length !== set.questions.length) {
      r.error(file, at(path, 'questions'), `問題の数をセットのファイル (${set.questions.length}問) と一致させる (今は ${entry.questions.length}問)`);
    }
    const n = Math.min(entry.questions.length, set.questions.length);
    for (let j = 0; j < n; j += 1) {
      const a = entry.questions[j];
      const b = set.questions[j];
      if (kindOf(a) !== 'object' || kindOf(b) !== 'object') continue;
      for (const key of ['id', 'division', 'field', 'answer']) {
        if (a[key] !== b[key]) r.error(file, at(at(at(path, 'questions'), j), key), `セットのファイルの問題と一致させる (セットのファイル: ${JSON.stringify(b[key])})`);
      }
    }
  });

  for (const id of setNames) {
    if (!seen.has(id)) r.error(file, 'sets', `セットのファイル quiz/${id}.json が索引にない`);
  }
}

/** クイズを確かめる。index.json を読んだあとに行う (出題のもとにした記事を索引で探すため) */
function validateQuiz(r, quiz, ctx) {
  const setsById = new Map();
  const setNames = new Set();
  const sorted = [...(quiz.sets ?? [])].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const { name, text } of sorted) {
    const file = `quiz/${name}`;
    const id = QUIZ_NAME_RE.exec(name)?.[1];
    if (id) setNames.add(id);
    const data = parse(r, file, text);
    if (data === undefined) continue;
    validateQuizSet(r, file, name, data, ctx);
    checkParens(r, file, data);
    if (id && kindOf(data) === 'object') {
      setsById.set(id, data);
      ctx.quizQuestions += Array.isArray(data.questions) ? data.questions.length : 0;
    }
  }
  const indexData = parse(r, 'quiz/index.json', quiz.index);
  if (indexData !== undefined) {
    validateQuizIndex(r, 'quiz/index.json', indexData, setsById, setNames);
    checkParens(r, 'quiz/index.json', indexData);
  }
  return setsById.size;
}

// ---- 全体 ----

/**
 * データ一式を確かめる。ファイルの読み込みはしない (テストから中身を渡せるように) 。
 * dataset: { fields, index, history, daily: [{ name, text }], quiz }。fields、index、history はファイルの中身 (なければ null)
 * quiz: { index, sets: [{ name, text }] }。index はクイズの索引の中身 (なければ null) 。quiz/ がなければ quiz を null にし、クイズの検証を飛ばす
 * 戻り値: { errors: [{ file, path, message }], stats: { days, articles, quizSets, quizQuestions } }
 */
export function validateDataset({ fields, index, history, daily = [], quiz = null }) {
  const r = new Report();
  const ctx = {
    fields: { divisions: new Map(), fields: new Map() },
    articles: new Map(),
    indexArticles: new Map(),
    dailyByDate: new Map(),
    dailyNames: new Set(),
    quizQuestions: 0,
  };

  const fieldsData = parse(r, 'fields.json', fields);
  if (fieldsData !== undefined) {
    ctx.fields = validateFields(r, 'fields.json', fieldsData);
    checkParens(r, 'fields.json', fieldsData);
  }

  const sorted = [...daily].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const { name, text } of sorted) {
    const file = `daily/${name}`;
    const date = DAILY_NAME_RE.exec(name)?.[1];
    if (date) ctx.dailyNames.add(date);
    const data = parse(r, file, text);
    if (data === undefined) continue;
    validateDaily(r, file, name, data, ctx);
    checkParens(r, file, data);
    if (date && kindOf(data) === 'object') ctx.dailyByDate.set(date, data);
  }

  const indexData = parse(r, 'index.json', index);
  if (indexData !== undefined) {
    validateIndex(r, 'index.json', indexData, ctx);
    checkParens(r, 'index.json', indexData);
  }
  validateFollowUps(r, ctx);

  const historyData = parse(r, 'history.json', history);
  if (historyData !== undefined) {
    validateHistory(r, 'history.json', historyData, ctx);
    checkParens(r, 'history.json', historyData);
  }

  const quizSets = quiz ? validateQuiz(r, quiz, ctx) : 0;

  return { errors: r.errors, stats: { days: ctx.dailyByDate.size, articles: ctx.articles.size, quizSets, quizQuestions: ctx.quizQuestions } };
}

/** フォルダからデータ一式を読む。daily/ がなければ日次ファイルは0件、quiz/ がなければ quiz を null とする */
export function readDataset(dir) {
  const read = (name) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), 'utf8') : null);
  const readJsonFiles = (sub) => readdirSync(join(dir, sub))
    .filter((name) => name.endsWith('.json') && name !== 'index.json')
    .map((name) => ({ name, text: readFileSync(join(dir, sub, name), 'utf8') }));
  const daily = existsSync(join(dir, 'daily')) ? readJsonFiles('daily') : [];
  const quiz = existsSync(join(dir, 'quiz')) ? { index: read(join('quiz', 'index.json')), sets: readJsonFiles('quiz') } : null;
  return { fields: read('fields.json'), index: read('index.json'), history: read('history.json'), daily, quiz };
}

function parseArgs(argv) {
  let dir = DEFAULT_DIR;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dir' && argv[i + 1]) dir = resolve(argv[(i += 1)]);
    else if (arg.startsWith('--dir=')) dir = resolve(arg.slice('--dir='.length));
    else if (arg === '--help' || arg === '-h') return { help: true };
    else return { error: `知らない引数: ${arg}` };
  }
  return { dir };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const usage = '使い方: node scripts/validate-data.mjs [--dir <データのフォルダ>] (省略すると docs/data)';
  if (args.help) {
    console.log(usage);
    return;
  }
  if (args.error) {
    console.error(`${args.error}\n${usage}`);
    process.exit(2);
  }
  const label = relative(process.cwd(), args.dir) || '.';
  if (!existsSync(args.dir) || !statSync(args.dir).isDirectory()) {
    console.error(`フォルダ ${label} がない。`);
    process.exit(2);
  }

  const { errors, stats } = validateDataset(readDataset(args.dir));
  if (errors.length === 0) {
    const quiz = stats.quizSets > 0 ? `、クイズ ${stats.quizSets}セット ${stats.quizQuestions}問` : '';
    console.log(`${label}: 問題は見つからなかった (日次ファイル ${stats.days}件、記事 ${stats.articles}件${quiz}) 。`);
    return;
  }
  const byFile = new Map();
  for (const e of errors) byFile.set(e.file, [...(byFile.get(e.file) ?? []), e]);
  for (const [file, list] of byFile) {
    console.error(join(label, file));
    for (const e of list) console.error(`  ${e.path || '(ファイル全体)'}: ${e.message}`);
  }
  console.error(`\n${label}: 問題が ${errors.length}件 見つかった。`);
  process.exit(1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
