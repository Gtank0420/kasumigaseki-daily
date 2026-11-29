// 既読の同期の流れ (docs/assets/sync-engine.js) のテスト。
// 偽の Firebase (ログイン、トークンの取り直し、Firestore の runQuery と commit) を fetch として渡し、
// 2台の端末の間で既読が行き来するかを確かめる。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSyncApi } from '../docs/assets/sync-api.js';
import { AUTH_KEY, STATE_KEY, createSyncEngine } from '../docs/assets/sync-engine.js';
import { changesBetween } from '../docs/assets/sync-merge.js';

const DOCS = 'projects/kd-test/databases/(default)/documents';

/** 偽の Firebase。commit 1回ごとにサーバーの時刻を1秒進め、同じ commit の文書には同じ時刻を入れる */
function fakeFirebase() {
  const docs = new Map();
  const revoked = new Set();
  let serverSeconds = 0;
  const server = { docs, revoked, online: true, commits: 0 };
  const res = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

  server.fetch = async (url, init) => {
    if (!server.online) throw new TypeError('Failed to fetch');
    if (url.includes('accounts:signInWithPassword')) {
      const { email, password } = JSON.parse(init.body);
      if (email !== 'me@example.com' || password !== 'pw') return res(400, { error: { message: 'INVALID_LOGIN_CREDENTIALS' } });
      return res(200, { localId: 'u1', email, idToken: 'id-u1', refreshToken: 'rt-u1', expiresIn: '3600' });
    }
    if (url.includes('securetoken.googleapis.com')) {
      const rt = new URLSearchParams(init.body).get('refresh_token');
      if (revoked.has(rt)) return res(400, { error: { message: 'TOKEN_EXPIRED' } });
      return res(200, { id_token: 'id-u1', refresh_token: rt, expires_in: '3600', user_id: 'u1' });
    }
    if (init.headers.Authorization !== 'Bearer id-u1') return res(401, { error: { status: 'UNAUTHENTICATED' } });
    const body = JSON.parse(init.body);
    if (url.endsWith(':runQuery')) {
      const q = body.structuredQuery;
      const prefix = `${DOCS}/users/u1/reads/`;
      let list = [...docs.entries()]
        .filter(([name]) => name.startsWith(prefix))
        .map(([name, d]) => ({ name, ...d }))
        .sort((a, b) => (a.updatedAt === b.updatedAt ? (a.name < b.name ? -1 : 1) : a.updatedAt < b.updatedAt ? -1 : 1));
      if (q.startAt) {
        const [{ timestampValue: ts }, { referenceValue: after }] = q.startAt.values;
        list = list.filter((d) => d.updatedAt > ts || (d.updatedAt === ts && d.name > after));
      }
      list = list.slice(0, q.limit);
      if (list.length === 0) return res(200, [{ readTime: 'x' }]);
      return res(200, list.map((d) => ({ document: { name: d.name, fields: { ...d.fields, updatedAt: { timestampValue: d.updatedAt } } } })));
    }
    if (url.endsWith(':commit')) {
      serverSeconds += 1;
      server.commits += 1;
      const ts = new Date(Date.UTC(2026, 10, 29, 22, 0, serverSeconds)).toISOString();
      for (const w of body.writes) {
        assert.deepEqual(w.updateTransforms, [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }]);
        docs.set(w.update.name, { fields: w.update.fields, updatedAt: ts });
      }
      return res(200, { writeResults: [] });
    }
    return res(404, null);
  };

  /** Firestore にある既読 { 記事ID: readAt } (取り消した記事は入れない) */
  server.reads = () => Object.fromEntries([...docs.entries()]
    .filter(([, d]) => d.fields.readAt.stringValue)
    .map(([name, d]) => [name.split('/').pop(), d.fields.readAt.stringValue]));
  return server;
}

/** 端末の時計。changedAt の前後を決めるため、テストの中で進める */
const clock = { ms: Date.UTC(2026, 10, 29, 22, 0, 0) };
const tick = (minutes = 1) => {
  clock.ms += minutes * 60_000;
};
const nowIso = () => {
  const d = new Date(clock.ms + 9 * 3600_000);
  return `${d.toISOString().slice(0, 19)}+09:00`;
};

/** 端末1台分: localStorage の代わり、既読データ、同期の流れ */
function device(server) {
  const map = new Map();
  const dev = {
    reads: {},
    remoteChanges: 0,
    storage: { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) },
  };
  dev.engine = createSyncEngine({
    api: createSyncApi({ apiKey: 'KEY', projectId: 'kd-test', fetch: server.fetch, now: () => clock.ms }),
    storage: dev.storage,
    loadReads: () => ({ ...dev.reads }),
    saveReads: (reads) => {
      dev.reads = { ...reads };
    },
    onRemote: () => {
      dev.remoteChanges += 1;
    },
    now: () => new Date(clock.ms),
  });
  /** 画面で既読を付け外ししたときと同じく、既読データを変えて変更を積む */
  const change = (next) => {
    const before = dev.reads;
    dev.reads = next;
    dev.engine.record(changesBetween(before, next));
  };
  dev.mark = (id) => {
    if (!dev.reads[id]) change({ ...dev.reads, [id]: { readAt: nowIso() } });
  };
  dev.unmark = (id) => {
    const next = { ...dev.reads };
    delete next[id];
    change(next);
  };
  dev.ids = () => Object.keys(dev.reads).sort();
  dev.state = () => JSON.parse(dev.storage.getItem(STATE_KEY) ?? 'null');
  return dev;
}

test('ログインすると、端末の既読を送り、Firestore の既読を取り込む', async () => {
  const server = fakeFirebase();
  const pc = device(server);
  const phone = device(server);

  pc.mark('2026-11-30-01');
  tick();
  pc.mark('2026-11-30-02');
  tick();
  phone.mark('2026-11-30-03');

  await pc.engine.login('me@example.com', 'pw');
  assert.deepEqual(Object.keys(server.reads()).sort(), ['2026-11-30-01', '2026-11-30-02']);
  assert.equal(pc.engine.status().pendingCount, 0);
  assert.ok(pc.engine.status().lastSyncedAt);

  await phone.engine.login('me@example.com', 'pw');
  assert.deepEqual(phone.ids(), ['2026-11-30-01', '2026-11-30-02', '2026-11-30-03']);
  assert.equal(phone.remoteChanges, 1);

  await pc.engine.sync();
  assert.deepEqual(pc.ids(), ['2026-11-30-01', '2026-11-30-02', '2026-11-30-03']);
  // 読んだ日時も同じになる
  assert.deepEqual(pc.reads, phone.reads);
});

test('取り消しもほかの端末に届き、別々の記事の既読は両方残る', async () => {
  const server = fakeFirebase();
  const pc = device(server);
  const phone = device(server);
  pc.mark('2026-11-30-01');
  await pc.engine.login('me@example.com', 'pw');
  await phone.engine.login('me@example.com', 'pw');
  assert.deepEqual(phone.ids(), ['2026-11-30-01']);

  // スマホで取り消す → PC でも取り消される
  tick();
  phone.unmark('2026-11-30-01');
  await phone.engine.sync();
  await pc.engine.sync();
  assert.deepEqual(pc.ids(), []);

  // 2台が同期せずに別々の記事を既読にしてから同期する → 両方残る
  tick();
  pc.mark('2026-11-30-02');
  phone.mark('2026-11-30-03');
  await pc.engine.sync();
  await phone.engine.sync();
  await pc.engine.sync();
  assert.deepEqual(pc.ids(), ['2026-11-30-02', '2026-11-30-03']);
  assert.deepEqual(phone.ids(), ['2026-11-30-02', '2026-11-30-03']);
});

test('同じ記事を2台で操作したら、あとから付け外ししたほうが残る', async () => {
  const server = fakeFirebase();
  const pc = device(server);
  const phone = device(server);
  pc.mark('2026-11-30-01');
  await pc.engine.login('me@example.com', 'pw');
  await phone.engine.login('me@example.com', 'pw');

  // PC で取り消したあと、スマホは取り込む前に別の記事を読む → PC の取り消しもスマホの既読も両方に届く
  tick();
  pc.unmark('2026-11-30-01');
  tick();
  phone.mark('2026-11-30-02');
  await phone.engine.sync();
  await pc.engine.sync();
  await phone.engine.sync();
  assert.deepEqual(pc.ids(), ['2026-11-30-02']);
  assert.deepEqual(phone.ids(), ['2026-11-30-02']);

  // スマホで取り消してから、同期する前に PC で読み直す → PC の既読 (あと) が残る
  tick();
  phone.unmark('2026-11-30-02');
  tick();
  pc.unmark('2026-11-30-02');
  tick();
  pc.mark('2026-11-30-02');
  await phone.engine.sync();
  await pc.engine.sync();
  await phone.engine.sync();
  assert.deepEqual(pc.ids(), ['2026-11-30-02']);
  assert.deepEqual(phone.ids(), ['2026-11-30-02']);
});

test('通信できない間の変更は残し、通信が戻ってから送る', async () => {
  const server = fakeFirebase();
  const pc = device(server);
  const phone = device(server);
  await pc.engine.login('me@example.com', 'pw');
  await phone.engine.login('me@example.com', 'pw');

  server.online = false;
  pc.mark('2026-11-30-01');
  await pc.engine.sync();
  assert.equal(pc.engine.status().error?.code, 'network');
  assert.equal(pc.engine.status().pendingCount, 1);
  assert.deepEqual(pc.ids(), ['2026-11-30-01']);

  server.online = true;
  await pc.engine.sync();
  assert.equal(pc.engine.status().error, null);
  assert.equal(pc.engine.status().pendingCount, 0);
  await phone.engine.sync();
  assert.deepEqual(phone.ids(), ['2026-11-30-01']);
});

test('500件を超える既読も、同じ時刻の文書を取りこぼさずに取り込む', async () => {
  const server = fakeFirebase();
  const pc = device(server);
  const phone = device(server);
  const many = {};
  for (let i = 1; i <= 620; i += 1) {
    const day = String(1 + Math.floor((i - 1) / 99)).padStart(2, '0');
    const nn = String(1 + ((i - 1) % 99)).padStart(2, '0');
    many[`2026-11-${day}-${nn}`] = { readAt: '2026-11-30T07:00:00+09:00' };
  }
  pc.reads = many;
  await pc.engine.login('me@example.com', 'pw');
  assert.equal(server.commits, 2); // 500件と120件
  assert.equal(Object.keys(server.reads()).length, 620);

  await phone.engine.login('me@example.com', 'pw');
  assert.equal(phone.ids().length, 620);
  // 取り込んだ位置は最後の文書にある
  assert.match(phone.state().cursor.name, /reads\/2026-11-07-26$/);
});

test('リフレッシュトークンが使えなくなったら、変更を残してもう一度ログインしてもらう', async () => {
  const server = fakeFirebase();
  const pc = device(server);
  await pc.engine.login('me@example.com', 'pw');

  server.revoked.add('rt-u1');
  tick(120); // ID トークンの期限 (1時間) を過ぎる
  pc.mark('2026-11-30-01');
  await pc.engine.sync();
  const status = pc.engine.status();
  assert.equal(status.error?.code, 'relogin');
  assert.equal(status.loggedIn, false);
  assert.equal(status.needsLogin, true);
  assert.equal(status.email, 'me@example.com');
  assert.equal(status.pendingCount, 1);

  // ログインし直すと、残した変更を送る
  server.revoked.clear();
  await pc.engine.login('me@example.com', 'pw');
  assert.equal(pc.engine.status().pendingCount, 0);
  assert.deepEqual(Object.keys(server.reads()), ['2026-11-30-01']);
});

test('パスワードが違えばログインせず、何も保存しない', async () => {
  const server = fakeFirebase();
  const pc = device(server);
  await assert.rejects(pc.engine.login('me@example.com', 'wrong'), (err) => err.code === 'login');
  assert.equal(pc.storage.getItem(AUTH_KEY), null);
  assert.equal(pc.engine.status().loggedIn, false);
});

test('ログアウトすると同期の情報を消し、既読は残す。ログアウト前に始めた同期は状態を書き戻さない', async () => {
  const server = fakeFirebase();
  const pc = device(server);
  pc.mark('2026-11-30-01');
  await pc.engine.login('me@example.com', 'pw');

  pc.mark('2026-11-30-02');
  const running = pc.engine.sync();
  pc.engine.logout();
  await running;
  assert.equal(pc.storage.getItem(AUTH_KEY), null);
  assert.equal(pc.storage.getItem(STATE_KEY), null);
  assert.deepEqual(pc.ids(), ['2026-11-30-01', '2026-11-30-02']);

  // ログアウトしている間の変更は積まない
  pc.mark('2026-11-30-03');
  assert.equal(pc.storage.getItem(STATE_KEY), null);
});
