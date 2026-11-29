// 画面に出す名前。値は design/data-schema.md に合わせる。

/** 政策の段階 (other を除く6段階。この順に進む) */
export const POLICY_STAGES = [
  { id: 'study', label: '研究会・審議会' },
  { id: 'report', label: '報告書・答申' },
  { id: 'public_comment', label: 'パブリックコメント' },
  { id: 'cabinet', label: '法案提出・閣議決定' },
  { id: 'diet', label: '国会審議' },
  { id: 'enforced', label: '施行・運用' },
];

/** 法令の階層 (上位から) */
export const LEGAL_LEVELS = [
  { id: 'law', label: '法律' },
  { id: 'cabinet_order', label: '政令' },
  { id: 'ministerial_ordinance', label: '省令' },
  { id: 'notice', label: '告示' },
  { id: 'guideline', label: 'ガイドライン' },
];

/** 解説の項目 (表示する順) */
export const EXPLAINER_SECTIONS = [
  { key: 'background', label: '背景・経緯' },
  { key: 'points', label: '論点' },
  { key: 'policy_stage', label: '政策の段階' },
  { key: 'legal_basis', label: '法令の階層' },
  { key: 'jurisdiction', label: '所管と役割分担' },
  { key: 'stakeholders', label: '利害関係者' },
  { key: 'tech_view', label: '技術系職員の視点' },
  { key: 'media_tone', label: '論調の違い' },
  { key: 'next', label: '今後の注目点' },
];

/** 出典の分け方 */
export const SOURCE_GROUPS = [
  { label: '一次情報', kinds: ['primary', 'overseas'] },
  { label: '報道・業界', kinds: ['news', 'industry'] },
];

export const SOURCE_KIND_LABELS = {
  primary: null,
  overseas: '海外・国際機関',
  news: null,
  industry: '業界・事業者',
};

/** 読めなかった情報源の印 */
export const ACCESS_LABELS = {
  full: null,
  partial: '一部のみ確認',
  unavailable: '本文を確認できず',
};

/**
 * 法律を通らない話で、通らない段階 (灰色にする段階) を返す。
 * legal_basis が null なら何も灰色にしない。
 */
export function skippedStages(legalBasis) {
  if (!legalBasis || !Array.isArray(legalBasis.levels)) return new Set();
  const levels = legalBasis.levels;
  if (levels.includes('law')) return new Set();
  if (levels.includes('cabinet_order')) return new Set(['diet']);
  return new Set(['cabinet', 'diet']);
}
