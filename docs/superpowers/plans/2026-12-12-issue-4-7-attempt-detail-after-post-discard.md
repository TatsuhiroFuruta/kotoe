# issue 4-7 削除済みのお題についた挑戦の詳細を開けるようにする 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** お題を論理削除しても、そのお題についた公開済みの挑戦の詳細（`/attempts/[id]`）が誰でも開け、本人はダウンロードできるようにする。

**Architecture:** `GET /api/attempts/:id` が削除済みのお題も引き、`post` に `discarded` を付けて返す（削除済みは `PostSummarySerializer` の形）。
フロントは `AttemptShowResponse.post` を `discarded` で見分ける合併型にし、挑戦詳細とマイページの挑戦カードを描き分ける。

**Tech Stack:** Rails 8.1（API モード）・RSpec ／ Next.js 16（App Router）・TypeScript・Tailwind

**Spec:** `docs/superpowers/specs/2026-12-12-issue-4-7-attempt-detail-after-post-discard-design.md`

## Global Constraints

- 削除済みのお題では `title` と `image_public_id` を必ず null にする（`PostSummarySerializer` をそのまま使う。独自に組み立てない）。
- 見せる挑戦の条件（`visible_attempt`）は変えない。下書き・生成中・失敗は本人にだけ返る。
- いいね API（`POST/DELETE /api/attempts/:id/like`）・`PATCH`・`POST :generate`・`DELETE` は変えない。
- 文言（そのまま使う）：見出し「こちらのお題は削除済みです」、元画像の枠「元画像は表示できません」、戻り先「← お題を探す」。
- 文字列はダブルクォート（rubocop-rails-omakase）。UGC は `{value}` のまま置く（`dangerouslySetInnerHTML` 禁止）。
- コマンドは `docker compose exec backend ...` / `docker compose exec frontend ...`（ホストのポート：backend 3000、frontend 3001）。
- ブランチは `feature/issue-4-7`（作成済み。設計書は 13d47f9 でコミット済み）。`git checkout` は使わない。
- コミットの末尾は `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` で止める（`Claude-Session:` を書かない）。

## Review Focus

- **伏せ忘れ**：削除済みのお題の `post` に `user`・`attempts_count`・`created_at` など `PostSerializer` のキーが混ざると、取り下げたお題の情報が残る。Task 1 の spec は `post` を `eq` で丸ごと比べる。
- **見せる条件が広がる**：お題が削除済みのとき、他人の下書き・削除済みの挑戦が 404 のままか。Task 1 の spec で両方を押さえる。
- **型の絞り忘れ**：削除済みの `post` で `post.title` / `post.image_public_id` を読むと、無題・画像なしのお題と同じ見え方になり気づけない。Task 2 の型は `discarded: true` 側にこれらを持たせない（`tsc` が止める）。
- **いいねボタンが残る**：残すと押すたびに 404 →「この挑戦は削除されました」のトーストが出て、挑戦は見えているのに矛盾する。Task 3 のブラウザ確認で見る。
- **生成中のポーリング**：生成中にお題を消すと、これからは結果がそのまま表示される（設計書）。表示中のお題詳細の画面が崩れないことを Task 4 のブラウザ確認で見る。

---

### Task 1: API が削除済みのお題の挑戦を返す

**Files:**
- Modify: `backend/app/controllers/api/attempts_controller.rb`（`show`）
- Test: `backend/spec/requests/api/attempts_spec.rb`（`describe "GET /api/attempts/:id"`）

**Interfaces:**
- Produces：`GET /api/attempts/:id` の `post` は次のどちらか。
  - 削除済み：`{ "id" => Integer, "title" => nil, "image_public_id" => nil, "discarded" => true }`（キーはこの 4 つだけ）
  - 通常：今のキー（`id, title, image_public_id, user, attempts_count, likes_count, favorited, created_at`）＋ `"discarded" => false`

- [ ] **Step 1: spec を書き換える**

  今の `it "お題が削除されていたら 404"`（show の中）を消し、次の 3 本を足す。既存の「公開済みの挑戦は未認証でも取得でき…」の `post` の `include` に `"discarded" => false` を足す。

```ruby
    # 4-7：お題を消しても、挑戦した人の作品と共有リンクは残す。タイトルと元画像は伏せる。
    it "お題が削除されていても、公開済みの挑戦は未認証で取得でき、post は伏せた形になる" do
      attempt = create(:attempt, :published, user: user, post: post_record)
      post_record.discard!

      get "/api/attempts/#{attempt.id}"

      expect(response).to have_http_status(:ok)
      expect(response.parsed_body["attempt"]).to include("id" => attempt.id, "status" => "published")
      expect(response.parsed_body["post"]).to eq(
        "id" => post_record.id, "title" => nil, "image_public_id" => nil, "discarded" => true
      )
    end

    it "お題が削除されていても、他人の下書きは 404" do
      others = create(:attempt, post: post_record)
      post_record.discard!

      get "/api/attempts/#{others.id}", headers: auth_headers(token)

      expect(response).to have_http_status(:not_found)
    end

    it "お題が削除されていても、削除済みの挑戦は 404" do
      attempt = create(:attempt, :published, user: user, post: post_record)
      attempt.discard!
      post_record.discard!

      get "/api/attempts/#{attempt.id}", headers: auth_headers(token)

      expect(response).to have_http_status(:not_found)
    end
```

- [ ] **Step 2: 失敗を確かめる**

  Run: `docker compose exec backend bundle exec rspec spec/requests/api/attempts_spec.rb -e "GET /api/attempts/:id"`
  Expected: 1 本目（伏せた形）が 404 で FAIL、既存の 1 本が `discarded` が無くて FAIL。下書き・削除済みの 2 本は PASS。

- [ ] **Step 3: `show` を直す**

  お題を `Post.includes(:user).with_counts.find(attempt.post_id)`（`kept` を外す）で引き、
  `post.discarded?` なら `PostSummarySerializer.call(post)`、そうでなければ `PostSerializer.call(post, favorited: favorited?(post)).merge(discarded: false)`。
  分岐は private メソッド `show_post_json(post)` に切り出し、なぜ削除済みも返すか（4-7）と、`PostSerializer` に `discarded` を足さない理由（一覧・詳細には削除済みが出ない）をコメントで添える。

- [ ] **Step 4: 通ることを確かめる**

  Run: `docker compose exec backend bundle exec rspec spec/requests/api/attempts_spec.rb`
  Expected: すべて PASS

- [ ] **Step 5: 全体と rubocop**

  Run: `docker compose exec backend bundle exec rspec && docker compose exec backend bundle exec rubocop`
  Expected: 0 failures、no offenses

- [ ] **Step 6: コミット**

```bash
git add backend/app/controllers/api/attempts_controller.rb backend/spec/requests/api/attempts_spec.rb
git commit -m "feat(api): 削除済みのお題についた公開済みの挑戦も GET /api/attempts/:id で返す

Refs #185

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: 型を合併型にする

**Files:**
- Modify: `frontend/src/types/api.ts`（`AttemptShowResponse` の近く）

**Interfaces:**
- Consumes：Task 1 の `post` の形。
- Produces：

```ts
/** GET /api/attempts/:id の post（4-7）。削除済みならタイトルと元画像は無い */
export type DiscardedAttemptPost = { id: number; discarded: true };
export type AttemptShowPost = (PostSummary & { discarded: false }) | DiscardedAttemptPost;
export type AttemptShowResponse = { attempt: Attempt; post: AttemptShowPost };
```

  `DiscardedAttemptPost` には `title` / `image_public_id` を持たせない（API は null を返すが、読む理由が無く、読めば無題のお題と区別できなくなるため。型で読めなくする）。

- [ ] **Step 1: 型を変える**
- [ ] **Step 2: 型検査で壊れる箇所を出す**

  Run: `docker compose exec frontend npx tsc --noEmit`
  Expected: `attempt-detail.tsx`（`post.title`・`AttemptComparison` に渡す箇所）でエラー。`draft-resume.ts`（`post.id` だけ読む）・`poll-attempt.ts`（`attempt` だけ読む）はエラーにならない。エラーは Task 3 で直すので、このタスクではコミットしない（Task 3 と一緒にコミットする）。

---

### Task 3: 挑戦詳細の描き分け

**Files:**
- Modify: `frontend/src/components/attempts/attempt-detail.tsx`
- Modify: `frontend/src/components/attempts/attempt-comparison.tsx`

**Interfaces:**
- Consumes：Task 2 の `AttemptShowPost`。
- Produces：`AttemptComparison({ post, attempt }: { post: AttemptShowPost; attempt: Attempt })`

- [ ] **Step 1: `AttemptComparison` を直す**

  `post.discarded` なら左側を、同じ寸法の空枠（`role="img"`、`aria-label="元画像は表示できません"`）の中央に「元画像は表示できません」を出す形にする。caption は「お題」のまま。通常時は今のまま。

- [ ] **Step 2: `AttemptDetail` を直す**

  `post.discarded` のとき：
  - 戻りリンクを `postsHref()` へ、文言「← お題を探す」
  - `<h1>` を「こちらのお題は削除済みです」
  - `LikeButton` を出さない（「いいね N」の表示は残す）。`likeOverride` は削除済みのとき使われないが、分岐を増やさずそのまま残してよい
  - リンクのコピー・ダウンロード・削除は今と同じ条件で出す
  - `AttemptNotPublished` に `post` を渡し、削除済みなら「お題に戻る」リンクを出さない（文言「この挑戦はまだ公開されていません」はそのまま）

- [ ] **Step 3: 型検査・lint・Vitest**

  Run: `docker compose exec frontend npx tsc --noEmit && docker compose exec frontend npm run lint && docker compose exec frontend npm test`
  Expected: エラー 0、Vitest すべて PASS

- [ ] **Step 4: ブラウザで確かめる（ローカル）**

  開発 DB で、別のユーザーの公開済みの挑戦が 1 件以上ついたお題を用意し、お題の投稿者で `DELETE /api/posts/:id` を呼ぶ（画面はまだ無いので、ブラウザのコンソールから `fetch` で。7-6c で画面ができる）。そのうえで `/attempts/<id>` を
  - 未ログイン：見出し・空枠・いいね数が出て、いいねボタン・ダウンロード・削除が出ない
  - 挑戦した本人：ダウンロード・削除が出る。ダウンロードで PNG が保存できる
  - 別のユーザー：いいねボタンが出ない
  - `/posts` と `/posts/<お題の id>` に、そのお題も挑戦も出ない（お題詳細は 404）

  元画像の縦横比は関係しない（伏せるため）が、再現画像の表示が崩れないことは見る。

- [ ] **Step 5: コミット（Task 2 と一緒に）**

```bash
git add frontend/src/types/api.ts frontend/src/components/attempts/attempt-detail.tsx frontend/src/components/attempts/attempt-comparison.tsx
git commit -m "feat(front): 削除済みのお題についた挑戦の詳細を、お題を伏せて表示する

Refs #185

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: マイページの挑戦カードをリンクに戻す・ドキュメント

**Files:**
- Modify: `frontend/src/components/mypage/my-attempt-card.tsx`
- Modify: `docs/issues_backlog.md`

- [ ] **Step 1: `MyAttemptCard` を直す**

  `post.discarded` でもリンク（`attemptDetailHref`）の形にする。削除済み用の分岐（リンクなしの `<article>`）を消し、冒頭のコメント（「お題が削除済みのときはリンクにしない…」）を、4-7 で挑戦詳細が開けるようになったので常にリンクにする、という内容に書き直す。「お題は削除されました」の表示と `myAttemptCardLabel` はそのまま。

- [ ] **Step 2: 型検査・lint**

  Run: `docker compose exec frontend npx tsc --noEmit && docker compose exec frontend npm run lint`
  Expected: エラー 0

- [ ] **Step 3: ブラウザで確かめる**

  Task 3 で消したお題に挑戦した本人でマイページ「自分の挑戦」を開き、カードから挑戦詳細へ移れる。削除ボタンを押しても挑戦詳細へ移らない（ボタンはリンクの外）。
  生成中にお題を消した場合：お題詳細で「画像を生成」を押し、生成中にコンソールからお題を削除する。結果がそのまま表示され、画面が崩れない（Review Focus）。

- [ ] **Step 4: backlog を直す**

  - 4-6 の後ろに `### 🟢 4-7. 削除済みのお題についた挑戦の詳細を開けるようにする` を足す（GitHub #185、依存：4-4・6-3・7-4、設計書のパス、決めたこと 1〜4 を 1 行ずつ、完了条件）
  - 4-4 の「塞げている経路」の `GET /api/attempts/:id … 404` の行に「→ 4-7 で、公開済みの挑戦はお題が削除済みでも返すように変えた」と書き足す。「生成が成功しても…本人のマイページ以外からは見られない」の段落にも同じ注記
  - 6-3 の `me/attempts` の補足に、4-7 で挑戦詳細へのリンクに戻したことを 1 行
  - 7-6c の依存に 4-7 を足し、確認ダイアログでは「挑戦した人の画像と挑戦詳細は残る」と伝えることにした（2026-12-12）と書き足す
  - 末尾の「公開前にやること」の表に `4-7 削除済みお題の挑戦詳細 | 7-6c でお題を消したとき、挑戦した人の作品が開けなくならないように（2026-12-12 追加）` を 7-6c の上に足す

- [ ] **Step 5: コミット**

```bash
git add frontend/src/components/mypage/my-attempt-card.tsx docs/issues_backlog.md
git commit -m "feat(front): 削除済みのお題についた自分の挑戦カードも挑戦詳細へのリンクにする

backlog に 4-7 を足し、4-4・6-3・7-6c の記述を合わせる。

Refs #185

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: 仕上げの確認

- [ ] **Step 1: E2E**

  Run: `e2e/scripts/run-local.sh`
  Expected: すべて PASS（コアループに影響が無い）

- [ ] **Step 2: レビュー**

  push の前に `/code-review high` を通す。指摘を直したら、その差分にもう一度かける。

- [ ] **Step 3: PR**

  本文は `Refs #185`（完了条件に本番での確認を含むので、8-14 の PR #181 と同じく、マージ・デプロイ後に確かめてから手動で閉じる）。起動時に要る環境変数の追加は無い。
