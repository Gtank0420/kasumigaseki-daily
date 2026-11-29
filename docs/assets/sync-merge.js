// 既読の同期で、Firestore から取り込んだ値を端末の既読に反映する規則と、まだ送っていない変更 (pending) の扱い。
// 規則は design/architecture.md の「既読の同期 (Firebase)」に従う。
// DOM と localStorage に触れないので Node.js のテストから読み込める。

const ARTICLE_ID_RE = /^\d{4}-\d{2}-\d{2}-\d{2}$/;

/** 日時として読める文字列か */
export function isValidTime(value) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

/** 記事 ID の形をしているか */
export function isArticleId(id) {
  return typeof id === 'string' && ARTICLE_ID_RE.test(id);
}

/** 既読データの1件から、既読にした日時を取り出す。既読でなければ null */
function readAtOf(reads, id) {
  const value = reads?.[id]?.readAt;
  return isValidTime(value) ? value : null;
}

/**
 * 2つの既読データを比べ、既読の状態が変わった記事を返す。
 * 戻り値: { 記事ID: 既読にした日時 (既読を外したなら null) }
 */
export function changesBetween(before, after) {
  const changes = {};
  for (const id of new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])) {
    const a = readAtOf(before, id);
    const b = readAtOf(after, id);
    if (a !== b) changes[id] = b;
  }
  return changes;
}

/** 変更を pending に積む。同じ記事の変更がすでにあれば新しいほうで置き換える */
export function recordChanges(pending, changes, changedAt) {
  const next = { ...(pending ?? {}) };
  for (const [id, readAt] of Object.entries(changes ?? {})) {
    if (!isArticleId(id)) continue;
    next[id] = { readAt: isValidTime(readAt) ? readAt : null, changedAt };
  }
  return next;
}

/**
 * 最初にログインしたときの pending。端末の既読をすべて積み、changedAt には readAt を入れる
 * (ほかの端末でそのあと取り消した既読は、取り消した日時のほうが新しいので未読になる) 。
 * すでに pending にある記事は、そちらを残す。
 */
export function seedPending(reads, pending = {}) {
  const next = { ...pending };
  for (const id of Object.keys(reads ?? {})) {
    const readAt = readAtOf(reads, id);
    if (readAt && isArticleId(id) && !next[id]) next[id] = { readAt, changedAt: readAt };
  }
  return next;
}

/**
 * 取り込んだ文書を端末の既読に反映する。
 * docs: [{ id, readAt (文字列または null), changedAt }]
 * 戻り値: { reads, pending, changed } 。changed は端末の既読が変わったか
 */
export function applyRemote(reads, pending, docs) {
  const nextReads = { ...(reads ?? {}) };
  const nextPending = { ...(pending ?? {}) };
  let changed = false;

  const adopt = (id, remote) => {
    const local = readAtOf(nextReads, id);
    if (remote === local) {
      // 読めない readAt が残っていれば、ここで消える
      if (remote == null && id in nextReads) delete nextReads[id];
      return;
    }
    if (remote == null) delete nextReads[id];
    else nextReads[id] = { readAt: remote };
    changed = true;
  };

  for (const doc of docs ?? []) {
    const id = doc?.id;
    if (!isArticleId(id)) continue;
    const remote = isValidTime(doc.readAt) ? doc.readAt : null;
    const mine = nextPending[id];

    // 送っていない変更がない記事は、端末の値をすでに送ってあるので、それより新しい Firestore の値に合わせる
    if (!mine) {
      adopt(id, remote);
      continue;
    }

    const local = readAtOf(nextReads, id);
    if (local && remote) {
      // 両方とも既読: 読んだ日時の早いほうを残す (最新号ボーナスを失わないため)
      if (Date.parse(remote) <= Date.parse(local)) {
        adopt(id, remote);
        delete nextPending[id];
      } else {
        nextPending[id] = { readAt: local, changedAt: mine.changedAt };
      }
    } else if (!local && !remote) {
      delete nextPending[id];
    } else {
      // 片方だけ既読: 付け外しした日時の新しいほうを残す。Firestore の日時が読めなければ端末を残す
      const remoteTime = isValidTime(doc.changedAt) ? Date.parse(doc.changedAt) : -Infinity;
      const localTime = isValidTime(mine.changedAt) ? Date.parse(mine.changedAt) : -Infinity;
      if (remoteTime >= localTime) {
        adopt(id, remote);
        delete nextPending[id];
      }
    }
  }
  return { reads: nextReads, pending: nextPending, changed };
}

/**
 * 送り終えた変更を pending から消す。送っている間に同じ記事が操作されていたら (中身が違えば) 残す。
 * sent: 送った pending の一部 ({ 記事ID: { readAt, changedAt } })
 */
export function removeSent(pending, sent) {
  const next = { ...(pending ?? {}) };
  for (const [id, entry] of Object.entries(sent ?? {})) {
    const now = next[id];
    if (now && now.readAt === entry.readAt && now.changedAt === entry.changedAt) delete next[id];
  }
  return next;
}

/** pending を size 件ずつに分ける (Firestore の commit は1回に500件まで) */
export function chunkPending(pending, size = 500) {
  const entries = Object.entries(pending ?? {});
  const chunks = [];
  for (let i = 0; i < entries.length; i += size) chunks.push(Object.fromEntries(entries.slice(i, i + size)));
  return chunks;
}
