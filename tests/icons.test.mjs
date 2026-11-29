// ファビコンとホーム画面のアイコン (docs/icons/) 、マニフェストのテスト。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOCS, INDEX } from '../scripts/stamp-assets.mjs';

const html = readFileSync(INDEX, 'utf8');

/** PNG の幅と高さ (IHDR の中身) */
function pngSize(path) {
  const buf = readFileSync(path);
  assert.equal(buf.toString('ascii', 12, 16), 'IHDR', `${path} は PNG ではありません`);
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

function checkIcon(href, sizes) {
  const path = join(DOCS, href);
  assert.ok(existsSync(path), `${href} がありません`);
  if (sizes) assert.equal(pngSize(path).join('x'), sizes, `${href} の大きさが ${sizes} ではありません`);
}

test('index.html が読み込むアイコンがあり、大きさが合っている', () => {
  const links = [...html.matchAll(/<link rel="(?:icon|apple-touch-icon)" href="([^"]+)"(?: sizes="([^"]+)")?/g)];
  assert.ok(links.length >= 2, 'ファビコンかホーム画面のアイコンの指定がありません');
  for (const [, href, sizes] of links) checkIcon(href, sizes);
  const touch = links.find(([tag]) => tag.includes('apple-touch-icon'));
  assert.ok(touch, 'apple-touch-icon の指定がありません');
  assert.equal(pngSize(join(DOCS, touch[1])).join('x'), '180x180');
});

test('マニフェストのアイコンがあり、大きさが合っている', () => {
  const match = /<link rel="manifest" href="([^"]+)">/.exec(html);
  assert.ok(match, 'index.html にマニフェストの指定がありません');
  const manifest = JSON.parse(readFileSync(join(DOCS, match[1]), 'utf8'));
  assert.equal(manifest.start_url, './', 'start_url は相対パスで、?sample=1 を付けない');
  for (const icon of manifest.icons) checkIcon(icon.src, icon.sizes);
  for (const size of ['192x192', '512x512']) {
    assert.ok(manifest.icons.some((icon) => icon.sizes === size && icon.purpose === 'any'), `${size} のアイコンがありません`);
  }
});
