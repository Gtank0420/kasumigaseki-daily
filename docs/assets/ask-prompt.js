// 記事を Claude に質問するときに渡すテキストを組み立てる。DOM に触れないので Node.js のテストからも読み込める。
import { EXPLAINER_SECTIONS, POLICY_STAGES, LEGAL_LEVELS } from './labels.js';
import { formatFullDate, formatDateTime } from './dates.js';

/** Claude を開く URL */
export const CLAUDE_URL = 'https://claude.ai/new';

export const PREFACE = [
  '以下は、総務省 総合職技術系 (情報通信行政) に入省予定の私が、個人用のニュースアプリで読んでいる記事の要約と解説である。',
  '元記事の本文ではない。事実関係で不確かな点は、出典の URL で確かめてから答えてほしい。',
].join('\n');

const SOURCE_KINDS = {
  primary: '一次情報',
  overseas: '海外当局・国際機関',
  news: '報道',
  industry: '業界・事業者',
};

const ACCESS = {
  full: '本文まで確認',
  partial: '一部のみ確認',
  unavailable: '本文を確認できず',
};

/**
 * 記事を Claude に質問するためのテキスト (Markdown) を返す。
 * article: 日次ファイルの記事。date: 号の日付 (YYYY-MM-DD) 。
 * divisionName、fieldName: 区分と分野の名前。previousTitle: 続報なら前回の記事の見出し。
 */
export function buildAskPrompt({ article, date, divisionName, fieldName, previousTitle = null }) {
  const blocks = [PREFACE];

  const meta = [`${formatFullDate(date)}の号`, divisionName, fieldName].filter(filled).join('、');
  const head = [`# ${article.title}`, '', meta];
  if (filled(previousTitle)) head.push(`続報。前回の記事: ${previousTitle}`);
  if (filled(article.why_important)) head.push(`なぜ重要か: ${article.why_important}`);
  blocks.push(head.join('\n'));

  if (filled(article.summary)) blocks.push(`## 要約\n\n${article.summary}`);

  const explainer = explainerText(article.explainer);
  if (explainer) blocks.push(`## 解説\n\n${explainer}`);

  if (filled(article.terms)) {
    blocks.push(`## 用語解説\n\n${article.terms.map((t) => `- ${t.term}: ${t.description}`).join('\n')}`);
  }

  if (filled(article.sources)) {
    blocks.push(`## 出典\n\n${article.sources.map(sourceLine).join('\n')}`);
  }

  if (filled(article.corrections)) {
    blocks.push(`## 訂正\n\n${article.corrections.map((c) => `- ${formatDateTime(c.at)}: ${c.note}`).join('\n')}`);
  }

  blocks.push('---\n\n質問:\n');
  return blocks.join('\n\n');
}

function explainerText(ex) {
  if (!ex) return '';
  return EXPLAINER_SECTIONS.map(({ key, label }) => {
    const value = ex[key];
    if (!filled(value)) return null;
    const body = explainerBody(key, value);
    return body ? `### ${label}\n\n${body}` : null;
  }).filter(Boolean).join('\n\n');
}

function explainerBody(key, value) {
  switch (key) {
    case 'points':
      return value.filter(filled).map((p) => `- ${p}`).join('\n');
    case 'policy_stage': {
      const stage = POLICY_STAGES.find((s) => s.id === value.stage)?.label ?? 'その他';
      return [`段階: ${stage}`, value.note].filter(filled).join('\n');
    }
    case 'legal_basis': {
      const levels = (value.levels ?? []).map((id) => LEGAL_LEVELS.find((l) => l.id === id)?.label ?? id);
      const lines = [];
      if (levels.length > 0) lines.push(`階層: ${levels.join('、')}`);
      if (filled(value.laws)) lines.push(...value.laws.map((law) => `- ${law}`));
      if (filled(value.note)) lines.push(value.note);
      return lines.join('\n');
    }
    case 'stakeholders':
      return value.map((s) => `- ${s.name}: ${s.position}`).join('\n');
    default:
      return typeof value === 'string' ? value : '';
  }
}

function sourceLine(s) {
  const notes = [SOURCE_KINDS[s.kind], s.published_at ? formatFullDate(s.published_at) : null, ACCESS[s.access]].filter(filled);
  const line = `- ${s.publisher}「${s.title}」${s.url}`;
  return notes.length > 0 ? `${line} (${notes.join('、')})` : line;
}

/** 値が空 (null、undefined、空文字、空配列) でないかどうか */
function filled(value) {
  if (value == null) return false;
  if (typeof value === 'string') return value.trim() !== '';
  if (Array.isArray(value)) return value.length > 0;
  return true;
}
