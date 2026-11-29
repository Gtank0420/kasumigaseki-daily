# 情報源一覧

ニュース生成で参照する情報源の入口。URL は変わることがあるため、つながらない場合はサイト内検索や Web 検索で探し直し、このファイルを更新する。

`access` 欄の意味:
- `free`: 無料で本文まで読める
- `partial`: 一部のみ無料 (会員登録や有料プランで続きが読める)
- `paid`: 本文の大部分が有料

## 一次情報 (政府・国会)

| 情報源 | 入口 | access |
| --- | --- | --- |
| 総務省 報道資料 | https://www.soumu.go.jp/menu_news/s-news/ | free |
| 総務大臣 記者会見 | https://www.soumu.go.jp/menu_news/kaiken/ | free |
| 総務省 白書 (情報通信白書・地方財政白書) | https://www.soumu.go.jp/menu_seisaku/hakusyo/ | free |
| 総務省 審議会・研究会 | https://www.soumu.go.jp/ (組織案内・政策から各審議会のページへ) | free |
| 総務省 統計局 | https://www.stat.go.jp/ | free |
| e-Gov 法令検索 | https://laws.e-gov.go.jp/ | free |
| e-Gov パブリック・コメント | https://public-comment.e-gov.go.jp/ | free |
| 首相官邸 | https://www.kantei.go.jp/ | free |
| 経済財政諮問会議 | https://www5.cao.go.jp/keizai-shimon/ | free |
| 財務省 | https://www.mof.go.jp/ | free |
| 人事院 | https://www.jinji.go.jp/ | free |
| デジタル庁 | https://www.digital.go.jp/ | free |
| 国家サイバー統括室 (旧NISC) | https://www.cyber.go.jp/ | free |
| 個人情報保護委員会 | https://www.ppc.go.jp/ | free |
| 公正取引委員会 | https://www.jftc.go.jp/ | free |
| NICT | https://www.nict.go.jp/ | free |
| 国会会議録検索システム | https://kokkai.ndl.go.jp/ | free |
| 衆議院 | https://www.shugiin.go.jp/ | free |
| 参議院 | https://www.sangiin.go.jp/ | free |

## 海外・国際

| 情報源 | 入口 | access |
| --- | --- | --- |
| ITU | https://www.itu.int/ | free |
| 3GPP | https://www.3gpp.org/ | free |
| OECD | https://www.oecd.org/ | free |
| 米国 FCC | https://www.fcc.gov/ | free |
| 英国 Ofcom | https://www.ofcom.org.uk/ | free |
| 欧州委員会 デジタル政策 | https://digital-strategy.ec.europa.eu/ | free |

## 報道

| 情報源 | 入口 | access |
| --- | --- | --- |
| NHK ニュース | https://www3.nhk.or.jp/news/ | free |
| 時事ドットコム | https://www.jiji.com/ | partial |
| 共同通信 | https://www.kyodo.co.jp/ (配信記事は加盟紙サイトにも掲載) | partial |
| 日本経済新聞 | https://www.nikkei.com/ | paid |
| 日経クロステック | https://xtech.nikkei.com/ | paid |
| 日刊工業新聞 | https://www.nikkan.co.jp/ | partial |
| 電波新聞 | https://dempa-digital.com/ | partial |
| ITmedia | https://www.itmedia.co.jp/ | free |
| ケータイWatch | https://k-tai.watch.impress.co.jp/ | free |
| 朝日新聞 | https://www.asahi.com/ | partial |
| 読売新聞 | https://www.yomiuri.co.jp/ | partial |
| 毎日新聞 | https://mainichi.jp/ | partial |
| 産経新聞 | https://www.sankei.com/ | partial |

社説の比較では、論調の異なる2紙以上 (例: 朝日・毎日と読売・産経) を組み合わせる。

## 事業者の発表

| 情報源 | 入口 |
| --- | --- |
| NTT | https://group.ntt/jp/ |
| KDDI | https://www.kddi.com/ |
| ソフトバンク | https://www.softbank.jp/ |
| 楽天モバイル | https://corp.mobile.rakuten.co.jp/ |
| 日本郵政 | https://www.japanpost.jp/ |

## 定期タスクの環境で許可するドメイン

定期タスクのクラウド環境は、初期設定では許可リストにないサイトへの接続を拒否する。ページの読み込みが拒否される場合は、環境のネットワーク設定を Custom にし、以下を Allowed domains に追加する (または Full にする) 。

先頭の `*.` はそのドメインのすべてのサブドメイン (`www.soumu.go.jp`、`www3.nhk.or.jp` など) に一致させるためのものである。入口の URL に `www` などが付かないドメインは、`*.` なしでも並べている。

```
*.soumu.go.jp
*.stat.go.jp
*.e-gov.go.jp
*.kantei.go.jp
*.cao.go.jp
*.mof.go.jp
*.jinji.go.jp
*.digital.go.jp
*.cyber.go.jp
*.nisc.go.jp
*.ppc.go.jp
*.jftc.go.jp
*.nict.go.jp
*.ndl.go.jp
*.shugiin.go.jp
*.sangiin.go.jp
*.itu.int
*.3gpp.org
*.oecd.org
*.fcc.gov
*.ofcom.org.uk
*.europa.eu
*.nhk.or.jp
*.jiji.com
*.kyodo.co.jp
*.nikkei.com
*.nikkan.co.jp
dempa-digital.com
*.dempa-digital.com
*.itmedia.co.jp
*.impress.co.jp
*.asahi.com
*.yomiuri.co.jp
mainichi.jp
*.mainichi.jp
*.sankei.com
group.ntt
*.group.ntt
*.kddi.com
*.softbank.jp
*.rakuten.co.jp
*.japanpost.jp
```
