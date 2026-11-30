// 日付の計算 (docs/assets/dates.js) のうち、クイズのセット ID に使う週番号のテスト。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isoWeekId, weekdayFromMonday } from '../docs/assets/dates.js';

test('weekdayFromMonday は月曜を 0、日曜を 6 にする', () => {
  assert.equal(weekdayFromMonday('2026-11-30'), 0); // 月曜
  assert.equal(weekdayFromMonday('2026-12-04'), 4); // 金曜
  assert.equal(weekdayFromMonday('2026-12-06'), 6); // 日曜
});

test('isoWeekId は月曜から日曜までを同じ週にする', () => {
  assert.equal(isoWeekId('2026-11-23'), '2026-W48');
  assert.equal(isoWeekId('2026-11-29'), '2026-W48');
  assert.equal(isoWeekId('2026-11-30'), '2026-W49');
  assert.equal(isoWeekId('2026-12-06'), '2026-W49');
});

test('isoWeekId は年の境目の週に ISO 8601 の年を使う', () => {
  // 2026年は木曜に始まるので53週ある。2027-01-01 (金) を含む週は 2026-W53
  assert.equal(isoWeekId('2026-12-28'), '2026-W53');
  assert.equal(isoWeekId('2027-01-01'), '2026-W53');
  assert.equal(isoWeekId('2027-01-03'), '2026-W53');
  assert.equal(isoWeekId('2027-01-04'), '2027-W01');
  // 2025-12-29 (月) の週は木曜が 2026-01-01 なので 2026-W01
  assert.equal(isoWeekId('2025-12-29'), '2026-W01');
  assert.equal(isoWeekId('2026-01-01'), '2026-W01');
  // うるう年の年末
  assert.equal(isoWeekId('2020-12-31'), '2020-W53');
  assert.equal(isoWeekId('2021-01-03'), '2020-W53');
  assert.equal(isoWeekId('2024-12-30'), '2025-W01');
});
