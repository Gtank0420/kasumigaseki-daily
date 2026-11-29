// 既読の同期の反映の規則 (docs/assets/sync-merge.js) のテスト。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyRemote, changesBetween, chunkPending, recordChanges, removeSent, seedPending } from '../docs/assets/sync-merge.js';

const ID = '2026-11-30-01';
const T7 = '2026-11-30T07:00:00+09:00';
const T8 = '2026-11-30T08:00:00+09:00';
const T9 = '2026-11-30T09:00:00+09:00';

test('送っていない変更がない記事は Firestore に合わせる', () => {
  // Firestore で既読 → 端末も既読にする
  let r = applyRemote({}, {}, [{ id: ID, readAt: T8, changedAt: T8 }]);
  assert.deepEqual(r.reads, { [ID]: { readAt: T8 } });
  assert.equal(r.changed, true);

  // Firestore で取り消し → 端末も外す
  r = applyRemote({ [ID]: { readAt: T7 } }, {}, [{ id: ID, readAt: null, changedAt: T9 }]);
  assert.deepEqual(r.reads, {});
  assert.equal(r.changed, true);

  // ほかの端末で取り消してから読み直した (遅い readAt) → 遅いほうに合わせる
  r = applyRemote({ [ID]: { readAt: T7 } }, {}, [{ id: ID, readAt: T9, changedAt: T9 }]);
  assert.deepEqual(r.reads, { [ID]: { readAt: T9 } });

  // 同じ値なら変わらない
  r = applyRemote({ [ID]: { readAt: T8 } }, {}, [{ id: ID, readAt: T8, changedAt: T8 }]);
  assert.equal(r.changed, false);
});

test('両方とも既読なら、読んだ日時の早いほうを残す', () => {
  // Firestore のほうが早い → Firestore に合わせ、pending を消す
  let r = applyRemote({ [ID]: { readAt: T8 } }, { [ID]: { readAt: T8, changedAt: T8 } }, [{ id: ID, readAt: T7, changedAt: T7 }]);
  assert.deepEqual(r.reads, { [ID]: { readAt: T7 } });
  assert.deepEqual(r.pending, {});

  // 同じ → pending を消す (送らなくてよい)
  r = applyRemote({ [ID]: { readAt: T8 } }, { [ID]: { readAt: T8, changedAt: T8 } }, [{ id: ID, readAt: T8, changedAt: T8 }]);
  assert.deepEqual(r.pending, {});
  assert.equal(r.changed, false);

  // 端末のほうが早い → 端末を残し、pending も残す (早い日時を送る)
  r = applyRemote({ [ID]: { readAt: T7 } }, { [ID]: { readAt: T7, changedAt: T7 } }, [{ id: ID, readAt: T9, changedAt: T9 }]);
  assert.deepEqual(r.reads, { [ID]: { readAt: T7 } });
  assert.deepEqual(r.pending, { [ID]: { readAt: T7, changedAt: T7 } });
});

test('両方とも未読なら pending を消す', () => {
  const r = applyRemote({}, { [ID]: { readAt: null, changedAt: T8 } }, [{ id: ID, readAt: null, changedAt: T7 }]);
  assert.deepEqual(r.pending, {});
  assert.equal(r.changed, false);
});

test('片方だけ既読なら、付け外しした日時の新しいほうを残す', () => {
  // 端末で取り消した (9時) あとの Firestore の既読 (8時) → 端末の取り消しを残す
  let r = applyRemote({}, { [ID]: { readAt: null, changedAt: T9 } }, [{ id: ID, readAt: T8, changedAt: T8 }]);
  assert.deepEqual(r.reads, {});
  assert.deepEqual(r.pending, { [ID]: { readAt: null, changedAt: T9 } });

  // ほかの端末で取り消した (9時) → 端末の既読 (7時) を外す
  r = applyRemote({ [ID]: { readAt: T7 } }, { [ID]: { readAt: T7, changedAt: T7 } }, [{ id: ID, readAt: null, changedAt: T9 }]);
  assert.deepEqual(r.reads, {});
  assert.deepEqual(r.pending, {});
  assert.equal(r.changed, true);

  // 同じ日時なら Firestore に合わせる
  r = applyRemote({ [ID]: { readAt: T8 } }, { [ID]: { readAt: T8, changedAt: T8 } }, [{ id: ID, readAt: null, changedAt: T8 }]);
  assert.deepEqual(r.reads, {});

  // Firestore の日時が読めなければ端末を残す
  r = applyRemote({ [ID]: { readAt: T8 } }, { [ID]: { readAt: T8, changedAt: T8 } }, [{ id: ID, readAt: null, changedAt: 'こわれた値' }]);
  assert.deepEqual(r.reads, { [ID]: { readAt: T8 } });
});

test('記事 ID の形でない文書は読み飛ばす', () => {
  const r = applyRemote({}, {}, [{ id: 'foo', readAt: T8, changedAt: T8 }, null]);
  assert.deepEqual(r.reads, {});
  assert.equal(r.changed, false);
});

test('最初のログインでは端末の既読をすべて積み、changedAt に readAt を入れる', () => {
  const pending = seedPending(
    { [ID]: { readAt: T7 }, '2026-11-30-02': { readAt: 'こわれた値' }, '2026-11-30-03': { readAt: T8 } },
    { '2026-11-30-03': { readAt: null, changedAt: T9 } },
  );
  assert.deepEqual(pending, {
    [ID]: { readAt: T7, changedAt: T7 },
    '2026-11-30-03': { readAt: null, changedAt: T9 },
  });
});

test('最初のログインのあと、Firestore と同じか遅い既読は送らない', () => {
  const reads = { [ID]: { readAt: T7 }, '2026-11-30-02': { readAt: T8 }, '2026-11-30-03': { readAt: T8 } };
  const pending = seedPending(reads);
  const r = applyRemote(reads, pending, [
    { id: ID, readAt: T7, changedAt: T7 }, // 同じ → 送らない
    { id: '2026-11-30-02', readAt: T7, changedAt: T7 }, // Firestore のほうが早い → 合わせて送らない
    { id: '2026-11-30-04', readAt: T9, changedAt: T9 }, // 端末にない → 取り込む
  ]);
  assert.deepEqual(r.pending, { '2026-11-30-03': { readAt: T8, changedAt: T8 } });
  assert.deepEqual(r.reads, {
    [ID]: { readAt: T7 },
    '2026-11-30-02': { readAt: T7 },
    '2026-11-30-03': { readAt: T8 },
    '2026-11-30-04': { readAt: T9 },
  });
});

test('既読の状態が変わった記事だけを変更として取り出す', () => {
  assert.deepEqual(
    changesBetween(
      { [ID]: { readAt: T7 }, '2026-11-30-02': { readAt: T8 }, '2026-11-30-03': { readAt: T8 } },
      { [ID]: { readAt: T7 }, '2026-11-30-03': { readAt: T7 }, '2026-11-30-04': { readAt: T9 } },
    ),
    { '2026-11-30-02': null, '2026-11-30-03': T7, '2026-11-30-04': T9 },
  );
});

test('変更を積むと、同じ記事の前の変更を置き換える', () => {
  let pending = recordChanges({}, { [ID]: T7 }, T7);
  pending = recordChanges(pending, { [ID]: null, foo: T8 }, T9);
  assert.deepEqual(pending, { [ID]: { readAt: null, changedAt: T9 } });
});

test('送り終えた変更を消す。送っている間に操作された記事は残す', () => {
  const sent = { [ID]: { readAt: T7, changedAt: T7 }, '2026-11-30-02': { readAt: T8, changedAt: T8 } };
  const pending = { ...sent, '2026-11-30-02': { readAt: null, changedAt: T9 }, '2026-11-30-03': { readAt: T9, changedAt: T9 } };
  assert.deepEqual(removeSent(pending, sent), {
    '2026-11-30-02': { readAt: null, changedAt: T9 },
    '2026-11-30-03': { readAt: T9, changedAt: T9 },
  });
});

test('pending を500件ずつに分ける', () => {
  const pending = {};
  for (let i = 0; i < 1201; i += 1) pending[`2026-01-01-${String(i).padStart(2, '0')}`] = { readAt: null, changedAt: T7 };
  assert.deepEqual(chunkPending(pending).map((c) => Object.keys(c).length), [500, 500, 201]);
  assert.deepEqual(chunkPending({}), []);
});
