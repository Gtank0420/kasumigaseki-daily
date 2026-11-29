// 既読の同期の流れ (ログイン、取り込み、送信、ログアウト) 。手順は design/architecture.md の「既読の同期 (Firebase)」に従う。
// REST API (sync-api.js の createSyncApi の戻り値) と保存先 (localStorage と同じ形) を引数で受け取るので、
// Node.js のテストで偽の Firestore と保存先を渡して、2台の端末のやり取りを確かめられる。
// 同期するタイミング (待ち時間、画面に戻ったとき) は sync.js が受け持つ。
import { jstIsoString } from './dates.js';
import { PAGE_SIZE, SyncError } from './sync-api.js';
import { applyRemote, chunkPending, recordChanges, removeSent, seedPending } from './sync-merge.js';

/** ログインの情報: { email, uid, refreshToken } 。refreshToken が null なら、もう一度ログインが要る */
export const AUTH_KEY = 'kd:v1:sync:auth';

/** 同期の状態: { uid, pending, cursor, lastSyncedAt } */
export const STATE_KEY = 'kd:v1:sync:state';

function isPlainObject(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

function emptyState(uid) {
  return { uid, pending: {}, cursor: null, lastSyncedAt: null };
}

/**
 * 同期の流れを作る。
 *   api: createSyncApi の戻り値
 *   storage: getItem、setItem、removeItem を持つもの (localStorage)
 *   loadReads: 端末の既読データを読む関数
 *   saveReads: 取り込んだ既読データを書く関数 (変更の通知を出さないもの)
 *   onStatus: 状態が変わったら呼ぶ関数 (status を受け取る)
 *   onRemote: 取り込みで端末の既読が変わったら呼ぶ関数
 *   now: 今の時刻 (Date) を返す関数
 */
export function createSyncEngine({ api, storage, loadReads, saveReads, onStatus = () => {}, onRemote = () => {}, now = () => new Date() }) {
  /** ID トークン。1時間で切れるのでメモリにだけ置く */
  let token = null;
  /** 実行中の同期 (Promise) 。同期している間に頼まれたら、終わってからもう一度同期する */
  let running = null;
  let again = false;
  let lastAttemptAt = 0;
  /** 最後の同期の失敗 (SyncError) 。成功したら null に戻す */
  let lastError = null;
  /** ログアウトするたびに増やす。ログアウトの前に始めた同期が、状態を書き戻さないようにするため */
  let epoch = 0;

  function readJson(key) {
    try {
      const value = JSON.parse(storage.getItem(key) ?? 'null');
      return isPlainObject(value) ? value : null;
    } catch {
      return null;
    }
  }

  function writeJson(key, value) {
    try {
      if (value == null) storage.removeItem(key);
      else storage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      console.warn('同期の情報を保存できませんでした', err);
      return false;
    }
  }

  function loadAuth() {
    const auth = readJson(AUTH_KEY);
    return auth && typeof auth.uid === 'string' ? auth : null;
  }

  /** 同期の状態を読む。別のアカウントの状態なら null */
  function loadState(uid) {
    const s = readJson(STATE_KEY);
    if (!s || s.uid !== uid) return null;
    const cursor = isPlainObject(s.cursor) && typeof s.cursor.updatedAt === 'string' && typeof s.cursor.name === 'string' ? s.cursor : null;
    return {
      uid,
      pending: isPlainObject(s.pending) ? s.pending : {},
      cursor,
      lastSyncedAt: typeof s.lastSyncedAt === 'string' ? s.lastSyncedAt : null,
    };
  }

  /** 設定画面に出す状態。{ loggedIn, needsLogin, email, syncing, lastSyncedAt, pendingCount, error } */
  function status() {
    const auth = loadAuth();
    const state = auth ? loadState(auth.uid) : null;
    return {
      loggedIn: Boolean(auth?.refreshToken),
      needsLogin: Boolean(auth && !auth.refreshToken),
      email: auth?.email ?? null,
      syncing: running != null,
      lastSyncedAt: state?.lastSyncedAt ?? null,
      pendingCount: Object.keys(state?.pending ?? {}).length,
      error: lastError,
    };
  }

  const emit = () => onStatus(status());

  /** ID トークンを返す。期限まで1分を切っていれば (force なら必ず) 、リフレッシュトークンで取り直す */
  async function idTokenFor(auth, force = false) {
    if (!force && token && token.uid === auth.uid && token.expiresAt - 60_000 > now().getTime()) return token.idToken;
    const r = await api.refresh(auth.refreshToken);
    token = { uid: auth.uid, idToken: r.idToken, expiresAt: r.expiresAt };
    if (r.refreshToken && r.refreshToken !== auth.refreshToken) writeJson(AUTH_KEY, { ...auth, refreshToken: r.refreshToken });
    return r.idToken;
  }

  /** 1回分の同期: 取り込んでから、まだ送っていない変更を送る */
  async function runOnce() {
    const auth = loadAuth();
    if (!auth?.refreshToken) return;
    const myEpoch = epoch;
    const alive = () => myEpoch === epoch;
    lastAttemptAt = now().getTime();

    // ID トークンが途中で切れていたら (401) 、1回だけ取り直してやり直す
    let idToken = await idTokenFor(auth);
    const call = async (fn) => {
      try {
        return await fn(idToken);
      } catch (err) {
        if (!(err instanceof SyncError) || err.code !== 'relogin') throw err;
        idToken = await idTokenFor(auth, true);
        return fn(idToken);
      }
    };

    // 取り込み
    let cursor = loadState(auth.uid)?.cursor ?? null;
    let changed = false;
    for (;;) {
      const page = await call((t) => api.pull({ uid: auth.uid, idToken: t, cursor }));
      if (!alive()) return;
      // 取り込んでいる間に既読が操作されているかもしれないので、反映の直前に読み直す
      const state = loadState(auth.uid) ?? emptyState(auth.uid);
      const result = applyRemote(loadReads(), state.pending, page.docs);
      if (result.changed) {
        saveReads(result.reads);
        changed = true;
      }
      cursor = page.cursor;
      writeJson(STATE_KEY, { ...state, pending: result.pending, cursor });
      if (page.done) break;
    }
    if (changed) onRemote();

    // 送信
    for (const chunk of chunkPending(loadState(auth.uid)?.pending, PAGE_SIZE)) {
      await call((t) => api.push({ uid: auth.uid, idToken: t, entries: chunk }));
      if (!alive()) return;
      const state = loadState(auth.uid) ?? emptyState(auth.uid);
      writeJson(STATE_KEY, { ...state, pending: removeSent(state.pending, chunk) });
    }

    const state = loadState(auth.uid) ?? emptyState(auth.uid);
    writeJson(STATE_KEY, { ...state, lastSyncedAt: jstIsoString(now()) });
  }

  /** すぐに同期する。同期している間に呼ばれたら、終わってからもう一度同期する。失敗しても投げず、status().error に残す */
  function sync() {
    if (!loadAuth()?.refreshToken) return Promise.resolve();
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      try {
        do {
          again = false;
          await runOnce();
        } while (again);
        lastError = null;
      } catch (err) {
        lastError = err instanceof SyncError ? err : new SyncError('server', '同期できなかった。', err?.message ?? String(err));
        if (!(err instanceof SyncError)) console.error(err);
        // リフレッシュトークンが使えないときは、送っていない変更を残したまま、もう一度ログインしてもらう
        if (lastError.code === 'relogin') {
          const auth = loadAuth();
          if (auth) writeJson(AUTH_KEY, { ...auth, refreshToken: null });
          token = null;
        }
      } finally {
        running = null;
        emit();
      }
    })();
    emit();
    return running;
  }

  /**
   * 端末で既読が変わったら、まだ送っていない変更に積む。ログインしていなければ積まない。
   * changes: { 記事ID: 既読にした日時 (外したなら null) } 。積んだら true
   */
  function record(changes) {
    const auth = loadAuth();
    if (!auth) return false;
    const state = loadState(auth.uid) ?? emptyState(auth.uid);
    writeJson(STATE_KEY, { ...state, pending: recordChanges(state.pending, changes, jstIsoString(now())) });
    emit();
    return true;
  }

  /**
   * メールアドレスとパスワードでログインし、同期する。ログインに失敗したら SyncError を投げる。
   * 前回と同じアカウントなら、送っていない変更と取り込んだ位置をそのまま使う。
   * 初めてのアカウントなら、端末の既読をすべて送っていない変更に積む。
   */
  async function login(email, password) {
    const r = await api.signIn(email, password);
    if (!writeJson(AUTH_KEY, { email: r.email, uid: r.uid, refreshToken: r.refreshToken })) {
      throw new SyncError('server', 'このブラウザにログインの情報を保存できなかった。プライベートブラウズでは同期を使えないことがある。');
    }
    token = { uid: r.uid, idToken: r.idToken, expiresAt: r.expiresAt };
    if (!loadState(r.uid)) writeJson(STATE_KEY, { ...emptyState(r.uid), pending: seedPending(loadReads()) });
    lastError = null;
    emit();
    await sync();
  }

  /** ログアウトする。ログインの情報と同期の状態を消し、既読データは残す */
  function logout() {
    epoch += 1;
    token = null;
    lastError = null;
    writeJson(AUTH_KEY, null);
    writeJson(STATE_KEY, null);
    emit();
  }

  return { status, sync, record, login, logout, lastAttemptAt: () => lastAttemptAt };
}
