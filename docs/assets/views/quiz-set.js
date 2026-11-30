import { h, setChildren } from '../dom.js';
import { loadQuizSet, findIndexArticle } from '../data.js';
import { fieldIcon } from '../components/illustrations.js';
import { showToast } from '../components/toast.js';
import { answerQuiz } from '../store.js';
import { tap } from '../haptics.js';
import { setResult, practiceQuestions, shuffledOrder, SET_STATES } from '../quiz.js';
import { weekLabel, quizLoadError } from './quiz.js';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * 解説から記事詳細へ移り、戻ってきたときに同じ問題の解説を出すため、解説を見ていた問題を覚えておく。
 * ページを開いている間だけ覚える。{ setId, questionId }
 */
let lastViewed = null;

/**
 * クイズの回答と結果 #/quiz/<セットID>、解き直し #/quiz/<セットID>/practice。
 * 問題文・選択肢・解説はセットのファイルから、正解と回答の状態はクイズの索引と回答の記録から取る (quiz.js の setResult) 。
 * 答えたときは画面全体を描き直さず、この画面の中だけを差し替える。
 */
export async function renderQuizSet(ctx, route, nav = {}) {
  if (!ctx.quiz) return quizLoadError(ctx);
  const entry = ctx.quizIndex.sets.find((s) => s.id === route.id);
  if (!entry) {
    location.replace('#/quiz');
    return h('p', { class: 'status' }, 'クイズの一覧に移ります');
  }
  const file = await loadQuizSet(entry);
  const texts = new Map((file.questions ?? []).map((q) => [q.id, q]));
  const page = new QuizPage(ctx, entry, texts);

  if (route.practice) {
    if (page.result().state !== SET_STATES.done) {
      location.replace(`#/quiz/${encodeURIComponent(entry.id)}`);
      return h('p', { class: 'status' }, 'クイズに移ります');
    }
    page.startPractice(nav.snapshot);
  } else {
    page.start(nav.snapshot, nav.from);
  }
  return page.root;
}

class QuizPage {
  constructor(ctx, entry, texts) {
    this.ctx = ctx;
    this.entry = entry;
    this.texts = texts;
    this.answers = ctx.quizAnswers;
    /** 今出している問題の ID と、解き直しの進み具合。同期で描き直すときに引き継ぐ (app.js の kdSnapshot) */
    this.state = { questionId: null, practiceIndex: null, practiceCorrect: 0 };
    this.root = h('div', { class: 'quiz-page' });
    this.root.dataset.title = `${weekLabel(entry)}のクイズ`;
    this.root.kdSnapshot = () => ({ ...this.state });
  }

  result() {
    return setResult(this.entry, this.answers);
  }

  /** 画面の中身を入れ替える。最初の描画以外は先頭までスクロールし、見出しにフォーカスを移す */
  show(children, { initial = false } = {}) {
    setChildren(this.root, children);
    if (initial) return;
    window.scrollTo({ top: 0, behavior: 'instant' });
    this.root.querySelector('[data-focus]')?.focus({ preventScroll: true });
  }

  // ---- 初回の回答 ----

  /** 開いたときに出す画面を決める。同期で描き直したときと、記事詳細から戻ったときは、見ていた問題を出す */
  start(snapshot, from) {
    const r = this.result();
    const back = snapshot?.questionId ?? (from === 'article' && lastViewed?.setId === this.entry.id ? lastViewed.questionId : null);
    const i = back ? r.questions.findIndex((q) => q.id === back) : -1;
    if (i >= 0 && (r.questions[i].choice != null || i === r.nextIndex)) {
      this.showQuestion(i, { initial: true });
    } else if (r.state === SET_STATES.done) {
      this.showResult({ initial: true });
    } else {
      this.showQuestion(r.nextIndex, { initial: true });
    }
  }

  showQuestion(i, { initial = false } = {}) {
    const q = this.result().questions[i];
    this.state.questionId = q.id;
    lastViewed = q.choice != null ? { setId: this.entry.id, questionId: q.id } : null;
    const count = this.entry.questions.length;
    this.show([
      this.header(),
      this.questionView(q, {
        number: i + 1,
        total: count,
        previous: q.choice,
        onChoose: (choice) => {
          const res = answerQuiz(q.id, choice);
          this.answers = res.answers;
          if (!res.saved) showToast('回答を保存できなかった。このページを閉じると消える。');
          lastViewed = { setId: this.entry.id, questionId: q.id };
          // ヘッダーの総合レベルと、下部の「クイズ」のタブの点を直す
          this.ctx.refresh();
        },
        next: () => {
          const next = this.result().nextIndex;
          return next == null
            ? { label: '結果を見る', go: () => this.showResult() }
            : { label: '次の問題', go: () => this.showQuestion(next) };
        },
      }),
    ], { initial });
  }

  showResult({ initial = false } = {}) {
    this.state.questionId = null;
    lastViewed = null;
    const r = this.result();
    const wrong = r.questions.filter((q) => q.correct === false).length;
    const practiceHref = `#/quiz/${encodeURIComponent(this.entry.id)}/practice`;
    this.show([
      this.header(),
      h('section', { class: 'quiz-result', 'aria-labelledby': 'quiz-score' },
        h('h1', { class: 'quiz-score', id: 'quiz-score', tabindex: '-1', 'data-focus': '' },
          h('span', { class: 'quiz-score-num' }, `${r.correct} / ${r.count}`), ' 問正解'),
        h('a', { class: 'button quiz-start', href: practiceHref }, wrong > 0 ? '間違えた問題を解き直す' : 'もう一度解く'),
      ),
      h('section', { class: 'quiz-review', 'aria-labelledby': 'quiz-review-head' },
        h('h2', { class: 'section-rule', id: 'quiz-review-head' }, '問題と解説'),
        h('ol', { class: 'quiz-review-list' }, r.questions.map((q, i) => this.reviewItem(q, i))),
      ),
      h('p', { class: 'quiz-foot' }, h('a', { href: '#/quiz' }, 'クイズの一覧へ')),
    ], { initial });
  }

  /** 結果の画面の1問。押すと開き、選択肢、選んだ選択肢と正解、解説、記事へのリンクを出す */
  reviewItem(q, i) {
    const text = this.texts.get(q.id);
    const mark = q.correct ? h('span', { class: 'quiz-mark is-correct' }, '○', h('span', { class: 'visually-hidden' }, '正解'))
      : h('span', { class: 'quiz-mark is-wrong' }, '×', h('span', { class: 'visually-hidden' }, '不正解'));
    return h('li', { class: `quiz-review-item division-${q.division}` },
      h('details', {},
        h('summary', {},
          mark,
          h('span', { class: 'quiz-review-q' }, `${i + 1}. ${text?.question ?? ''}`),
        ),
        h('div', { class: 'quiz-review-body' },
          h('ol', { class: 'quiz-review-choices' }, (text?.choices ?? []).map((c, k) => {
            const isAnswer = k === q.answer;
            const isChosen = k === q.choice;
            return h('li', { class: ['quiz-review-choice', isAnswer ? 'is-answer' : null, isChosen && !isAnswer ? 'is-wrong' : null].filter(Boolean).join(' ') },
              h('span', { class: 'quiz-review-choice-text' }, c),
              isAnswer ? h('span', { class: 'quiz-tag is-correct' }, isChosen ? '○ 正解 (選んだ)' : '○ 正解') : null,
              isChosen && !isAnswer ? h('span', { class: 'quiz-tag is-wrong' }, '× 選んだ') : null,
            );
          })),
          h('p', { class: 'quiz-explanation' }, text?.explanation ?? ''),
          this.articleLinks(text?.article_ids ?? []),
        ),
      ),
    );
  }

  // ---- 解き直し ----

  startPractice(snapshot) {
    this.practice = practiceQuestions(this.result());
    const i = snapshot?.practiceIndex ?? 0;
    this.state.practiceCorrect = snapshot?.practiceCorrect ?? 0;
    if (i >= this.practice.length) this.showPracticeResult({ initial: true });
    else this.showPracticeQuestion(i, { initial: true });
  }

  showPracticeQuestion(i, { initial = false } = {}) {
    const q = this.practice[i];
    this.state.practiceIndex = i;
    this.state.questionId = q.id;
    this.show([
      this.header({ practice: true }),
      this.questionView(q, {
        number: i + 1,
        total: this.practice.length,
        previous: null,
        onChoose: (choice) => {
          if (choice === q.answer) this.state.practiceCorrect += 1;
          // 次に描き直したときは次の問題から出す (答えた問題をもう一度数えないため)
          this.state.practiceIndex = i + 1;
        },
        next: () => (i + 1 < this.practice.length
          ? { label: '次の問題', go: () => this.showPracticeQuestion(i + 1) }
          : { label: '解き直しの結果を見る', go: () => this.showPracticeResult() }),
      }),
    ], { initial });
  }

  showPracticeResult({ initial = false } = {}) {
    this.state.practiceIndex = this.practice.length;
    this.state.questionId = null;
    this.show([
      this.header({ practice: true }),
      h('section', { class: 'quiz-result', 'aria-labelledby': 'quiz-score' },
        h('p', { class: 'quiz-result-label' }, '解き直しの結果'),
        h('h1', { class: 'quiz-score', id: 'quiz-score', tabindex: '-1', 'data-focus': '' },
          h('span', { class: 'quiz-score-num' }, `${this.state.practiceCorrect} / ${this.practice.length}`), ' 問正解'),
        h('p', { class: 'quiz-practice-note' }, '解き直しの回答は成績に入らない。'),
        h('a', { class: 'button quiz-start', href: `#/quiz/${encodeURIComponent(this.entry.id)}` }, '結果に戻る'),
      ),
      h('p', { class: 'quiz-foot' }, h('a', { href: '#/quiz' }, 'クイズの一覧へ')),
    ], { initial });
  }

  // ---- 部品 ----

  /** 冒頭の「クイズ一覧」へのリンクと、対象の週 */
  header({ practice = false } = {}) {
    return [
      h('nav', { class: 'article-nav', 'aria-label': '画面の移動' }, h('a', { class: 'back', href: '#/quiz' }, 'クイズ一覧')),
      h('p', { class: 'quiz-week' }, `${weekLabel(this.entry)}のクイズ`),
      practice ? h('p', { class: 'quiz-practice-banner' }, '解き直し (成績には入らない)') : null,
    ];
  }

  /**
   * 問題1問。選択肢は出すたびに並べ替える。previous が null でなければ、答えたあとの状態で出す。
   * onChoose(choice): 選択肢を押したときに1回だけ呼ぶ。choice はファイルに書いた順番での位置
   * next(): 解説の下に置くボタンの { label, go } を返す
   */
  questionView(q, { number, total, previous, onChoose, next }) {
    const text = this.texts.get(q.id);
    const field = this.ctx.fields.fieldsById.get(q.field);
    const order = shuffledOrder(text.choices.length);
    let answered = false;

    const buttons = order.map((k) => h('button', {
      type: 'button',
      class: 'quiz-choice',
      dataset: { choice: String(k) },
      onclick: () => choose(k),
    }, h('span', { class: 'quiz-choice-text' }, text.choices[k])));

    const feedbackSlot = h('div', { class: 'quiz-feedback-slot' });
    const node = h('section', { class: `quiz-question-block division-${q.division}`, 'aria-labelledby': 'quiz-question' },
      h('div', { class: 'quiz-progress' },
        h('span', { class: 'quiz-progress-text' }, `${number} / ${total}`),
        h('span', { class: 'quiz-progress-bar', 'aria-hidden': 'true' },
          h('span', { class: 'quiz-progress-fill', style: `width: ${(number / total) * 100}%` })),
      ),
      h('p', { class: 'quiz-field' },
        h('span', { class: 'quiz-field-icon', 'aria-hidden': 'true' }, fieldIcon(q.field)),
        h('span', { class: 'quiz-field-name' }, field?.name ?? q.field),
      ),
      h('h1', { class: 'quiz-question', id: 'quiz-question', tabindex: '-1', 'data-focus': '' }, text.question),
      h('ol', { class: 'quiz-choices' }, buttons.map((b) => h('li', {}, b))),
      feedbackSlot,
    );

    const reveal = (choice, { animate }) => {
      answered = true;
      const correct = choice === q.answer;
      for (const b of buttons) {
        const k = Number(b.dataset.choice);
        b.setAttribute('aria-disabled', 'true');
        if (k === q.answer) {
          b.classList.add('is-answer');
          b.append(h('span', { class: 'quiz-tag is-correct' }, '○ 正解'));
        }
        if (k === choice) {
          b.classList.add('is-chosen');
          if (!correct) {
            b.classList.add('is-wrong');
            b.append(h('span', { class: 'quiz-tag is-wrong' }, '× 不正解'));
          }
        }
      }
      const step = next();
      const feedback = h('div', { class: 'quiz-feedback', tabindex: '-1' },
        h('p', { class: `quiz-verdict ${correct ? 'is-correct' : 'is-wrong'}` }, correct ? '○ 正解' : '× 不正解'),
        h('p', { class: 'quiz-explanation' }, text.explanation),
        this.articleLinks(text.article_ids ?? []),
        h('button', { type: 'button', class: 'button quiz-next', onclick: step.go }, step.label),
      );
      feedbackSlot.replaceChildren(feedback);
      if (animate) {
        // 読み上げにも正誤が伝わるよう、解説にフォーカスを移す。画面の外にあれば見える位置まで動かす
        feedback.focus({ preventScroll: true });
        feedback.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
      }
    };

    const choose = (k) => {
      if (answered) return;
      tap();
      onChoose(k);
      reveal(k, { animate: true });
    };

    if (previous != null) reveal(previous, { animate: false });
    return node;
  }

  /** 出題のもとにした記事へのリンク。未読の記事には「未読」と添える */
  articleLinks(ids) {
    const items = ids.map((id) => {
      const found = findIndexArticle(this.ctx.index, id);
      if (!found) return null;
      return h('li', {},
        h('a', { href: `#/article/${encodeURIComponent(id)}` }, found.article.title),
        this.ctx.isRead(id) ? null : h('span', { class: 'quiz-unread' }, '未読'),
      );
    }).filter(Boolean);
    if (items.length === 0) return null;
    return h('div', { class: 'quiz-articles' },
      h('p', { class: 'quiz-articles-label' }, 'もとの記事'),
      h('ul', {}, items),
    );
  }
}
