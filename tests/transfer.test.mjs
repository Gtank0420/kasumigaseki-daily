// 既読データのエクスポートとインポート (docs/assets/transfer.js) のテスト。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXPORT_APP, FORMAT_VERSION, ImportError, buildExport, exportFileName, mergeReads, parseImport } from '../docs/assets/transfer.js';

const now = new Date('2026-11-30T12:05:00Z'); // 日本時間 21:05

test('エクスポートは設計書の形にする。readAt が読めない既読は書き出さない', () => {
  const data = buildExport({
    '2026-11-30-01': { readAt: '2026-11-30T07:42:10+09:00' },
    '2026-11-30-02': { readAt: 'こわれた値' },
    '2026-11-30-03': null,
  }, now);
  assert.deepEqual(data, {
    app: EXPORT_APP,
    format_version: FORMAT_VERSION,
    exported_at: '2026-11-30T21:05:00+09:00',
    reads: { '2026-11-30-01': { readAt: '2026-11-30T07:42:10+09:00' } },
  });
});

test('ファイル名に日本時間の日付を入れ、サンプルの既読は名前で区別する', () => {
  assert.equal(exportFileName(new Date('2026-11-30T15:30:00Z')), 'kasumigaseki-daily-reads-2026-12-01.json');
  assert.equal(exportFileName(now, true), 'kasumigaseki-daily-sample-reads-2026-11-30.json');
});

test('書き出したファイルをそのまま読み込める', () => {
  const reads = { '2026-11-30-01': { readAt: '2026-11-30T07:42:10+09:00' } };
  const parsed = parseImport(JSON.stringify(buildExport(reads, now)));
  assert.deepEqual(parsed, { reads, skipped: 0, exportedAt: '2026-11-30T21:05:00+09:00' });
});

test('形式が正しくない既読は読み飛ばして数える', () => {
  const parsed = parseImport(JSON.stringify({
    app: EXPORT_APP,
    format_version: 1,
    reads: {
      '2026-11-30-01': { readAt: '2026-11-30T07:42:10+09:00' },
      'abc': { readAt: '2026-11-30T07:42:10+09:00' },
      '2026-11-30-02': { readAt: 123 },
      '2026-11-30-03': 'x',
    },
  }));
  assert.deepEqual(Object.keys(parsed.reads), ['2026-11-30-01']);
  assert.equal(parsed.skipped, 3);
  assert.equal(parsed.exportedAt, null);
});

test('読み込めないファイルはエラーにする', () => {
  const bad = (value) => () => parseImport(typeof value === 'string' ? value : JSON.stringify(value));
  assert.throws(bad('{'), (err) => err instanceof ImportError && /JSON/.test(err.message));
  assert.throws(bad([]), /このアプリで書き出したファイルではない/);
  assert.throws(bad({ app: 'other-app', format_version: 1, reads: {} }), /このアプリで書き出したファイルではない/);
  assert.throws(bad({ app: EXPORT_APP, reads: {} }), /format_version/);
  assert.throws(bad({ app: EXPORT_APP, format_version: '1', reads: {} }), /format_version/);
  assert.throws(bad({ app: EXPORT_APP, format_version: FORMAT_VERSION + 1, reads: {} }), /新しい版/);
  assert.throws(bad({ app: EXPORT_APP, format_version: 1 }), /reads/);
  assert.throws(bad({ app: EXPORT_APP, format_version: 1, reads: [] }), /reads/);
});

test('マージは足すだけで、同じ ID は readAt の早いほうを残す', () => {
  const current = {
    a: { readAt: '2026-11-30T08:00:00+09:00' },
    b: { readAt: '2026-11-30T08:00:00+09:00' },
    c: { readAt: '2026-11-30T08:00:00+09:00' },
    keep: { readAt: '2026-11-29T08:00:00+09:00' },
  };
  const incoming = {
    a: { readAt: '2026-11-30T07:00:00+09:00' }, // 早い → 直す
    b: { readAt: '2026-11-30T09:00:00+09:00' }, // 遅い → そのまま
    c: { readAt: '2026-11-29T23:00:00Z' }, // 日本時間 08:00 と同じ時刻 → そのまま
    d: { readAt: '2026-11-30T10:00:00+09:00' }, // 新しい
  };
  const r = mergeReads(current, incoming);
  assert.deepEqual(r.reads, {
    a: { readAt: '2026-11-30T07:00:00+09:00' },
    b: { readAt: '2026-11-30T08:00:00+09:00' },
    c: { readAt: '2026-11-30T08:00:00+09:00' },
    keep: { readAt: '2026-11-29T08:00:00+09:00' },
    d: { readAt: '2026-11-30T10:00:00+09:00' },
  });
  assert.deepEqual([r.added, r.updated, r.unchanged], [1, 1, 2]);
  assert.equal(current.a.readAt, '2026-11-30T08:00:00+09:00', '元の既読データは書き換えない');
});

test('今の既読の readAt が読めなければ、読み込んだ値で置き換える', () => {
  const r = mergeReads({ a: { readAt: 'x' } }, { a: { readAt: '2026-11-30T07:00:00+09:00' } });
  assert.deepEqual(r.reads, { a: { readAt: '2026-11-30T07:00:00+09:00' } });
  assert.equal(r.added, 1);
});
