# issue 8-5 CSP（Content-Security-Policy）を入れる 設計

- 対象 issue：`docs/issues_backlog.md` 8-5（GitHub #100）
- 依存：7-5（ポリシーの中身が確定する最後の issue）。8-8（GA4）と互いの設定に影響する
- 作成日：2026-12-18

## なぜやるか

Kotoe はお題のタイトル・描写文・ユーザー名という公開 UGC を表示し、ログイン用のトークンを `localStorage` に置いている。
入口の封鎖（React の自動エスケープ、`react/no-danger`、`href`/`src` の検証）が 1 箇所でも漏れると、
注入されたスクリプトがトークンを持ち出したり、その場で被害者として API を叩いたりできる。
CSP で「Kotoe が nonce を付けたスクリプト以外は実行しない」とブラウザに指示し、入口が破られても実行させない
二つ目の守りを置く（backlog 8-5「前提の整理」のとおり、認証方式とは独立）。

## 目的と、やらないこと

- 本番とプレビューの全ページに CSP ヘッダを付け、違反ゼロで遮断モードにする（backlog の完了条件）。
- 注入された `<script>`・`on〜` 属性・`javascript:` URL・外部スクリプトを実行させない。
- CSP を壊す変更（許可リストに無い読み込み先を足すなど）が入ったら、PR の E2E が赤くなるようにする。
- やらないこと：
  - 違反の受け口（`report-uri` / `report-to`）を作ること。理由は「方式 2」。
  - 認証方式の変更（httpOnly cookie + BFF）。backlog 8-5 のとおり XSS 対策にならない。
  - CSP 以外のセキュリティヘッダ（HSTS・`X-Content-Type-Options` など）。必要なら別 issue。
  - GA4 のドメインの許可。8-8 で足す（下の「8-8 への申し送り」）。

## 調べて分かったこと（2026-12-18）

- Next.js 16.2.10。同梱ドキュメント `node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md`
  に `proxy` での nonce の実装例がある（ホストの `frontend/node_modules` にもあるが、確認はコンテナ内で行った）。
- App Router は RSC のデータをインラインの `<script>`（`self.__next_f.push(...)`）で埋め込む。nonce を使わないなら
  `script-src` に `'unsafe-inline'` が要る。実験的な SRI（`experimental.sri`）は外部ファイルにハッシュを付けるだけで、
  このインラインスクリプトは対象外という理解（実測はしていない）。
- 今のページ：`/`・`/signup`・`/posts/new` が静的（`params`／`searchParams` を読まない）。`/login`・`/mypage`・`/posts`・
  `/posts/[id]`・`/attempts/[id]` は `searchParams`／`params` を読むので元から動的（2026-12-19、実装中に訂正。
  当初は `/login`・`/mypage` も静的と書いていた）。8-5 の後は本番ビルドで全ルートが `ƒ` になることを確かめた。
  データはすべてブラウザから Rails API（`NEXT_PUBLIC_API_BASE_URL`）に取りに行く。
- 読み込み先：
  - スクリプト・CSS：自分のオリジンだけ。`next/script` は使っていない。インラインの `style={}` も無い。
  - フォント：`next/font/google`（Geist）。ビルド時に取り込んで自分のオリジンから配る。
  - 画像：Cloudinary（`https://res.cloudinary.com`、`src/lib/cloudinary.ts` がオリジンを固定）。
    投稿のプレビューは `blob:`（`URL.createObjectURL`）。`next/image` は使っていない。
  - 通信：Rails API だけ。画像のアップロードもブラウザ → Rails（7-5）。ブラウザから Cloudinary へ直接はつながない。
- Vercel の使用量（2026-12-18、ユーザーがダッシュボードで確認、集計期間は今の 1 か月分）：
  Function Invocations **503 回**、Fluid Active CPU **34 秒**。同じチームの他のプロジェクトは両方 0 なので、全量が Kotoe。
  1 回あたり約 **68ms**。
- Vercel Hobby の枠（チーム単位で全プロジェクト共有）：呼び出し **月 100 万回**、Active CPU **月 4 時間**。
  超えると請求ではなく**チームごと停止**（最短 30 日、自動では戻らない）。
  出典：<https://vercel.com/docs/plans/hobby>、<https://vercel.com/docs/fluid-compute/pricing>

## 方式 1（nonce を使うか）

| | 中身 | 評価 |
|---|---|---|
| **A（採用、2026-12-18 ユーザーの判断）** | `proxy` でリクエストごとに nonce を作り、`script-src 'nonce-…' 'strict-dynamic'` | 注入されたスクリプトは実行されない。全ページが動的レンダリングになり、Vercel の関数呼び出しが増える |
| B | `next.config.ts` の `headers()` に固定値。`script-src 'self' 'unsafe-inline'` | 静的配信のまま。ただし `on〜` 属性もインラインの `<script>` も通るので、8-5 の目的を果たせない |
| C | 実験的な SRI ＋ `script-src 'self'` | 上のインラインスクリプトが止まりアプリが動かない見込み。結局 `'unsafe-inline'` が要り B と同じ |

A の代償の見積もり：Active CPU が先に尽きる。68ms/回なら 14,400 秒 ÷ 0.068 ≒ **月 21 万回**。
1 訪問で 30 回呼ぶと仮定して **月 約 7,000 訪問（1 日 約 230 人）**。今の使用量は CPU 枠の 0.24% で、
呼び出しが 3 倍になっても 1% に届かない。試験公開（数十〜数百人）では収まる。**1 日 100 人を超えてきたら見直す。**

## 方式 2（Report-Only の違反をどう確かめるか）

| | 中身 | 評価 |
|---|---|---|
| **1（採用、2026-12-18 ユーザーの判断）** | E2E が各画面で CSP 違反を集め、1 件でも出たら落とす。本番は数日 Report-Only で置き、ユーザーが DevTools で主要画面を回る | 追加の仕組みが無い。CI に常駐し、将来の変更で CSP を壊したら PR が赤くなる。E2E が通らない画面は手で見る |
| 2 | Rails に `POST /api/csp_reports` を作り Render のログへ | 実際の利用者の違反まで拾える。代わりに Render の再デプロイ（8-15 の観察と重なる）、認証なしで書き込める口、ブラウザ拡張の違反によるノイズ |
| 3 | 外部サービス（report-uri.com など） | 外部依存が増え、閲覧した URL が外へ送られる |

## 決めたこと

1. **置き場所**：nonce の発行とヘッダの付与は Next.js 16 の `proxy`（`middleware` の後継）。
   `src/` を使う構成なので置き場は `frontend/src/proxy.ts` になるはず（backlog は `frontend/proxy.ts` と書いているが、
   同梱ドキュメントの `file-conventions/proxy` で確認すること）。
2. **ポリシーを組み立てる処理は純粋な関数に切り出す**：`frontend/src/lib/security/csp.ts`
   （例：`buildCsp({ nonce, apiOrigin, isDev })` が文字列を返す）。`proxy.ts` は nonce を作ってこれを呼び、
   ヘッダを付けるだけにする。純粋な関数なので Vitest の対象（CLAUDE.md「切り出せる純粋なロジックにだけ Vitest」）。
3. **ポリシーの中身**（本番）：

   ```
   default-src 'self';
   script-src 'self' 'nonce-<N>' 'strict-dynamic';
   style-src 'self' 'nonce-<N>';
   img-src 'self' blob: data: https://res.cloudinary.com;
   font-src 'self';
   connect-src 'self' <API のオリジン>;
   object-src 'none';
   base-uri 'self';
   form-action 'self';
   frame-ancestors 'none';
   upgrade-insecure-requests
   ```

   - **`connect-src` を必ず書く**（backlog の罠 1）。書かないと `default-src 'self'` に落ち、Rails API への fetch が
     全部止まってアプリが動かなくなる。API のオリジンは `new URL(NEXT_PUBLIC_API_BASE_URL).origin` で作る
     （パスが付いていても落とす）。未設定か URL として読めないときは足さない（`connect-src 'self'` だけになる）。
     `assertRequiredPublicEnv` は API の URL を検査していない（未設定なら `api.ts` が通信のたびに例外を投げ、画面が文言と再試行を出す設計）。
     その場合はどのみち API に届かないので、CSP の側で例外にはしない（設計者の判断）。
   - **`img-src`** に Cloudinary と `blob:`（罠 2、7-5 のプレビュー）。`data:` は同梱ドキュメントの例に合わせて残す。
   - **開発（`NODE_ENV === "development"`）だけ**、`script-src` に `'unsafe-eval'`、`style-src` は nonce の代わりに
     `'unsafe-inline'`（同梱ドキュメントの「Development Environment」の例。React の開発時のデバッグと開発オーバーレイのため）。
   - **`upgrade-insecure-requests` は API のオリジンが `https:` のときだけ付ける**。ローカルと E2E は
     `http://localhost` の API を叩くので、付けると API への通信が https に書き換わって失敗するおそれがある（ビルダーの判断。
     Report-Only ではこの指示自体が無視されるので、遮断に切り替えたときに効く）。
4. **全ページを動的レンダリングにする**。静的に作り置いたページには nonce が入らず、遮断モードで Next.js 自身の
   スクリプトが止まる（罠 3）。ルートの `layout.tsx` で `headers()` か `connection()` を呼ぶなど、1 箇所で全ページに効く形にする。
   **完了の確認として `next build` の出力で全ルートが `ƒ (Dynamic)` になっていることを見る。**
5. **`proxy` の matcher** は同梱ドキュメントの例をもとに、`_next/static`・`_next/image`・`favicon.ico` と、
   `next-router-prefetch` ヘッダ付きの先読み（中身は RSC のデータ）を除く。例にある `purpose: prefetch` は**除かない**
   （ブラウザの文書の先読みで、取っておかれた CSP 無しの HTML が後で表示されうるため。2026-12-19 の `/code-review high` の指摘）。Kotoe に `/api` の Route Handler は無いが、
   例の `api` の除外も残す（将来足したときに CSP の対象外になるのはヘッダ不要なため問題ない）。
6. **段階と切り替え（2026-12-19 ユーザーの判断：環境変数で切り替える）**：
   - `proxy` が実行時に `process.env.CSP_REPORT_ONLY` を読み、`"1"` のときだけヘッダ名を
     `Content-Security-Policy-Report-Only` にする。**未設定（既定）は遮断**（`Content-Security-Policy`）。
     `NEXT_PUBLIC_` を付けない（ビルド時に埋め込まれず、ブラウザにも出ない）。`"1"` 以外の値は遮断として扱う（設計者の判断。
     打ち間違いで Report-Only に倒れないように）。
   - ローカルの開発・E2E（`run-local.sh`・CI）には入れない＝**最初から遮断で回る**。許可リストに漏れがあれば、
     違反の検査だけでなく画像が出ないこと（`expectImageLoaded` など）でも赤くなる（ビルダーレビューで判明）。
   - Vercel には **Production と Preview に `CSP_REPORT_ONLY=1` を PR のマージ前に入れる**（Vercel の環境変数は次のデプロイから効く。
     入れ忘れてマージすると本番がいきなり遮断で始まる）。数日観測し、違反が無ければ Vercel から変数を消して本番を再デプロイ＝遮断。
     プレビューは次の push から遮断。
   - PR は 1 本。本文は `Refs #100`（マージ時点では遮断になっていないため）。本番を遮断にして確かめた後、#100 を手動でクローズする
     （8-1 の #29 と同じ）。
   - 観測中に他の issue を進めてよい（E2E が遮断で守る）。ただし CSP の許可リストを変える 8-8（GA4）は観測中に入れない。
   - 後で外部の読み込み先を足すとき（8-8 など）にも、同じ変数で数日だけ Report-Only に戻して様子を見られる。
7. **E2E の検査**：
   - `e2e/support/` に、`@playwright/test` の `test` を拡張したもの（自動で効く fixture）を置き、`auth.spec.ts` と
     `core-loop.spec.ts` の import をそれに替える。各テストで CSP 違反を集め、テストの終わりに 0 件であることを確かめる。
     失敗したら、違反した指示（`violatedDirective`）と読み込み先（`blockedURI`）を一覧で出す。
   - **画面遷移をまたいで集められること**（`addInitScript` で `securitypolicyviolation` を拾い、`exposeBinding` で
     テスト側に送る、など。方法はビルダーに任せる）。Report-Only でも遮断モードでもこのイベントは出る。
   - ヘッダが付いていることも 1 か所で確かめる（`/` の応答に `Content-Security-Policy`（遮断のほう）があり、nonce を含む）。
   - **検査が本当に効くかをミューテーションで確かめる**：一時的に `img-src` から Cloudinary を外して E2E が赤くなること、
     戻して green になること。一時変更は `git checkout` ではなく、変えたのと同じ手段で戻す。
   - **いいねの場面で `browser.newContext()` から開く 2 つ目のページも検査の対象にする**（ビルダーレビューで判明。
     `page` だけに効く fixture では拾えない）。新しいコンテキストを作る共通ヘルパに置き換えるか、`browser` 側で組むかは
     ビルダーに任せる（設計者の判断）。
   - E2E が通らない画面（マイページ、ログアウト、未ログインのガード）は、手での確認で補う（下の「確認」）。
     お題の新規投稿と画像のプレビュー（`blob:`）は `core-loop.spec.ts` が通している。
8. **違反の受け口は作らない**（方式 2）。`report-uri` / `report-to` は書かない。
9. **Vercel のプレビューのツールバーはオフにする（2026-12-19 ユーザーの判断）**。Vercel が後から差し込むスクリプト
   （`vercel.live`）は nonce を持たず、`'strict-dynamic'` の下では止められるため。ユーザーが Vercel のプロジェクト設定で
   1 回オフにする（観測を始める前に）。CSP 側では許可しない。

## 変更

### フロントエンド

- `src/proxy.ts`（新規）：nonce の生成（同梱ドキュメントの `Buffer.from(crypto.randomUUID()).toString('base64')`）、
  リクエストヘッダへの `x-nonce` と CSP の設定、応答ヘッダへの CSP の設定、matcher。
- `src/lib/security/csp.ts`（新規）：決定 3 のポリシーを組み立てる純粋な関数と、`CSP_REPORT_ONLY` の値からヘッダ名を選ぶ関数（決定 6）。
- `src/app/layout.tsx`：全ページを動的にする（決定 4）。
- `test/lib/security/csp.test.ts`（新規）：本番と開発の違い、API のオリジンの取り出し（パス付き・未設定）、
  `upgrade-insecure-requests` の有無、nonce が `script-src` と `style-src` の両方に入ること。
  ヘッダ名の選択（未設定・`"1"`・それ以外の値）。

### E2E

- `e2e/support/` に CSP 違反を集める fixture（決定 7）。2 つの spec の import を替える。ヘッダの確認を 1 か所。

### ドキュメント

- `docs/issues_backlog.md` の 8-5：決めたことと設計書のパス。8-8 にも下の申し送りを書く。
- `CLAUDE.md` の XSS の節：「第二の防御としての CSP は issue 8-5」を、実装の場所（`src/proxy.ts`・`src/lib/security/csp.ts`）と、
  読み込み先を足すときは CSP も直すこと・E2E が違反を拾うことに書き換える。
- `docs/deployment.md`：Vercel の項に、CSP が `NEXT_PUBLIC_API_BASE_URL` から `connect-src` を作ること
  （API の URL を変えたら再デプロイが要る）、`CSP_REPORT_ONLY` の意味と、Report-Only から遮断への切り替え手順（決定 6）、
  プレビューのツールバーをオフにしてあること（決定 9）。
- `frontend/.env.example`：`CSP_REPORT_ONLY` を説明付きのコメントアウトで足す（ローカルでは設定しない旨）。

## 8-8 への申し送り

`'strict-dynamic'` があると、`script-src` のホスト名の許可（`https://www.googletagmanager.com` など）はブラウザに無視される。
GA4 のスクリプトは `next/script` に `x-nonce` の値を渡して読み込む（同梱ドキュメントの Third-party Scripts の例）。
`connect-src`・`img-src` には GA の送信先を足す。正確な一覧は 8-8 の着手時に Google のドキュメントで確認する。

## テストと確認

- **Vitest**：`csp.test.ts`（上記）。
- **E2E**：既存の 2 本が、違反ゼロの検査付きで green（ローカルの `run-local.sh` と CI）。ミューテーションで赤くなることも確認。
- **ビルド**：`next build` の出力で全ルートが `ƒ (Dynamic)`。
- **ブラウザ（ローカル、`docker compose up`）**：開発サーバーで DevTools のコンソールに CSP の違反が出ないこと。
  E2E が通らない画面（マイページ、ログアウト、未ログインのガード）も回る。
  ページのソースで、Next.js のスクリプトに nonce が付いていること。
- **プレビュー（Vercel）**：同じ画面を回し、違反が無いこと。数ページ回った後に Vercel の Usage で
  1 回あたりの Active CPU を見て、方式 1 の見積もりを引き直す（大きく外れたらユーザーに相談）。
- **本番**：マージ後に同じ画面を回す。数日 Report-Only で置いてから遮断へ。遮断の後にもう一度回す。

## 反映

フロントだけの変更で、Rails の変更は無い（8-15 の観察中に進めてよい、`backend-issues-before-8-15` の方針どおり）。
環境変数は `CSP_REPORT_ONLY` だけで、観測の間だけ Vercel に置く。既存の変数（`NEXT_PUBLIC_API_BASE_URL`・
`NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`）と Render の変数は変えない。

手順（ユーザーの操作を含む）：
1. Vercel のプロジェクト設定でツールバーをオフにする（決定 9）
2. Vercel の Production と Preview に `CSP_REPORT_ONLY=1` を入れる
3. PR をマージ → 本番が Report-Only で動く。主要画面を回り、数日観測
4. 違反が無ければ Vercel から `CSP_REPORT_ONLY` を消し、本番を再デプロイ → 遮断。主要画面をもう一度回る
5. #100 を手動でクローズし、backlog に完了印

遮断の後に本番で何かが止まったら、`CSP_REPORT_ONLY=1` を入れ直して再デプロイする（コードを戻さずに Report-Only へ戻れる）。
ユーザーには、Vercel の使用量の通知（枠の 50% など）の設定を勧める（任意、コードの変更ではない）。

## 完了条件

本番とプレビューで CSP ヘッダ（遮断モード）が付き、主要画面で違反がゼロ。E2E が CSP 違反の検査付きで green。
