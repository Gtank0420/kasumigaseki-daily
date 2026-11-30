// 記事を Claude に質問するときのテキスト (docs/assets/ask-prompt.js) のテスト。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { buildAskPrompt, PREFACE } from '../docs/assets/ask-prompt.js';

const base = {
  id: '2026-11-30-01',
  division: 'ict',
  field: 'ict-spectrum',
  title: '周波数の再割当てに関する省令改正案',
  why_important: '再割当ての手続きが具体化する',
  summary: '総務省が省令の改正案を公表した。',
  explainer: {
    background: '背景の文。',
    points: ['論点1', '論点2'],
    policy_stage: { stage: 'public_comment', note: '12月25日まで意見を募る。' },
    legal_basis: { levels: ['law', 'ministerial_ordinance'], laws: ['電波法 第26条'], note: '' },
    jurisdiction: null,
    stakeholders: [{ name: '携帯電話事業者', position: '移行の費用を懸念する' }],
    tech_view: '',
    media_tone: null,
    next: '答申の時期が注目点である。',
  },
  terms: [{ term: '再割当て', description: '周波数を別の事業者に割り当て直すこと' }],
  sources: [
    { title: '省令改正案の公表', publisher: '総務省', url: 'https://www.soumu.go.jp/a', kind: 'primary', access: 'full', published_at: '2026-11-29' },
    { title: '報道記事', publisher: '日本経済新聞', url: 'https://www.nikkei.com/b', kind: 'news', access: 'unavailable', published_at: null },
  ],
  read_minutes: 5,
};

const args = { article: base, date: '2026-11-30', divisionName: '区分① 情報通信行政', fieldName: '電波・周波数' };

test('前置き、見出し、号の情報、要約の順に並び、「質問:」で終わる', () => {
  const text = buildAskPrompt(args);
  assert.ok(text.startsWith(PREFACE));
  assert.ok(text.endsWith('質問:\n'));
  const order = ['# 周波数の再割当てに関する省令改正案', '2026年11月30日の号、区分① 情報通信行政、電波・周波数', 'なぜ重要か: 再割当ての手続きが具体化する', '## 要約', '## 解説', '## 用語解説', '## 出典', '質問:'];
  const positions = order.map((s) => text.indexOf(s));
  assert.ok(positions.every((p) => p >= 0), `見つからない: ${order[positions.indexOf(-1)]}`);
  assert.deepEqual([...positions].sort((a, b) => a - b), positions);
});

test('解説は空の項目を省き、段階と法令の階層を名前で書く', () => {
  const text = buildAskPrompt(args);
  assert.match(text, /### 背景・経緯\n\n背景の文。/);
  assert.match(text, /### 論点\n\n- 論点1\n- 論点2/);
  assert.match(text, /### 政策の段階\n\n段階: パブリックコメント\n12月25日まで意見を募る。/);
  assert.match(text, /### 法令の階層\n\n階層: 法律、省令\n- 電波法 第26条\n\n/);
  assert.match(text, /- 携帯電話事業者: 移行の費用を懸念する/);
  for (const label of ['所管と役割分担', '技術系職員の視点', '論調の違い']) {
    assert.ok(!text.includes(`### ${label}`), `${label} は空なので省く`);
  }
});

test('政策の段階が other のときは「その他」と書く', () => {
  const article = { ...base, explainer: { ...base.explainer, policy_stage: { stage: 'other', note: '' } } };
  assert.match(buildAskPrompt({ ...args, article }), /### 政策の段階\n\n段階: その他\n\n/);
});

test('出典に URL と、本文まで読めたかどうかを書く', () => {
  const text = buildAskPrompt(args);
  assert.ok(text.includes('- 総務省「省令改正案の公表」https://www.soumu.go.jp/a (一次情報、2026年11月29日、本文まで確認)'));
  assert.ok(text.includes('- 日本経済新聞「報道記事」https://www.nikkei.com/b (報道、本文を確認できず)'));
});

test('続報と訂正があれば書き、なければ書かない', () => {
  const plain = buildAskPrompt(args);
  assert.ok(!plain.includes('続報'));
  assert.ok(!plain.includes('## 訂正'));

  const article = { ...base, corrections: [{ at: '2026-11-30T12:10:00+09:00', note: '条番号を直した' }] };
  const text = buildAskPrompt({ ...args, article, previousTitle: '前回の見出し' });
  assert.ok(text.includes('続報。前回の記事: 前回の見出し'));
  assert.ok(text.includes('## 訂正\n\n- 11月30日 12:10: 条番号を直した'));
});

test('用語解説がなく、解説が空でも組み立てられる', () => {
  const article = { ...base, terms: [], explainer: null };
  const text = buildAskPrompt({ ...args, article });
  assert.ok(!text.includes('## 解説'));
  assert.ok(!text.includes('## 用語解説'));
});

test('本番とサンプルのすべての記事で、null や undefined を書き出さない', () => {
  for (const dir of ['docs/data/daily', 'docs/data-sample/daily']) {
    for (const name of readdirSync(dir)) {
      const daily = JSON.parse(readFileSync(`${dir}/${name}`, 'utf8'));
      for (const article of daily.articles) {
        const text = buildAskPrompt({ article, date: daily.date, divisionName: 'd', fieldName: 'f' });
        assert.doesNotMatch(text, /\bnull\b|\bundefined\b|\[object Object\]/, article.id);
      }
    }
  }
});
