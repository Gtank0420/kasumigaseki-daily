// docs/assets/ の JavaScript と CSS の内容からハッシュを求め、docs/index.html の読み込みの URL に ?v=<ハッシュ> として付ける。
// モジュールどうしの import は index.html の import map でハッシュ付きの URL に対応づける。
// 古いファイルと新しいファイルがブラウザのキャッシュで混ざり、起動できなくなるのを防ぐため。
//
// 使い方:
//   node scripts/stamp-assets.mjs           index.html を更新する
//   node scripts/stamp-assets.mjs --check   更新が要るかだけを確かめる (要るなら終了コード 1)
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const DOCS = join(ROOT, 'docs');
export const INDEX = join(DOCS, 'index.html');
const ASSETS = join(DOCS, 'assets');

const IMPORTMAP_RE = /(<script type="importmap">)[\s\S]*?(<\/script>)/;
const ENTRY_RE = /(<script type="module" src=")assets\/app\.js(?:\?v=[0-9a-f]*)?(")/;
const STYLE_RE = /(<link rel="stylesheet" href=")assets\/style\.css(?:\?v=[0-9a-f]*)?(")/;

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

/** docs/assets/ の .js と .css のハッシュ。'assets/app.js' のような docs/ からのパス → ハッシュ (10桁) */
export function assetVersions() {
  const files = walk(ASSETS)
    .filter((p) => p.endsWith('.js') || p.endsWith('.css'))
    .map((p) => relative(DOCS, p).split(sep).join('/'))
    .sort();
  return new Map(files.map((p) => [p, createHash('sha256').update(readFileSync(join(DOCS, p))).digest('hex').slice(0, 10)]));
}

/** index.html にハッシュを書き込んだ結果を返す。書き込む場所が見つからなければエラー */
export function stampIndex(html, versions) {
  for (const [re, name] of [[IMPORTMAP_RE, 'import map'], [ENTRY_RE, 'app.js の読み込み'], [STYLE_RE, 'style.css の読み込み']]) {
    if (!re.test(html)) throw new Error(`index.html に${name}が見つかりません`);
  }
  const imports = {};
  for (const [path, hash] of versions) {
    if (path.endsWith('.js')) imports[`./${path}`] = `./${path}?v=${hash}`;
  }
  const json = JSON.stringify({ imports }, null, 2).split('\n').map((line) => `    ${line}`).join('\n');
  return html
    .replace(IMPORTMAP_RE, `$1\n${json}\n  $2`)
    .replace(ENTRY_RE, `$1assets/app.js?v=${versions.get('assets/app.js')}$2`)
    .replace(STYLE_RE, `$1assets/style.css?v=${versions.get('assets/style.css')}$2`);
}

function main() {
  const html = readFileSync(INDEX, 'utf8');
  const stamped = stampIndex(html, assetVersions());
  if (process.argv.includes('--check')) {
    if (stamped !== html) {
      console.error('docs/index.html に書いた URL のハッシュが古くなっています。node scripts/stamp-assets.mjs を実行してください。');
      process.exit(1);
    }
    console.log('docs/index.html に書いた URL のハッシュは最新です。');
    return;
  }
  if (stamped === html) {
    console.log('docs/index.html に書いた URL のハッシュは最新です。変更はありません。');
    return;
  }
  writeFileSync(INDEX, stamped);
  console.log('docs/index.html に書いた URL のハッシュを更新しました。');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
