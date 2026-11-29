import { h, setChildren } from '../dom.js';
import { isSample } from '../data.js';
import { formatDateTime } from '../dates.js';
import { THEMES, applyTheme } from '../theme.js';
import { loadSettings, saveSettings, importReads, clearReads } from '../store.js';
import { buildExport, exportFileName, parseImport, ImportError } from '../transfer.js';
import { indexArticles } from '../progress.js';
import { showToast } from '../components/toast.js';

const num = (n) => n.toLocaleString('ja-JP');

/** 設定 #/settings: 表示テーマ、既読データのエクスポート・インポート・全削除 */
export async function renderSettings(ctx) {
  return h('div', { class: 'settings' },
    h('h1', { class: 'page-title' }, '設定'),
    themeSection(),
    readsSection(ctx),
  );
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

function readsSection(ctx) {
  let current = ctx;
  const summary = h('p', { class: 'reads-summary' });
  const exportResult = resultArea();
  const importResult = resultArea();
  const clearResult = resultArea();

  const drawSummary = () => {
    const ids = Object.keys(current.reads);
    const known = indexArticles(current.index);
    const outside = ids.filter((id) => !known.has(id)).length;
    setChildren(summary,
      'このブラウザに保存している既読は ',
      h('strong', {}, `${num(ids.length)}件`),
      outside > 0 ? ` (うち索引にない記事 ${num(outside)}件)` : null,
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
      const data = buildExport(current.reads, now);
      download(exportFileName(now, isSample), `${JSON.stringify(data, null, 2)}\n`);
      showResult(exportResult, 'ok', `既読 ${num(Object.keys(data.reads).length)}件をファイルに書き出した。`);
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
        refresh();
        showResult(importResult, merged.saved ? 'ok' : 'warn',
          `「${file.name}」を読み込んだ。`,
          `新しく既読になった記事 ${num(merged.added)}件、既読の日時を早いほうに直した記事 ${num(merged.updated)}件、変わらなかった記事 ${num(merged.unchanged)}件。`,
          parsed.exportedAt && !Number.isNaN(Date.parse(parsed.exportedAt)) ? `ファイルを書き出した日時: ${formatDateTime(parsed.exportedAt)}` : null,
          parsed.skipped > 0 ? `形式が正しくない ${num(parsed.skipped)}件は読み飛ばした。` : null,
          merged.saved ? null : 'ブラウザに保存できなかったため、このページを閉じると元に戻る。',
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
    const cancel = h('button', { type: 'button', class: 'button button-secondary', onclick: () => {
      drawClear(false);
      clearArea.querySelector('button')?.focus();
    } }, 'やめる');
    setChildren(clearArea,
      h('div', { class: 'confirm-box', role: 'alertdialog', 'aria-labelledby': 'confirm-text' },
        h('p', { id: 'confirm-text' },
          `既読 ${num(count)}件をすべて消す。経験値とレベルも最初に戻り、元には戻せない。`,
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

  drawSummary();
  drawClear(false);

  return h('section', { class: 'settings-section', 'aria-labelledby': 'reads-head' },
    h('h2', { class: 'section-rule', id: 'reads-head' }, '既読データ'),
    summary,
    isSample ? h('p', { class: 'settings-note' }, 'サンプルを表示している間は、サンプル用の既読データを扱う。本番の既読データには触れない。') : null,
    h('p', { class: 'settings-note' }, '既読データはこのブラウザの中にだけ保存される。スマホと PC の間で記録を移すときは、ファイルに書き出し、移したい先のブラウザで読み込む。'),

    h('h3', { class: 'settings-subhead' }, 'エクスポート'),
    h('div', { class: 'settings-actions' }, exportButton),
    exportResult,

    h('h3', { class: 'settings-subhead' }, 'インポート'),
    h('p', { class: 'settings-note' }, '読み込んだ既読を今の既読に足す。同じ記事が両方にあれば、読んだ日時の早いほうを残す。このブラウザで取り消した既読も、ファイルにあれば既読に戻る。'),
    h('div', { class: 'settings-actions' }, fileInput, importButton),
    importResult,

    h('h3', { class: 'settings-subhead' }, '全削除'),
    h('p', { class: 'settings-note' }, '消すのは既読データだけで、表示テーマの設定は残る。'),
    clearArea,
    clearResult,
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
