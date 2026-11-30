import { h, setChildren } from '../dom.js';
import { isSample } from '../data.js';
import { formatDateTime } from '../dates.js';
import { THEMES, applyTheme } from '../theme.js';
import { loadSettings, saveSettings, importReads, clearReads, importQuizAnswers, clearQuizAnswers } from '../store.js';
import { buildExport, exportFileName, parseImport, ImportError } from '../transfer.js';
import { indexArticles } from '../progress.js';
import { showToast } from '../components/toast.js';
import { syncStatus, onSyncStatus, onRemoteReads, login, logout, syncNow } from '../sync.js';

const num = (n) => n.toLocaleString('ja-JP');

/** 設定 #/settings: 表示テーマ、既読データとクイズの回答のエクスポート・インポート・全削除、既読の同期 */
export async function renderSettings(ctx) {
  const node = h('div', { class: 'settings' },
    h('h1', { class: 'page-title' }, '設定'),
    themeSection(),
  );
  node.append(readsSection(ctx, node), syncSection(node));
  return node;
}

/**
 * 画面を離れるまでだけ、変化を受け取る。owner が画面から外れたら登録を外す。
 * subscribe は登録を外す関数を返すもの (onSyncStatus、onRemoteReads)
 */
function whileShown(owner, subscribe, fn) {
  const off = subscribe((...args) => {
    if (!owner.isConnected) {
      off();
      return;
    }
    fn(...args);
  });
}

function themeSection() {
  const saved = loadSettings().theme;
  const current = THEMES.some((t) => t.id === saved) ? saved : 'auto';
  const radios = THEMES.map((t) =>
    h('label', { class: 'segment' },
      h('input', {
        type: 'radio',
        name: 'theme',
        value: t.id,
        checked: current === t.id,
        onchange: () => {
          applyTheme(t.id);
          if (!saveSettings({ theme: t.id })) showToast('設定を保存できなかった。このページを閉じると元に戻る。');
        },
      }),
      h('span', {}, themeIcon(t.id), t.label),
    ));
  return h('section', { class: 'settings-section', 'aria-labelledby': 'theme-head' },
    h('h2', { class: 'section-rule', id: 'theme-head' }, '表示テーマ'),
    h('fieldset', { class: 'segmented' },
      h('legend', { class: 'visually-hidden' }, '表示テーマ'),
      radios,
    ),
    h('p', { class: 'settings-note' }, '「自動」は端末の設定に合わせて切り替わる。'),
  );
}

function readsSection(ctx, owner) {
  let current = ctx;
  const summary = h('p', { class: 'reads-summary' });
  const exportResult = resultArea();
  const importResult = resultArea();
  const clearResult = resultArea();
  const quizClearResult = resultArea();

  const drawSummary = () => {
    const ids = Object.keys(current.reads);
    const known = indexArticles(current.index);
    const outside = ids.filter((id) => !known.has(id)).length;
    setChildren(summary,
      'このブラウザに保存している既読は ',
      h('strong', {}, `${num(ids.length)}件`),
      outside > 0 ? ` (うち索引にない記事 ${num(outside)}件)` : null,
      '、クイズの回答は ',
      h('strong', {}, `${num(Object.keys(current.quizAnswers).length)}問`),
      '。',
    );
  };

  const refresh = () => {
    current = current.refresh();
    drawSummary();
  };

  // エクスポート
  const exportButton = h('button', {
    type: 'button',
    class: 'button',
    onclick: () => {
      const now = new Date();
      const data = buildExport(current.reads, now, { quiz: current.quizAnswers });
      download(exportFileName(now, isSample), `${JSON.stringify(data, null, 2)}\n`);
      showResult(exportResult, 'ok', `既読 ${num(Object.keys(data.reads).length)}件とクイズの回答 ${num(Object.keys(data.quiz).length)}問をファイルに書き出した。`);
    },
  }, 'ファイルに書き出す');

  // インポート
  const fileInput = h('input', {
    type: 'file',
    accept: 'application/json,.json',
    hidden: true,
    onchange: async () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (!file) return;
      try {
        const parsed = parseImport(await file.text());
        const merged = importReads(parsed.reads);
        const quiz = parsed.quiz ? importQuizAnswers(parsed.quiz) : null;
        refresh();
        const saved = merged.saved && (quiz?.saved ?? true);
        showResult(importResult, saved ? 'ok' : 'warn',
          `「${file.name}」を読み込んだ。`,
          `新しく既読になった記事 ${num(merged.added)}件、既読の日時を早いほうに直した記事 ${num(merged.updated)}件、変わらなかった記事 ${num(merged.unchanged)}件。`,
          quiz
            ? `クイズの回答は、新しく足した問題 ${num(quiz.added)}問、先に答えていた回答に直した問題 ${num(quiz.updated)}問、変わらなかった問題 ${num(quiz.unchanged)}問。`
            : 'このファイルにはクイズの回答が入っていない (古い版で書き出したファイル) 。クイズの回答は変えていない。',
          parsed.exportedAt && !Number.isNaN(Date.parse(parsed.exportedAt)) ? `ファイルを書き出した日時: ${formatDateTime(parsed.exportedAt)}` : null,
          parsed.skipped > 0 ? `形式が正しくない既読 ${num(parsed.skipped)}件は読み飛ばした。` : null,
          parsed.quizSkipped > 0 ? `形式が正しくないクイズの回答 ${num(parsed.quizSkipped)}問は読み飛ばした。` : null,
          saved ? null : 'ブラウザに保存できなかったため、このページを閉じると元に戻る。',
        );
      } catch (err) {
        if (!(err instanceof ImportError)) console.error(err);
        showResult(importResult, 'error', `「${file.name}」を読み込めなかった。`, err instanceof ImportError ? err.message : 'ファイルを読み取れなかった。');
      }
    },
  });
  const importButton = h('button', { type: 'button', class: 'button button-secondary', onclick: () => fileInput.click() }, 'ファイルを選んで読み込む');

  // 全削除 (確認つき)
  const clearArea = h('div', { class: 'clear-area' });
  const drawClear = (confirming) => {
    if (!confirming) {
      setChildren(clearArea,
        h('button', { type: 'button', class: 'button button-danger', onclick: () => drawClear(true) }, '既読データをすべて消す'),
      );
      return;
    }
    const count = Object.keys(current.reads).length;
    const { loggedIn, needsLogin } = syncStatus();
    const cancel = h('button', { type: 'button', class: 'button button-secondary', onclick: () => {
      drawClear(false);
      clearArea.querySelector('button')?.focus();
    } }, 'やめる');
    setChildren(clearArea,
      h('div', { class: 'confirm-box', role: 'alertdialog', 'aria-labelledby': 'confirm-text' },
        h('p', { id: 'confirm-text' },
          `既読 ${num(count)}件をすべて消す。経験値とレベルも最初に戻り、元には戻せない。`,
          loggedIn || needsLogin ? '同期しているほかの端末の既読も消える。' : null,
          count > 0 ? '残しておくなら、先にファイルに書き出す。' : null),
        h('div', { class: 'confirm-actions' },
          h('button', { type: 'button', class: 'button button-danger', onclick: () => {
            const ok = clearReads();
            refresh();
            drawClear(false);
            showResult(clearResult, ok ? 'ok' : 'warn', ok ? `既読 ${num(count)}件を消した。` : 'ブラウザの保存領域から消せなかった。このページを開いている間だけ、既読がない状態になる。');
          } }, '消す'),
          cancel,
        ),
      ),
    );
    cancel.focus();
  };

  // クイズの回答の全削除 (確認つき) 。既読データとは別に消す
  const quizClearArea = h('div', { class: 'clear-area' });
  const drawQuizClear = (confirming) => {
    if (!confirming) {
      setChildren(quizClearArea,
        h('button', { type: 'button', class: 'button button-danger', onclick: () => drawQuizClear(true) }, 'クイズの回答をすべて消す'),
      );
      return;
    }
    const count = Object.keys(current.quizAnswers).length;
    const cancel = h('button', { type: 'button', class: 'button button-secondary', onclick: () => {
      drawQuizClear(false);
      quizClearArea.querySelector('button')?.focus();
    } }, 'やめる');
    setChildren(quizClearArea,
      h('div', { class: 'confirm-box', role: 'alertdialog', 'aria-labelledby': 'quiz-confirm-text' },
        h('p', { id: 'quiz-confirm-text' },
          `クイズの回答 ${num(count)}問をすべて消す。正答率も最初に戻り、元には戻せない。`,
          count > 0 ? '残しておくなら、先にファイルに書き出す。' : null),
        h('div', { class: 'confirm-actions' },
          h('button', { type: 'button', class: 'button button-danger', onclick: () => {
            const ok = clearQuizAnswers();
            refresh();
            drawQuizClear(false);
            showResult(quizClearResult, ok ? 'ok' : 'warn', ok ? `クイズの回答 ${num(count)}問を消した。` : 'ブラウザの保存領域から消せなかった。このページを開いている間だけ、回答がない状態になる。');
          } }, '消す'),
          cancel,
        ),
      ),
    );
    cancel.focus();
  };

  drawSummary();
  drawClear(false);
  drawQuizClear(false);
  // 同期で既読が変わったら件数を直す
  whileShown(owner, onRemoteReads, refresh);

  return h('section', { class: 'settings-section', 'aria-labelledby': 'reads-head' },
    h('h2', { class: 'section-rule', id: 'reads-head' }, '既読データとクイズの回答'),
    summary,
    isSample ? h('p', { class: 'settings-note' }, 'サンプルを表示している間は、サンプル用の既読データとクイズの回答を扱う。本番のデータには触れない。') : null,
    h('p', { class: 'settings-note' }, '既読データとクイズの回答はこのブラウザに保存される。既読をほかの端末やブラウザと共有するには、下の「既読の同期」でログインする。クイズの回答は同期しないので、ファイルに書き出し、移したい先のブラウザで読み込む。'),

    h('h3', { class: 'settings-subhead' }, 'エクスポート'),
    h('p', { class: 'settings-note' }, '既読データとクイズの回答を1つのファイルにまとめて書き出す。'),
    h('div', { class: 'settings-actions' }, exportButton),
    exportResult,

    h('h3', { class: 'settings-subhead' }, 'インポート'),
    h('p', { class: 'settings-note' }, '読み込んだ既読とクイズの回答を、今のデータに足す。同じ記事が両方にあれば、読んだ日時の早いほうを残す。このブラウザで取り消した既読も、ファイルにあれば既読に戻る。同じ問題の回答が両方にあれば、先に答えたほうを残す。'),
    h('div', { class: 'settings-actions' }, fileInput, importButton),
    importResult,

    h('h3', { class: 'settings-subhead' }, '既読データの全削除'),
    h('p', { class: 'settings-note' }, '消すのは既読データだけで、クイズの回答と表示テーマの設定は残る。'),
    clearArea,
    clearResult,

    h('h3', { class: 'settings-subhead' }, 'クイズの回答の全削除'),
    h('p', { class: 'settings-note' }, '消すのはクイズの回答だけで、既読データと表示テーマの設定は残る。'),
    quizClearArea,
    quizClearResult,
  );
}

/** 既読の同期: ログイン、同期の状態、今すぐ同期、ログアウト */
function syncSection(owner) {
  const body = h('div', { class: 'sync-body' });
  const result = resultArea();
  let busy = false;

  const draw = () => {
    const status = syncStatus();
    if (!status.configured) {
      setChildren(body,
        h('p', { class: 'settings-note' }, '同期の接続先がまだ設定されていない。Firebase のプロジェクトを作り、docs/assets/firebase-config.js に接続先を書くと使える。'),
      );
      return;
    }
    if (!status.available) {
      setChildren(body, h('p', { class: 'settings-note' }, 'サンプルを表示している間は同期しない。'));
      return;
    }
    if (!status.loggedIn) {
      setChildren(body, loginForm(status));
      return;
    }
    setChildren(body,
      h('dl', { class: 'sync-info' },
        h('dt', {}, 'アカウント'), h('dd', {}, status.email ?? '-'),
        h('dt', {}, '最後に同期した日時'), h('dd', {}, status.syncing ? '同期しています' : status.lastSyncedAt ? formatDateTime(status.lastSyncedAt) : 'まだ同期していない'),
        h('dt', {}, 'まだ送っていない変更'), h('dd', {}, `${num(status.pendingCount)}件`),
      ),
      status.error ? h('div', { class: 'settings-result is-error', role: 'status' },
        h('p', {}, '同期できなかった。'),
        h('p', {}, status.error.message),
        status.pendingCount > 0 ? h('p', {}, '送っていない変更は残してあり、次に同期するときに送る。') : null,
      ) : null,
      h('div', { class: 'settings-actions sync-actions' },
        h('button', { type: 'button', class: 'button', disabled: status.syncing, onclick: () => syncNow() }, '今すぐ同期'),
        h('button', { type: 'button', class: 'button button-secondary', onclick: () => {
          logout();
          showResult(result, 'ok', 'ログアウトした。このブラウザの既読データは残してある。');
        } }, 'ログアウト'),
      ),
    );
  };

  const loginForm = (status) => {
    const email = h('input', { type: 'email', class: 'text-input', id: 'sync-email', name: 'email', autocomplete: 'username', required: true, value: status.email ?? '' });
    const password = h('input', { type: 'password', class: 'text-input', id: 'sync-password', name: 'password', autocomplete: 'current-password', required: true });
    const submit = h('button', { type: 'submit', class: 'button' }, 'ログイン');
    const form = h('form', {
      class: 'sync-form',
      onsubmit: async (event) => {
        event.preventDefault();
        if (busy) return;
        busy = true;
        submit.disabled = true;
        submit.textContent = 'ログインしています';
        try {
          await login(email.value.trim(), password.value);
          busy = false;
          setChildren(result);
          draw();
          showToast('ログインした');
        } catch (err) {
          if (!err?.code) console.error(err);
          showResult(result, 'error', 'ログインできなかった。', err?.message ?? String(err));
          submit.disabled = false;
          submit.textContent = 'ログイン';
        } finally {
          busy = false;
        }
      },
    },
    status.needsLogin
      ? h('p', { class: 'settings-note sync-relogin' }, 'ログインの期限が切れた。もう一度ログインする。送っていない変更は、ログインし直したら送る。')
      : h('p', { class: 'settings-note' }, 'ログインすると、同じアカウントでログインしたほかの端末やブラウザと既読を共有できる。iPhone では、ホーム画面のアプリと Safari のそれぞれでログインする。'),
    h('label', { class: 'field-label', for: 'sync-email' }, 'メールアドレス'),
    email,
    h('label', { class: 'field-label', for: 'sync-password' }, 'パスワード'),
    password,
    h('div', { class: 'settings-actions' }, submit),
    );
    return form;
  };

  draw();
  // ログインの処理中は、フォームを描き直さない (入力とボタンの表示を保つため)
  whileShown(owner, onSyncStatus, () => {
    if (!busy) draw();
  });

  return h('section', { class: 'settings-section', 'aria-labelledby': 'sync-head' },
    h('h2', { class: 'section-rule', id: 'sync-head' }, '既読の同期'),
    body,
    result,
  );
}

/**
 * 表示テーマのアイコン (自動は半分を塗った円、ライトは太陽、ダークは月) 。
 * 下部のタブのアイコンと同じく 24×24 で、線の太さは style.css の .theme-icon で 1.6 にそろえる
 */
const THEME_ICONS = {
  auto: [['circle', { cx: 12, cy: 12, r: 7.5 }], ['path', { d: 'M12 4.5a7.5 7.5 0 0 1 0 15z', class: 'theme-icon-fill' }]],
  light: [['circle', { cx: 12, cy: 12, r: 3.5 }], ['path', { d: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4' }]],
  dark: [['path', { d: 'M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z' }]],
};

function themeIcon(id) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'theme-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of THEME_ICONS[id] ?? []) {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.append(el);
  }
  return svg;
}

/** 操作の結果を出す欄 */
function resultArea() {
  return h('div', { class: 'settings-result', role: 'status' });
}

/** 結果の欄に文を出す。kind: ok、warn、error */
function showResult(el, kind, ...lines) {
  el.className = `settings-result is-${kind}`;
  setChildren(el, ...lines.filter(Boolean).map((line) => h('p', {}, line)));
}

/** 文字列をファイルとしてダウンロードさせる */
function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = h('a', { href: url, download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
