// 既読の同期で使う Firebase の REST API の呼び出し (docs/assets/sync-api.js) のテスト。
// 偽の fetch を渡し、送る内容と、受け取った値の読み方を確かめる。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SyncError, createSyncApi } from '../docs/assets/sync-api.js';

const DOCS = 'projects/kd-test/databases/(default)/documents';

/** 呼ばれた内容を記録し、決めておいた応答を順に返す偽の fetch */
function fakeFetch(...responses) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init, body: init?.body && init.headers?.['Content-Type'] === 'application/json' ? JSON.parse(init.body) : init?.body });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return { ok: next.status >= 200 && next.status < 300, status: next.status, json: async () => next.body };
  };
  fn.calls = calls;
  return fn;
}

const api = (fetch) => createSyncApi({ apiKey: 'KEY', projectId: 'kd-test', fetch, now: () => 1_000_000 });

test('ログインはメールアドレスとパスワードを送り、トークンと期限を返す', async () => {
  const fetch = fakeFetch({ status: 200, body: { localId: 'u1', email: 'me@example.com', idToken: 'ID', refreshToken: 'RT', expiresIn: '3600' } });
  const result = await api(fetch).signIn('me@example.com', 'pw');
  assert.deepEqual(result, { uid: 'u1', email: 'me@example.com', idToken: 'ID', refreshToken: 'RT', expiresAt: 1_000_000 + 3_600_000 });
  assert.equal(fetch.calls[0].url, 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=KEY');
  assert.deepEqual(fetch.calls[0].body, { email: 'me@example.com', password: 'pw', returnSecureToken: true });
});

test('ログインに失敗したら、理由に合った SyncError を投げる', async () => {
  const wrong = fakeFetch({ status: 400, body: { error: { code: 400, message: 'INVALID_LOGIN_CREDENTIALS' } } });
  await assert.rejects(api(wrong).signIn('me@example.com', 'x'), (err) => err instanceof SyncError && err.code === 'login');

  const many = fakeFetch({ status: 400, body: { error: { message: 'TOO_MANY_ATTEMPTS_TRY_LATER : Access temporarily disabled' } } });
  await assert.rejects(api(many).signIn('me@example.com', 'x'), (err) => err.code === 'quota');

  const offline = fakeFetch(new TypeError('Failed to fetch'));
  await assert.rejects(api(offline).signIn('me@example.com', 'x'), (err) => err.code === 'network');
});

test('ID トークンの取り直しはフォームの形で送り、使えないトークンは relogin にする', async () => {
  const fetch = fakeFetch({ status: 200, body: { id_token: 'ID2', refresh_token: 'RT2', expires_in: '3600', user_id: 'u1' } });
  assert.deepEqual(await api(fetch).refresh('RT'), { uid: 'u1', idToken: 'ID2', refreshToken: 'RT2', expiresAt: 1_000_000 + 3_600_000 });
  assert.equal(fetch.calls[0].url, 'https://securetoken.googleapis.com/v1/token?key=KEY');
  assert.equal(fetch.calls[0].body, 'grant_type=refresh_token&refresh_token=RT');

  const bad = fakeFetch({ status: 400, body: { error: { message: 'INVALID_REFRESH_TOKEN' } } });
  await assert.rejects(api(bad).refresh('RT'), (err) => err.code === 'relogin');
});

test('取り込みは updatedAt と文書名の順に並べ、cursor より後から受け取る', async () => {
  const name1 = `${DOCS}/users/u1/reads/2026-11-30-01`;
  const name2 = `${DOCS}/users/u1/reads/2026-11-30-02`;
  const fetch = fakeFetch(
    { status: 200, body: [
      { document: { name: name1, fields: { readAt: { stringValue: '2026-11-30T07:00:00+09:00' }, changedAt: { stringValue: '2026-11-30T07:00:00+09:00' }, updatedAt: { timestampValue: '2026-11-29T22:00:00.123456Z' } } } },
      { document: { name: name2, fields: { readAt: { nullValue: null }, changedAt: { stringValue: '2026-11-30T08:00:00+09:00' }, updatedAt: { timestampValue: '2026-11-29T23:00:00Z' } } } },
    ] },
    { status: 200, body: [{ readTime: '2026-11-30T00:00:00Z' }] },
  );
  const first = await api(fetch).pull({ uid: 'u1', idToken: 'ID', limit: 2 });
  assert.deepEqual(first.docs, [
    { id: '2026-11-30-01', readAt: '2026-11-30T07:00:00+09:00', changedAt: '2026-11-30T07:00:00+09:00' },
    { id: '2026-11-30-02', readAt: null, changedAt: '2026-11-30T08:00:00+09:00' },
  ]);
  assert.deepEqual(first.cursor, { updatedAt: '2026-11-29T23:00:00Z', name: name2 });
  assert.equal(first.done, false);

  const call = fetch.calls[0];
  assert.equal(call.url, `https://firestore.googleapis.com/v1/${DOCS}/users/u1:runQuery`);
  assert.equal(call.init.headers.Authorization, 'Bearer ID');
  assert.deepEqual(call.body.structuredQuery.orderBy.map((o) => o.field.fieldPath), ['updatedAt', '__name__']);
  assert.equal(call.body.structuredQuery.startAt, undefined);
  assert.equal(call.body.structuredQuery.limit, 2);

  // 2回目は前回の最後の文書より後から。文書がなければ cursor は変えず、終わりとする
  const second = await api(fetch).pull({ uid: 'u1', idToken: 'ID', cursor: first.cursor, limit: 2 });
  assert.deepEqual(fetch.calls[1].body.structuredQuery.startAt, {
    values: [{ timestampValue: '2026-11-29T23:00:00Z' }, { referenceValue: name2 }],
    before: false,
  });
  assert.deepEqual(second, { docs: [], cursor: first.cursor, done: true });
});

test('送信は記事ごとに文書を書き、updatedAt にサーバーの時刻を入れる', async () => {
  const fetch = fakeFetch({ status: 200, body: { writeResults: [] } });
  await api(fetch).push({ uid: 'u1', idToken: 'ID', entries: {
    '2026-11-30-01': { readAt: '2026-11-30T07:00:00+09:00', changedAt: '2026-11-30T07:00:00+09:00' },
    '2026-11-30-02': { readAt: null, changedAt: '2026-11-30T08:00:00+09:00' },
  } });
  const call = fetch.calls[0];
  assert.equal(call.url, `https://firestore.googleapis.com/v1/${DOCS}:commit`);
  assert.deepEqual(call.body.writes, [
    {
      update: { name: `${DOCS}/users/u1/reads/2026-11-30-01`, fields: { readAt: { stringValue: '2026-11-30T07:00:00+09:00' }, changedAt: { stringValue: '2026-11-30T07:00:00+09:00' } } },
      updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
    },
    {
      update: { name: `${DOCS}/users/u1/reads/2026-11-30-02`, fields: { readAt: { nullValue: null }, changedAt: { stringValue: '2026-11-30T08:00:00+09:00' } } },
      updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
    },
  ]);
});

test('送る変更がなければ呼ばない', async () => {
  const fetch = fakeFetch();
  await api(fetch).push({ uid: 'u1', idToken: 'ID', entries: {} });
  assert.equal(fetch.calls.length, 0);
});

test('Firestore のエラーを種類ごとに分ける', async () => {
  const cases = [
    [{ status: 401, body: { error: { status: 'UNAUTHENTICATED' } } }, 'relogin'],
    [{ status: 403, body: [{ error: { status: 'PERMISSION_DENIED', message: 'Missing or insufficient permissions.' } }] }, 'denied'],
    [{ status: 429, body: { error: { status: 'RESOURCE_EXHAUSTED' } } }, 'quota'],
    [{ status: 500, body: null }, 'server'],
  ];
  for (const [response, code] of cases) {
    await assert.rejects(api(fakeFetch(response)).pull({ uid: 'u1', idToken: 'ID' }), (err) => err.code === code);
  }
});
