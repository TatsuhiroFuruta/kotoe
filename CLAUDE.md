# CLAUDE.md — Kotoe（言絵）

このファイルは Claude Code 用のプロジェクト規約。実装前に必ず参照すること。

## プロジェクト概要
Kotoe は「画像を言葉だけで描写し、その言葉から AI が画像を再現して再現度を競う」Webアプリ。
詳細な設計は `docs/` を参照：
- `docs/README.md` … 全体像・データモデル・非同期フロー・技術選定
- `docs/screen_and_api_design.md` … 画面 / Next.js ルート / Rails API エンドポイント一覧
- `docs/issues_backlog.md` … 実装マイルストーンと issue（**依存順**）
- `docs/kotoe_planning_doc.md` … 企画書（背景・想定ユーザー）
- `docs/design_briefs.md` … 画面デザインの依頼文

## リポジトリ構成（分離構成）
```
kotoe/
├── CLAUDE.md          ← このファイル（規約）
├── docs/              ← 設計ドキュメント
├── backend/           ← Ruby on Rails (API モード)
├── frontend/          ← Next.js (App Router)
├── e2e/               ← Playwright E2E（専用 package.json）
└── docker-compose.yml
```

## 技術スタック
- バックエンド：Ruby on Rails 8（API モード）
- フロントエンド：Next.js（App Router）+ TypeScript + TailwindCSS
- DB：PostgreSQL（本番は Supabase の Session pooler（Transaction pooler は接続の設定が持ち越されるので使わない）。issue 8-6 で Neon から移行し、Kotoe の Render は Starter（有料・眠らない）。手順・B に戻す条件は `docs/deployment.md`）
  - **開発環境から Supabase に `db:migrate` を流さない**（`schema.rb` に Supabase の拡張と `public.` 付きのテーブル名が書き出される）
- 認証：devise + devise-jwt（Rails が JWT を発行・検証。フロントは Authorization ヘッダで送信）
- 画像保存：Cloudinary
- 論理削除：discard
- 検索：ransack ／ ページネーション：kaminari
- 非同期：Solid Queue（導入は issue 4-1。選定理由は `docs/README.md` 参照）
- 画像生成：外部API（OpenAI GPT Image など）※実装は後段、まずはダミーで通す

## 開発の進め方
- 実装は `docs/issues_backlog.md` の**依存順**（末尾「MVPの背骨」）に従う。
- **1 issue = 1 ブランチ = 1 PR**。ブランチは main から切る。勝手に main へ直接コミットしない。
- コミット前に **`bundle exec rubocop` と `bundle exec rspec` を通す**。
- 破壊的な操作（DBリセット、force push 等）や、依存追加・設計変更は、実行前に理由を説明して確認を取る。
- 不明点は勝手に仕様を決めず、質問する。

## 動作確認・デプロイの進め方
原則：**機能追加のたびに本番デプロイして確認しない**。確認は下の段階で行う。本番は早期に一度スケルトンを立て（8-2a）、以降の本番反映はマイルストーンの区切りで行う。

- **① issue を実装するたび**：ローカル（`docker compose up`）でブラウザから動作確認 ＋ 該当する RSpec / E2E を回す。本番には出さない。
- **② PR を出すたび**：CI（GitHub Actions）で rubocop / rspec が回る。Vercel の**プレビューURL**（PRごとに自動発行）でフロントの見た目・動作を確認する。
- **③ マイルストーンが一区切りしたら**：本番（Render + Vercel + Supabase）へ反映する。
- **MVP の定義**：ローカルで動くだけでなく、**本番で動く（デプロイ済み）＋ コアループの E2E が green** までを MVP とする（8-1・8-2a/8-2b は 🟢）。
- **早期スケルトン（8-2a）**：認証・CORS（2-2）が通った直後に、最小構成（health＋認証1本）の本番環境を一度立て、Vercel↔Render の CORS/JWT・DB のプール接続を**差分が小さいうちに**固定する。後段の一括デプロイで原因特定が難しくなるのを防ぐ。以降は Vercel の**プレビューURL**を本番バックエンドに向けて継続検証する。**フル継続"本番"デプロイ（半完成機能を毎回本番へ出す）は行わない**。
- 本番環境に依存する部分（Vercel↔Render の CORS/JWT、本番 DB への接続、画像生成APIの本番キー、カスタムドメインのDNS）は、その統合を実装した回に**最小の疎通確認**をその都度足していく（ローカルでは再現しきれないため）。

## 依存の脆弱性への対応
CI の bundler-audit は**脆弱性DBが更新された時点で落ちる**。コードを変えていなくても、ある日突然すべての PR が赤くなる。実装中の issue と切り離して扱う。

- **他の作業に混ぜず、単独の修正 PR を先に出す**。main を含む全ブランチのブロッカーになるため、Dependabot の週次PRは待たない。ブランチ名は `fix/<gem>-<version>` の形。
- **原則 `Gemfile.lock` のみ更新**し、`Gemfile` の制約は変えない（`bundle update <gem>`）。`~> 8.1.3` のような指定はパッチ更新を許すため、多くの場合そのままで足りる。制約自体を上げないと解決できないときだけ `Gemfile` を触る。
  - **`bundle update <gem> --patch --conservative` で更新する。** `Gemfile` に版の制約が無い gem は、オプションなしだと最新のメジャー版まで上がる（PR #144 では ransack が 4.4.1 → 6.0.1 になり、名前を挙げていない bigdecimal・uri も巻き込まれた）。`--patch` はパッチ版の範囲だけに、`--conservative` は名前を挙げた gem だけに絞る。advisory の対処がパッチ版で足りないとき（メジャー版・マイナー版を上げないと直らないとき）だけ `--patch` を外し、理由を PR に書く。
  - 更新後は `git diff Gemfile.lock` で、**変わったのが狙った gem の行だけか**を確かめる。
- **bundler-audit はローカル（開発コンテナ）では動かない**。脆弱性DBの取得に git が要るため。ローカルでは rspec / rubocop / brakeman と**アプリが実際に起動すること**まで確認し、脆弱性そのものの解消は**その PR の CI で確認する**。
- PR には **CVE 番号・影響する gem・Kotoe が実際にその機能を使っているか**を書く。使っていなくても CI が落ちる以上は更新するが、緊急度の判断材料になる。
- 前例：PR #52（rails-html-sanitizer の XSS）、PR #65（Rails 8.1.3.1 / CVE-2026-66066）、PR #140（crass 1.0.8）、PR #144（rack 3.2.8・ransack 4.4.4）。

## コーディング規約

### Rails（backend/）
- rubocop は `rubocop-rails-omakase` をベースに使用。**文字列はダブルクォート**（spec ファイルも含めプロジェクト全体で統一）。
- 自動生成ファイル（`db/schema.rb` など）は rubocop の対象外にする。
- Fat Model / Skinny Controller。複雑なロジックはモデルまたは PORO のサービスオブジェクトに寄せる。
- 論理削除は必ず `discard` を使う（`discarded_at`）。**物理削除しない**（他テーブルからの参照が壊れるため）。通常のクエリは `kept` スコープで未削除を対象にする。
  - **例外：トグル用の中間テーブル（`likes` / `favorites`）は物理削除する。** 理由は3つ。(1) `(user_id, 対象の id)` の複合ユニーク制約と両立せず、行を残すと同じ対象にいいね／お気に入りをし直せなくなる（`likes` は `(user_id, attempt_id)`、`favorites` は `(user_id, post_id)`）。(2) これらのテーブルには `discarded_at` が無く、`has_many ..., dependent: :destroy` も物理削除前提で書かれている。(3) 何からも参照されておらず、「取り消し」に記録を残す意味が無いため、上のルールの趣旨（参照が壊れる）が当てはまらない。
- N+1 に注意（`includes` を使う）。
- テストは RSpec：
  - model spec（関連・バリデーション・スコープ）、request spec（APIの入出力）、job spec（非同期）を用途に応じて。
  - 置き場所は `spec/models` / `spec/requests` / `spec/jobs` / `spec/lib`（`lib/` 配下の PORO）、ファクトリは `spec/factories`、共通ヘルパは `spec/support`（`rails_helper` が自動で読み込む）。
  - private メソッドは public メソッド経由でテストする。
  - FactoryBot を使う（`FactoryBot.create` ではなく `create` で呼べるよう設定済み）。
  - 関連・バリデーションの宣言は shoulda-matchers で1行で書く（`belong_to` / `have_many(...).dependent(...)` / `validate_presence_of` 等）。enum・スコープ・discard・複合ユニークなどの**振る舞い**は通常の `expect` で書く。

### Next.js（frontend/）
- App Router + TypeScript。`any` を避け、API レスポンスに型を付ける。
- API 呼び出しは共通クライアント（fetch ラッパ）経由に集約する。個別コンポーネントで直接 fetch を散らさない。
- サーバー状態とクライアント状態を混同しない。フォームやトグルはローカル状態で扱う。
- TailwindCSS のユーティリティで組む。デザインの意図は `docs/design_briefs.md` を参照。
- **XSS：React の自動エスケープを迂回しない。** Kotoe は公開 UGC（お題タイトル・描写文・
  ユーザー名）を表示するため、ここが最短の攻撃経路になる。`{value}` と普通に書く限り安全。
  - `dangerouslySetInnerHTML` は **eslint（`react/no-danger`）で禁止**。改行を反映したいだけなら
    `className="whitespace-pre-wrap"` を使う（`replace(/\n/g, "<br>")` は XSS になる）。
  - **`href` / `src` に変数を入れるときは検証を挟む。** ここは React がエスケープしないため
    `javascript:` が実行される。`src/lib/auth/safe-next-path.ts` が同じ問題への対処なので、
    形を揃えること（URL パーサはタブ・改行を解析前に除去するため、単純な前方一致では漏れる）。
  - トークンは `localStorage` に置いており、**XSS を踏めば盗まれる**前提で設計している
    （設計書 `2026-09-01-issue-7-1-api-client-auth-design.md`）。入口を作らないことが第一の防御。
    第二の防御は CSP（issue 8-5）。nonce とヘッダは `src/proxy.ts`、許可リストは
    `src/lib/security/csp.ts`。**外部から読み込むもの・通信先を足すときは `csp.ts` も直す**
    （漏れていると遮断モードで止まり、E2E が CSP 違反として落ちる）。

## テスト戦略
方針：**ロジックが集中するレイヤーに投資する**。ビジネスロジックは Rails 側にあるため RSpec が主戦場。フロントとバックの「つなぎ目」（CORS / JWT / ポーリング）は E2E で守る。

- **RSpec（主戦場）**：model spec（関連・バリデーション・スコープ・回数制限やソフトデリートのロジック）、request spec（API入出力）、job spec（生成ジョブ）を厚く書く。
- **Playwright（E2E）**：少数精鋭。対象は①コアループ（ログイン→お題閲覧→描写→生成→即公開→比較→いいね）と②認証フロー（登録・ログイン・ログアウト・未認証時のガード）。網羅よりつなぎ目の担保を優先する。
  - 置き場は **`e2e/tests/`**（専用の `package.json`）。ローカルは **`e2e/scripts/run-local.sh [playwright の引数]`**。開発環境（3000/3001）と並べて、専用の Rails（3100）と Next.js 本番ビルド（3101）・専用 DB（`kotoe_e2e`、毎回作り直す）を立てて回す。Cloudinary は `kotoe/e2e/local-<時刻>` に上げ、終了時に消す。
  - **CI でも PR ごと・main への push ごとに回る**（ジョブ `e2e (playwright)`）。fork の PR は Secrets が渡らないので飛ばす。Dependabot の PR は Dependabot 用の Secret `CLOUDINARY_URL`（Settings → Secrets and variables → Dependabot）を使う。
  - 初回だけ `cd e2e && npm ci && npx playwright install chromium chromium-headless-shell`（1.65 は両方必要）。
  - `run-local.sh` の前提：開発用イメージ `kotoe-backend` があること（無ければ一度 `docker compose build backend`）。backend-e2e は entrypoint を差し替えて `bundle install` を走らせないため、**Gemfile を変えたら先に開発の backend を一度起動して**（`docker compose up -d backend`）gem を入れておく。
- **フロント単体テスト**：**MVP では導入しない**（フロントは表示と配線が中心で、単体テストが独自に守れる領域が薄いため）。ただし、UIから切り出せる純粋なロジック（例：生成ステータスのポーリング処理のカスタムフック、ユーティリティ関数）が生まれたら、**その部分にだけ Vitest** を後付けする（issue 7-1 で導入済み）。**Jest は採用しない**。React Testing Library でのコンポーネント結合テストも E2E と役割が被るため見送り。
  - 置き場所は **`frontend/test/`** に集約し、**`src/` の構造を写す**（`src/lib/auth/token-store.ts` → `test/lib/auth/token-store.test.ts`）。ソースへの併置ではなく分離ツリーにするのは、backend の `spec/` が `app/` を写しているのと揃えるため。対象の指定は `frontend/vitest.config.mts` の `include`。
  - `window` が無い状態（SSR）を検査するテストは、ファイル先頭に `// @vitest-environment node` を書いて node 環境に切り替える（既定は jsdom）。
- 例外的にテストを追加したくなった場合は、上記方針との整合を確認してから提案すること。

## メッセージ・エラー・i18n の責務
原則：**ルールの判定はバック、見せ方（文言・トースト・翻訳）はフロント**。文言をフロント/バックで二重に持たない。

- **フラッシュメッセージ（"投稿しました" 等の成功通知）**：フロントの責務。API 構成なので **Rails の `flash` は使わない**（flash は HTML を描画するモノリス用）。UIイベントへの反応としてフロントがトーストを出す。
- **バリデーション／業務ルールのエラー**（必須項目、生成回数上限、不適切画像など）：判定は**バック（Rails のモデル/サービス）**。ルールの正はバックが持ち、フロントで再実装しない。バックは**エラーコード**（例：`generation_limit_reached`）＋補助情報を JSON で返す。
- **通信・UI操作のエラー**（ネットワーク不通、5xx、送信前のクライアントバリデーション）：フロントの責務。フロントが文言を持つ。
- **i18n**：**フロントに集約**する。バックは表示用の文言ではなく**エラーコードを返し**、フロント側の辞書で翻訳・表示する（将来の多言語化もフロントで完結できる）。当面 Kotoe は日本語単言語だが、この方針で文言管理を一本化しておく。

## ドメインの重要ルール（必守）
- **描写の2ボタン**：「保存」＝下書き（status: draft）を作成/更新。「画像を生成」＝生成ジョブ起動。
- **Attempt の status**：`draft → generating → published(=即公開) → (failed)`。生成が成功したら**即公開**（結果を見てから公開を選ぶ導線は作らない）。
- **生成回数**：生成はジョブ enqueue 時に1日の上限を消費する。**削除しても回数は戻さない**（無限リトライ防止とコスト対策）。
- **セキュリティ**：画像生成API・Cloudinary 等の**キーは必ずサーバー（Rails）側のみ**に置く。フロントに出さない。個人情報・秘密情報をログやURLパラメータに出さない。
- **認証**：Vercel↔Render は別ドメイン。cookie 共有ではなく JWT を Authorization ヘッダで運ぶ。CORS の許可オリジンは環境変数化。
- **モデレーション**：投稿・生成画像は公開UGC。通報の記録を残す（ここでもソフトデリート）。

## よく使うコマンド（想定）
```bash
docker compose up            # 開発環境の起動
docker compose exec backend bin/rails db:migrate
# テスト用DB（kotoe_test）の作成・更新。初回と、マイグレーション追加後に実行する。
docker compose exec -e RAILS_ENV=test backend bin/rails db:prepare
docker compose exec backend bundle exec rspec
docker compose exec backend bundle exec rubocop
docker compose exec frontend npm run dev
e2e/scripts/run-local.sh   # E2E（Playwright）。開発環境と並べて動く
```

## やらないこと
- main への直接コミット / 無断の force push。
- 物理削除の実装（必ず discard）。
- APIキーや秘密情報をフロント・リポジトリ・ログに含めること。
- 1つの PR に複数 issue を詰め込むこと。
