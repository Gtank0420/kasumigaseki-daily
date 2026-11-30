// 既読の同期に使う Firebase の接続先。design/roadmap.md の「Phase 9」の手順で作ったプロジェクトの値を書く。
// apiKey と projectId はブラウザに配る前提の値で、公開してよい。データは Firestore のセキュリティルールで守る。
// null の間は同期を使わない (設定画面に「設定されていない」と出す) 。
//
// 書き方の例:
//   export const FIREBASE_CONFIG = { apiKey: 'AIza...', projectId: 'kasumigaseki-daily' };
export const FIREBASE_CONFIG = { apiKey: 'AIzaSyA5KrCs8mH_dEyWT7kRYjIbyFR3OVAYmq0', projectId: 'kasumigaseki-daily' };
