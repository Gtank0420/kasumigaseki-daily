// docs/index.html に書いた URL のハッシュ (scripts/stamp-assets.mjs) のテスト。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INDEX, assetVersions, stampIndex } from '../scripts/stamp-assets.mjs';

const html = readFileSync(INDEX, 'utf8');

test('index.html に書いたハッシュが docs/assets/ の中身と合っている', () => {
  assert.ok(
    stampIndex(html, assetVersions()) === html,
    'docs/assets/ のファイルを変えたあとにハッシュを更新していません。node scripts/stamp-assets.mjs を実行してください。',
  );
});

test('import map に docs/assets/ のすべての JavaScript がある', () => {
  const match = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(match, 'import map がありません');
  const { imports } = JSON.parse(match[1]);
  const scripts = [...assetVersions().keys()].filter((p) => p.endsWith('.js'));
  assert.deepEqual(Object.keys(imports).sort(), scripts.map((p) => `./${p}`).sort());
  for (const [from, to] of Object.entries(imports)) assert.match(to, new RegExp(`^${from.replace(/[.]/g, '\\.')}\\?v=[0-9a-f]{10}$`));
});

test('ハッシュはファイルの中身で決まり、中身が変われば変わる', () => {
  const sample = '<link rel="stylesheet" href="assets/style.css"><script type="importmap"></script><script type="module" src="assets/app.js"></script>';
  const a = stampIndex(sample, new Map([['assets/app.js', 'aaaaaaaaaa'], ['assets/style.css', 'bbbbbbbbbb']]));
  assert.match(a, /src="assets\/app\.js\?v=aaaaaaaaaa"/);
  assert.match(a, /href="assets\/style\.css\?v=bbbbbbbbbb"/);
  const b = stampIndex(a, new Map([['assets/app.js', 'cccccccccc'], ['assets/style.css', 'bbbbbbbbbb']]));
  assert.match(b, /src="assets\/app\.js\?v=cccccccccc"/);
  assert.equal(stampIndex(b, new Map([['assets/app.js', 'cccccccccc'], ['assets/style.css', 'bbbbbbbbbb']])), b);
});

test('書き込む場所がなければエラーにする', () => {
  assert.throws(() => stampIndex('<html></html>', new Map()), /import map/);
});
