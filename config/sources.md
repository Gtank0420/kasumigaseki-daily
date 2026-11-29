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
| NHK ニュース | https://news.web.nhk/newsweb | free |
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
| 東京新聞 | https://www.tokyo-np.co.jp/ | partial |
| 47NEWS (共同通信と加盟紙) | https://www.47news.jp/ | partial |
| ロイター | https://jp.reuters.com/ | partial |
| ブルームバーグ | https://www.bloomberg.co.jp/ | partial |
| 東洋経済オンライン | https://toyokeizai.net/ | partial |

社説の比較では、論調の異なる2紙以上 (例: 朝日・毎日と読売・産経) を組み合わせる。

Yahoo!ニュースなどの転載先で見つけた記事は、配信元 (新聞社、通信社、放送局) のページを開いて出典にする。配信元のページを開けない場合に限り、転載先を出典にしてよい。その場合も `publisher` には配信元を書き、転載先を括弧で添える (例: 時事通信 (Yahoo!ニュースに掲載)) 。

## 事業者の発表

| 情報源 | 入口 |
| --- | --- |
| NTT | https://group.ntt/jp/ |
| KDDI | https://www.kddi.com/ |
| ソフトバンク | https://www.softbank.jp/ |
| 楽天モバイル | https://corp.mobile.rakuten.co.jp/ |
| 日本郵政 | https://www.japanpost.jp/ |

## 定期タスクの環境で許可するドメイン

Network access を Limited にすると、定期タスクのクラウド環境は既定の許可リスト (GitHub やパッケージの配布元など) にないサイトへの接続を拒否する。Limited にし、以下を Allowed domains に追加する (または Full にする) 。

政府機関 (`*.go.jp`) と地方公共団体 (`*.lg.jp`) はドメインをまとめて許可する。一次情報を探すと、上の表にない省庁や自治体の資料に行き着くことが多いためである。報道は全国紙、通信社、ブロック紙、在京のテレビ局、経済誌、IT 系の媒体、海外の通信社を許可する。地方の放送局や県紙は数が多いため並べていない。それらの記事は Yahoo!ニュースや 47NEWS に転載されていることが多いので、この2つは許可しておく。

先頭の `*.` はそのドメインのすべてのサブドメイン (`www.soumu.go.jp`、`www3.nhk.or.jp` など) に一致させるためのものである。入口の URL に `www` などが付かないドメインは、`*.` なしでも並べている。

```
*.go.jp
*.lg.jp
*.boj.or.jp
*.itu.int
*.3gpp.org
*.oecd.org
*.fcc.gov
*.ofcom.org.uk
*.europa.eu
*.nhk.or.jp
news.web.nhk
*.web.nhk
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
*.47news.jp
*.tokyo-np.co.jp
*.chunichi.co.jp
*.hokkaido-np.co.jp
kahoku.news
*.kahoku.news
*.kyoto-np.co.jp
*.kobe-np.co.jp
*.chugoku-np.co.jp
*.nishinippon.co.jp
kumanichi.com
*.kumanichi.com
*.tbs.co.jp
*.ntv.co.jp
*.tv-asahi.co.jp
fnn.jp
*.fnn.jp
*.tv-tokyo.co.jp
news.yahoo.co.jp
toyokeizai.net
*.toyokeizai.net
diamond.jp
*.diamond.jp
*.nikkeibp.co.jp
ascii.jp
*.ascii.jp
*.mynavi.jp
*.zdnet.com
*.reuters.com
*.bloomberg.co.jp
*.bloomberg.com
*.afpbb.com
*.bbc.com
group.ntt
*.group.ntt
*.kddi.com
*.softbank.jp
*.rakuten.co.jp
*.japanpost.jp
```
