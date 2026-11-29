// 既読の同期で使う Firebase の REST API (Authentication と Cloud Firestore) の呼び出し。
// SDK は使わず fetch で呼ぶ。fetch は引数で受け取るので、テストでは偽の fetch を渡せる。
// 呼び先とデータの形は design/architecture.md の「既読の同期 (Firebase)」に従う。

/** 1回の取り込みで受け取る文書の数と、1回の送信で書く文書の数の上限 */
export const PAGE_SIZE = 500;

/**
 * 同期の失敗。code で失敗の種類を分ける。message は画面にそのまま出す。
 *   login: メールアドレスかパスワードが違う
 *   relogin: リフレッシュトークンが使えない (もう一度ログインが要る)
 *   network: 通信できない
 *   quota: 無料枠を使い切った、または試行が多すぎる
 *   denied: セキュリティルールに拒まれた
 *   server: そのほかの失敗
 */
export class SyncError extends Error {
  constructor(code, message, detail = null) {
    super(message);
    this.code = code;
    this.detail = detail;
  }
}

const AUTH_MESSAGES = {
  INVALID_LOGIN_CREDENTIALS: ['login', 'メールアドレスかパスワードが違う。'],
  EMAIL_NOT_FOUND: ['login', 'メールアドレスかパスワードが違う。'],
  INVALID_PASSWORD: ['login', 'メールアドレスかパスワードが違う。'],
  INVALID_EMAIL: ['login', 'メールアドレスの形が正しくない。'],
  MISSING_PASSWORD: ['login', 'パスワードを入れる。'],
  USER_DISABLED: ['relogin', 'このアカウントは無効にされている。'],
  USER_NOT_FOUND: ['relogin', 'アカウントが見つからない。もう一度ログインする。'],
  TOKEN_EXPIRED: ['relogin', 'ログインの期限が切れた。もう一度ログインする。'],
  INVALID_REFRESH_TOKEN: ['relogin', 'ログインの期限が切れた。もう一度ログインする。'],
  TOO_MANY_ATTEMPTS_TRY_LATER: ['quota', '試行が多すぎる。しばらく待ってから試す。'],
};

/** Firebase の設定 ({ apiKey, projectId }) と fetch から、REST API を呼ぶ関数をまとめて作る */
export function createSyncApi({ apiKey, projectId, fetch: doFetch, now = () => Date.now() }) {
  const docsRoot = `projects/${projectId}/databases/(default)/documents`;
  const firestoreBase = `https://firestore.googleapis.com/v1/${docsRoot}`;

  async function request(url, init) {
    let res;
    try {
      res = await doFetch(url, init);
    } catch (err) {
      throw new SyncError('network', '通信できなかった。', err?.message ?? String(err));
    }
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return { res, body };
  }

  /** Authentication のエラーを SyncError にする。message は「CODE : 説明」の形のことがある */
  function authError(res, body) {
    const raw = String(body?.error?.message ?? '');
    const key = raw.split(/[\s:]/)[0];
    const [code, message] = AUTH_MESSAGES[key] ?? (res.status >= 500 ? ['server', 'ログインのサーバーが応答しない。'] : ['server', 'ログインできなかった。']);
    return new SyncError(code, message, raw || `HTTP ${res.status}`);
  }

  function firestoreError(res, body) {
    const status = body?.[0]?.error?.status ?? body?.error?.status ?? '';
    const detail = body?.[0]?.error?.message ?? body?.error?.message ?? `HTTP ${res.status}`;
    if (res.status === 401 || status === 'UNAUTHENTICATED') return new SyncError('relogin', 'ログインの期限が切れた。もう一度ログインする。', detail);
    if (res.status === 403 || status === 'PERMISSION_DENIED') return new SyncError('denied', 'Firestore のセキュリティルールに拒まれた。', detail);
    if (res.status === 429 || status === 'RESOURCE_EXHAUSTED') return new SyncError('quota', 'Firebase の無料枠を使い切った。明日になれば戻る。', detail);
    return new SyncError('server', 'Firestore に読み書きできなかった。', detail);
  }

  /** メールアドレスとパスワードでログインする。戻り値: { uid, email, idToken, refreshToken, expiresAt } */
  async function signIn(email, password) {
    const { res, body } = await request(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
    if (!res.ok || !body?.idToken) throw authError(res, body);
    return {
      uid: body.localId,
      email: body.email ?? email,
      idToken: body.idToken,
      refreshToken: body.refreshToken,
      expiresAt: now() + Number(body.expiresIn ?? 3600) * 1000,
    };
  }

  /** リフレッシュトークンで ID トークンを取り直す。戻り値: { uid, idToken, refreshToken, expiresAt } */
  async function refresh(refreshToken) {
    const { res, body } = await request(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }).toString(),
    });
    if (!res.ok || !body?.id_token) throw authError(res, body);
    return {
      uid: body.user_id,
      idToken: body.id_token,
      refreshToken: body.refresh_token ?? refreshToken,
      expiresAt: now() + Number(body.expires_in ?? 3600) * 1000,
    };
  }

  /** 取り込みの問い合わせ。updatedAt の古い順 (同じなら文書名の順) に、cursor より後の文書を limit 件 */
  function pullQuery(cursor, limit) {
    const query = {
      from: [{ collectionId: 'reads' }],
      orderBy: [
        { field: { fieldPath: 'updatedAt' }, direction: 'ASCENDING' },
        { field: { fieldPath: '__name__' }, direction: 'ASCENDING' },
      ],
      limit,
    };
    if (cursor) {
      query.startAt = { values: [{ timestampValue: cursor.updatedAt }, { referenceValue: cursor.name }], before: false };
    }
    return { structuredQuery: query };
  }

  /**
   * cursor より後の文書を limit 件まで受け取る。
   * 戻り値: { docs: [{ id, readAt, changedAt }], cursor (最後に受け取った文書。なければ引数の cursor), done (残りがないか) }
   */
  async function pull({ uid, idToken, cursor = null, limit = PAGE_SIZE }) {
    const { res, body } = await request(`${firestoreBase}/users/${encodeURIComponent(uid)}:runQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify(pullQuery(cursor, limit)),
    });
    if (!res.ok || !Array.isArray(body) || body.some((item) => item?.error)) throw firestoreError(res, body);
    const docs = [];
    let next = cursor;
    for (const item of body) {
      const doc = item?.document;
      if (!doc?.name) continue;
      const fields = doc.fields ?? {};
      docs.push({
        id: doc.name.split('/').pop(),
        readAt: fields.readAt?.stringValue ?? null,
        changedAt: fields.changedAt?.stringValue ?? null,
      });
      const updatedAt = fields.updatedAt?.timestampValue;
      if (updatedAt) next = { updatedAt, name: doc.name };
    }
    return { docs, cursor: next, done: docs.length < limit };
  }

  /** pending の一部 ({ 記事ID: { readAt, changedAt } }) を1回の commit で書く。updatedAt はサーバーの時刻にする */
  async function push({ uid, idToken, entries }) {
    const writes = Object.entries(entries).map(([id, entry]) => ({
      update: {
        name: `${docsRoot}/users/${uid}/reads/${id}`,
        fields: {
          readAt: entry.readAt == null ? { nullValue: null } : { stringValue: entry.readAt },
          changedAt: { stringValue: entry.changedAt },
        },
      },
      updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
    }));
    if (writes.length === 0) return;
    const { res, body } = await request(`${firestoreBase}:commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ writes }),
    });
    if (!res.ok) throw firestoreError(res, body);
  }

  return { signIn, refresh, pull, push };
}
