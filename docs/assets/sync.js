// 既読の同期 (Firebase) を画面につなぐ。同期するタイミング (待ち時間、画面に戻ったとき、通信が戻ったとき) を受け持つ。
// 同期の流れは sync-engine.js、REST API の呼び出しは sync-api.js、反映の規則は sync-merge.js にある。
import { FIREBASE_CONFIG } from './firebase-config.js';
import { isSample } from './data.js';
import { SyncError, createSyncApi } from './sync-api.js';
import { createSyncEngine } from './sync-engine.js';
import { loadReads, onReadsChanged, saveSyncedReads } from './store.js';

/** 接続先が書いてあるか */
export const syncConfigured = Boolean(FIREBASE_CONFIG?.apiKey && FIREBASE_CONFIG?.projectId);

/** この画面で同期を使えるか。サンプルを表示している間は同期しない */
export const syncAvailable = syncConfigured && !isSample;

/** 既読を付け外ししてから同期するまで待つ時間 */
const DEBOUNCE_MS = 2000;

/** ほかのアプリから戻ってきたとき、前回の同期からこれだけたっていれば同期する */
const RESUME_MS = 60_000;

const statusListeners = new Set();
const remoteListeners = new Set();
let timer = null;

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const engine = syncAvailable && storage()
  ? createSyncEngine({
    api: createSyncApi({ apiKey: FIREBASE_CONFIG.apiKey, projectId: FIREBASE_CONFIG.projectId, fetch: (...args) => fetch(...args) }),
    storage: storage(),
    loadReads,
    saveReads: saveSyncedReads,
    onStatus: () => {
      const status = syncStatus();
      for (const fn of statusListeners) fn(status);
    },
    onRemote: () => {
      for (const fn of remoteListeners) fn();
    },
  })
  : null;

/**
 * 設定画面に出す同期の状態。
 * { configured, available, loggedIn, needsLogin, email, syncing, lastSyncedAt, pendingCount, error }
 */
export function syncStatus() {
  const base = { configured: syncConfigured, available: syncAvailable && engine != null };
  if (!engine) return { ...base, loggedIn: false, needsLogin: false, email: null, syncing: false, lastSyncedAt: null, pendingCount: 0, error: null };
  return { ...base, ...engine.status() };
}

/** 同期の状態が変わったら呼ぶ関数を登録する。戻り値は登録を外す関数 */
export function onSyncStatus(fn) {
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}

/** 取り込みで端末の既読が変わったら呼ぶ関数を登録する。戻り値は登録を外す関数 */
export function onRemoteReads(fn) {
  remoteListeners.add(fn);
  return () => remoteListeners.delete(fn);
}

/** すぐに同期する */
export function syncNow() {
  clearTimeout(timer);
  timer = null;
  return engine ? engine.sync() : Promise.resolve();
}

/** メールアドレスとパスワードでログインし、同期する。失敗したら SyncError を投げる */
export function login(email, password) {
  if (!engine) return Promise.reject(new SyncError('server', 'この画面では同期を使えない。'));
  return engine.login(email, password);
}

/** ログアウトする。既読データは残す */
export function logout() {
  clearTimeout(timer);
  timer = null;
  engine?.logout();
}

/** 起動したときに呼ぶ。既読の変更を見張り、ログインしていれば同期する */
export function startSync() {
  if (!engine) return;
  // 既読を付け外ししたら、まだ送っていない変更に積み、少し待ってから同期する
  onReadsChanged((changes) => {
    if (!engine.record(changes)) return;
    clearTimeout(timer);
    timer = setTimeout(syncNow, DEBOUNCE_MS);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - engine.lastAttemptAt() >= RESUME_MS) syncNow();
  });
  // 通信が戻ったら、送っていない変更を送る
  window.addEventListener('online', () => syncNow());
  syncNow();
}
