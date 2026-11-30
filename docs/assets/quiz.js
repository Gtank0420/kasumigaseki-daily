// クイズの回答の記録と成績の計算。規則は design/gamification.md の「クイズの成績」に従う。
// DOM と localStorage に触れない。回答の記録とクイズの索引は引数で受け取るので、Node.js のテストから読み込める。
import { jstIsoString } from './dates.js';

/** 1問あたりの選択肢の数 */
export const QUIZ_CHOICES = 4;

/** 分野別の正答率を出すのに要る、答えた問題の数の下限 */
export const MIN_FIELD_ANSWERS = 3;

/** 記録の画面の、セットごとの得点の棒グラフに出すセットの数 */
export const SCORE_CHART_SETS = 8;

/** セットの状態 */
export const SET_STATES = { new: 'new', progress: 'progress', done: 'done' };

function toTime(iso) {
  const t = typeof iso === 'string' ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? null : t;
}

/** 回答の記録 ({ choice, answeredAt }) として使える値か */
export function isValidAnswer(entry) {
  return Number.isInteger(entry?.choice) && entry.choice >= 0 && entry.choice < QUIZ_CHOICES && toTime(entry.answeredAt) != null;
}

/**
 * 問題に初めて答えたときの回答を記録する。answers は変えずに、新しいオブジェクトを返す。
 * すでに回答がある問題には書き足さない (成績に数えるのは初回の回答だけのため) 。
 * 戻り値: { answers, recorded }。recorded は今回記録したかどうか
 */
export function recordAnswer(answers, questionId, choice, now = new Date()) {
  const current = answers ?? {};
  if (isValidAnswer(current[questionId])) return { answers: current, recorded: false };
  const entry = { choice, answeredAt: jstIsoString(now) };
  if (!isValidAnswer(entry)) throw new RangeError(`選択肢の位置は 0 から ${QUIZ_CHOICES - 1} の整数にする: ${choice}`);
  return { answers: { ...current, [questionId]: entry }, recorded: true };
}

/**
 * セット1つの成績。set はクイズの索引の sets の要素、answers は回答の記録 ({ 問題ID: { choice, answeredAt } }) 。
 * 戻り値:
 *   questions: [{ id, division, field, answer, choice, correct }]。答えていない問題は choice と correct が null
 *   count: 問題の数、answered: 答えた問題の数、correct: 正解した問題の数
 *   state: 'new' (未着手) 、'progress' (途中) 、'done' (完了)
 *   nextIndex: 答えていない最初の問題の位置。すべて答えていれば null
 */
export function setResult(set, answers) {
  const questions = (set?.questions ?? []).map((q) => {
    const entry = answers?.[q.id];
    if (!isValidAnswer(entry)) return { ...q, choice: null, correct: null };
    return { ...q, choice: entry.choice, correct: entry.choice === q.answer };
  });
  const answered = questions.filter((q) => q.choice != null).length;
  const correct = questions.filter((q) => q.correct).length;
  const count = questions.length;
  const state = answered === 0 ? SET_STATES.new : answered < count ? SET_STATES.progress : SET_STATES.done;
  const next = questions.findIndex((q) => q.choice == null);
  return {
    id: set?.id ?? null,
    from: set?.from ?? null,
    to: set?.to ?? null,
    questions,
    count,
    answered,
    correct,
    state,
    nextIndex: next >= 0 ? next : null,
  };
}

/** 正答率 (0〜1) 。答えた問題がなければ null */
export function rate(correct, answered) {
  return answered > 0 ? correct / answered : null;
}

/**
 * 解き直しで出す問題。初回の回答で間違えた問題を順に出し、間違えた問題がなければ全問を出す。
 * まだ答えていない問題が残るセットでは null を返す (解き直しは完了したセットだけで開く)
 */
export function practiceQuestions(result) {
  if (!result || result.state !== SET_STATES.done) return null;
  const wrong = result.questions.filter((q) => q.correct === false);
  return wrong.length > 0 ? wrong : result.questions;
}

/**
 * 選択肢を表示する順番。0 から n−1 を並べ替えた配列を返す (Fisher–Yates) 。
 * order[i] は、画面の i 番目に出す選択肢の、ファイルに書いた順番での位置。random はテストで差し替える
 */
export function shuffledOrder(n = QUIZ_CHOICES, random = Math.random) {
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/**
 * 回答の記録とクイズの索引から、画面に出す成績をまとめて求める。
 * answers: 回答の記録、quizIndex: quiz/index.json (なければ null) 、fields: fields.json ({ divisions, fields })
 * 戻り値:
 *   sets: セットごとの成績 (setResult) 。索引と同じく新しい順
 *   latest: 最新のセットの成績。セットがなければ null
 *   hasNew: 最新のセットが未着手か (下部の「クイズ」のタブに点を付ける)
 *   answered、correct、rate: 全体の答えた問題の数、正解の数、正答率
 *   fields: 分野ごとの { ...分野, answered, correct, rate } 。区分の順、分野の order の順。
 *           答えた問題が MIN_FIELD_ANSWERS 未満の分野は rate を null にする
 *   chart: 1問以上答えたセットのうち新しい SCORE_CHART_SETS 個を、古い順に並べたもの (得点の棒グラフ)
 */
export function computeQuizStats({ answers, quizIndex, fields }) {
  const sets = (quizIndex?.sets ?? []).map((set) => setResult(set, answers));
  const latest = (quizIndex?.latest ? sets.find((s) => s.id === quizIndex.latest) : null) ?? null;

  const byField = new Map();
  let answered = 0;
  let correct = 0;
  for (const s of sets) {
    for (const q of s.questions) {
      if (q.choice == null) continue;
      answered += 1;
      if (q.correct) correct += 1;
      const f = byField.get(q.field) ?? { answered: 0, correct: 0 };
      f.answered += 1;
      if (q.correct) f.correct += 1;
      byField.set(q.field, f);
    }
  }

  const divisionOrder = new Map((fields?.divisions ?? []).map((d, i) => [d.id, i]));
  const fieldStats = [...(fields?.fields ?? [])]
    .sort((a, b) => (divisionOrder.get(a.division) ?? 99) - (divisionOrder.get(b.division) ?? 99) || a.order - b.order)
    .map((f) => {
      const s = byField.get(f.id) ?? { answered: 0, correct: 0 };
      return { ...f, ...s, rate: s.answered >= MIN_FIELD_ANSWERS ? rate(s.correct, s.answered) : null };
    });

  const chart = sets.filter((s) => s.answered > 0).slice(0, SCORE_CHART_SETS).reverse();

  return {
    sets,
    latest,
    hasNew: latest?.state === SET_STATES.new,
    answered,
    correct,
    rate: rate(correct, answered),
    fields: fieldStats,
    chart,
  };
}
