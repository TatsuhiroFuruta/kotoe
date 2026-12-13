# issue 7-6c 自分のお題を削除する 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 投稿した人が自分のお題をマイページとお題詳細から論理削除でき、生成中にお題が消えた挑戦者には案内のトースト（info）が出るようにする。

**Architecture:** バックエンドは変えない（`DELETE /api/posts/:id` は 3-2 で実装済み）。7-6b の `DeleteAttemptButton` の中身を
エンドポイントと文言を受け取る共通部品 `DeleteButton` に移し、挑戦・お題の両方で使う。トーストに `info` の種類を足し、
お題詳細は「公開を受けた取り直しが 404」のときだけ `toast.info` を出す。

**Tech Stack:** Next.js 16（App Router）・TypeScript・Tailwind・Vitest

**Spec:** `docs/superpowers/specs/2026-12-13-issue-7-6c-delete-post-design.md`

## Global Constraints

- バックエンドは変更しない。
- 文言（意味を変えない範囲で直してよい）：
  - 確認ダイアログの見出し「このお題を削除しますか？」
  - 注記「お題一覧とお題の詳細からは見えなくなります。挑戦した人の画像と挑戦詳細は残ります」
  - 成功トースト「お題を削除しました」
  - 案内トースト「お題は削除されましたが、生成した画像はマイページの『自分の挑戦』から見られます」
- info トーストは 8 秒、アイコンは中立の色（`text-ink-muted`）、読み上げの接頭辞は「お知らせ：」。
- 削除の 404 は成功と同じに扱う。401 はダイアログを閉じるだけ（理由のトーストは api.ts が出す）。7-6b 決定 4・5 のまま。
- お題詳細の削除後は `router.replace(mypageHref({ tab: "posts" }))`。
- `dangerouslySetInnerHTML` 禁止。UGC は `{value}` のまま。
- コマンドは `docker compose exec frontend ...`（ホストのポート：backend 3000、frontend 3001）。
- ブランチは `feature/issue-7-6c`（作成済み。設計書は 870d1ee でコミット済み）。`git checkout` は使わない。
- コミットの末尾は `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` で止める（`Claude-Session:` を書かない）。

## Review Focus

- **StrictMode で案内トーストが出ない／2 回出る**：開発環境では effect が 2 回走り、1 回目は中断される。「公開を受けた取り直し」の印を effect の開始時に消すと、中断された 1 回目が印を食い、2 回目でトーストが出ない。Task 5 は印を**中断されずに応答を受けた時点**で消す。ブラウザ確認（開発環境＝StrictMode）で 1 回だけ出ることを見る。
- **案内トーストが関係ない 404 で出る**：お題詳細を直接開いたら消えていた・並び替え中に消えた、では出さない。Task 5 のブラウザ確認で、消したお題の URL を直接開いて出ないことを見る。
- **共通化で 7-6b が壊れる**：挑戦詳細で消したあと、移り先の読み込み中にボタンが押せないまま（`deleted`）か、ダイアログのフォーカスが「削除」に戻るか。Task 2 のブラウザ確認で 7-6b の 3 か所を押す。
- **他人のお題に削除が出る**：お題詳細で `auth.status === "authenticated"` を確かめずに `user.id` を比べると型で止まるが、未ログイン・別ユーザーで出ないことは Task 4 のブラウザ確認で直接ロードも含めて見る。
- **マイページの最後の 1 枚**：2 ページ目の唯一のお題を消すと 1 ページ目へ移り、統計の投稿数が減る。Task 3 のブラウザ確認で見る。

---

### Task 1: トーストに info を足す

**Files:**
- Modify: `frontend/src/lib/toast/toast-store.ts`
- Modify: `frontend/src/components/ui/toast-viewport.tsx`
- Test: `frontend/test/lib/toast/toast-store.test.ts`

**Interfaces:**
- Produces：`ToastType = "success" | "error" | "info"`、`toast.info(message: string): void`

- [ ] **Step 1: テストを足す**（既存の success / error のテストの並びに置く）

```ts
  it("info で追加したトーストに type が付く", () => {
    toast.info("お知らせ");

    expect(toastStore.get()).toEqual([
      { id: expect.any(Number), type: "info", message: "お知らせ" },
    ]);
  });

  it("info は 8 秒表示される（4 秒では消えない）", () => {
    toast.info("お知らせ");

    vi.advanceTimersByTime(7999);
    expect(toastStore.get()).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(toastStore.get()).toHaveLength(0);
  });

  it("上限を超えたら info より先に success を捨てる", () => {
    toast.info("お知らせ");
    toast.success("a");
    toast.success("b");
    toast.success("c");

    expect(toastStore.get().map((item) => item.message)).toEqual(["お知らせ", "b", "c"]);
  });
```

- [ ] **Step 2: 失敗を確かめる**

  Run: `docker compose exec frontend npm test -- test/lib/toast/toast-store.test.ts`
  Expected: FAIL（`toast.info is not a function`）

- [ ] **Step 3: 実装する**
  - `toast-store.ts`：`ToastType` に `"info"`、`DURATION_MS` に `info: 8000`、`toast.info` を足す。`DURATION_MS` のコメントに「info も読んで判断が要る案内なので 8 秒」、`toast` のコメントに info の使い道（失敗ではないが読んでほしい案内）を書き足す。
  - `toast-viewport.tsx`：`TYPE_LABEL` に `info: "お知らせ："`。`ToastIcon` は種類ごとの色とパスを `Record<ToastType, …>` で引く形にし、info は `text-ink-muted` の丸に「i」（下のパス）。

```tsx
d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-11a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 012 0v5a1 1 0 11-2 0V9z"
```

- [ ] **Step 4: 通ることを確かめる**

  Run: `docker compose exec frontend npm test && docker compose exec frontend npx tsc --noEmit && docker compose exec frontend npm run lint`
  Expected: すべて PASS・エラー 0

- [ ] **Step 5: コミット**

```bash
git add frontend/src/lib/toast/toast-store.ts frontend/src/components/ui/toast-viewport.tsx frontend/test/lib/toast/toast-store.test.ts
git commit -m "feat: トーストに info（中立・8 秒）を足す"
```

### Task 2: 削除ボタンを共通部品にする

**Files:**
- Create: `frontend/src/components/ui/delete-button.tsx`
- Modify: `frontend/src/components/attempts/delete-attempt-button.tsx`

**Interfaces:**
- Produces：

```ts
export function DeleteButton(props: {
  /** DELETE を送るパス（例：`/api/posts/12`） */
  apiPath: string;
  /** 確認ダイアログの見出し */
  title: string;
  /** 確認ダイアログの注記。無ければ出さない */
  note?: string;
  /** 成功トーストの文言 */
  doneMessage: string;
  onDeleted: () => void;
}): JSX.Element
```

- [ ] **Step 1: `DeleteButton` を作る**
  `DeleteAttemptButton` の state・`handleConfirm`・JSX をそのまま移し、`/api/attempts/${attemptId}` を `apiPath` に、`copy.*` を props に置き換える。コメント（404 を成功扱い・ref の連打止め・`deleted` でボタンを押せなくする理由・フォーカスの復元）も一緒に移す。`fallbackErrorMessage` は `lib/attempts/attempt-messages` からそのまま import する。

- [ ] **Step 2: `DeleteAttemptButton` を包みにする**
  props（`attemptId` / `kind` / `onDeleted`）は変えず、`COPY[kind]` と `attemptId` から `DeleteButton` に渡すだけにする。呼ぶ側（`my-attempt-card.tsx`・`draft-card.tsx`・`attempt-detail.tsx`）は変えない。

- [ ] **Step 3: 型検査・lint**

  Run: `docker compose exec frontend npx tsc --noEmit && docker compose exec frontend npm run lint && docker compose exec frontend npm test`
  Expected: エラー 0・PASS

- [ ] **Step 4: ブラウザで 7-6b の回帰を見る**（http://localhost:3001）
  - マイページ「自分の挑戦」「下書き」で削除 → ダイアログの見出し・注記（下書きは注記なし）・成功トーストが今までどおり、カードが消える
  - 「やめる」と Esc でダイアログを閉じると「削除」にフォーカスが戻る
  - 挑戦詳細で削除 → 「自分の挑戦」タブへ移る

- [ ] **Step 5: コミット**

```bash
git add frontend/src/components/ui/delete-button.tsx frontend/src/components/attempts/delete-attempt-button.tsx
git commit -m "refactor: 挑戦の削除ボタンの中身を共通の DeleteButton に移す"
```

### Task 3: マイページ「投稿したお題」から削除する

**Files:**
- Modify: `frontend/src/lib/posts/post-messages.ts`
- Create: `frontend/src/components/posts/delete-post-button.tsx`
- Modify: `frontend/src/components/mypage/mypage-list.tsx`（`ListResults` のお題カードの下）

**Interfaces:**
- Consumes：Task 2 の `DeleteButton`
- Produces：
  - `post-messages.ts`：`DELETE_POST_TITLE`・`DELETE_POST_NOTE`・`POST_DELETED_MESSAGE`（文言は Global Constraints のとおり）
  - `DeletePostButton({ postId: number; onDeleted: () => void })`（`apiPath` は `` `/api/posts/${postId}` ``）

- [ ] **Step 1: 文言と `DeletePostButton` を足す**

- [ ] **Step 2: マイページに置く**
  `query.tab === "posts"` のブロックの `EditPostTitleButton` の隣（`flex justify-end gap-2`）に `<DeletePostButton postId={post.id} onDeleted={() => onDeleted(itemCount)} />`。

- [ ] **Step 3: 型検査・lint**

  Run: `docker compose exec frontend npx tsc --noEmit && docker compose exec frontend npm run lint`
  Expected: エラー 0

- [ ] **Step 4: ブラウザで確かめる**
  - 「投稿したお題」で削除 → ダイアログの文言、成功トースト、カードが消え、統計の投稿数が 1 減る
  - お気に入りタブには削除が出ない
  - 2 ページ目の唯一のお題を消すと 1 ページ目へ移る（13 件以上投稿したユーザーで）
  - 別のタブで同じお題を先に消してから押す → 成功として扱われる
  - 消したお題が `/posts` に出ず、`/posts/<id>` は「お題が見つかりませんでした」

- [ ] **Step 5: コミット**

```bash
git add frontend/src/lib/posts/post-messages.ts frontend/src/components/posts/delete-post-button.tsx frontend/src/components/mypage/mypage-list.tsx
git commit -m "feat: マイページの投稿したお題から削除できるようにする"
```

### Task 4: お題詳細から削除する（投稿者本人だけ）

**Files:**
- Modify: `frontend/src/components/posts/post-hero.tsx`
- Modify: `frontend/src/components/posts/post-detail.tsx`

**Interfaces:**
- Consumes：Task 3 の `DeletePostButton`
- Produces：`PostHero` に `onDeleted: () => void` を足す

- [ ] **Step 1: `PostHero` に削除を出す**
  `useAuth()` で `auth.status === "authenticated" && auth.user.id === post.user.id` のときだけ、`FavoriteButton` の隣（同じ行に `flex gap-2`）に `<DeletePostButton postId={post.id} onDeleted={onDeleted} />`。`PostHero` は今サーバー/クライアントの指定が無い（`PostDetail` から読まれる）ので、`useAuth` を使うなら先頭に `"use client"` を足す。

- [ ] **Step 2: `PostDetail` から移り先を渡す**
  `onDeleted={() => router.replace(mypageHref({ tab: "posts" }))}`。replace の理由（「戻る」で消したお題に戻さない、7-6b 決定 4 と同じ）をコメントに書く。

- [ ] **Step 3: 型検査・lint**

  Run: `docker compose exec frontend npx tsc --noEmit && docker compose exec frontend npm run lint`
  Expected: エラー 0

- [ ] **Step 4: ブラウザで確かめる**（各項目で、一覧からの遷移と URL の直接ロードの両方）
  - 投稿者本人：削除が出る。消すと「投稿したお題」に移り、ブラウザの「戻る」で消したお題の画面に戻らない（戻っても「お題が見つかりませんでした」）
  - 別のユーザー・未ログイン：削除が出ない
  - 消したお題についた他の人の挑戦の詳細が開ける（4-7）

- [ ] **Step 5: コミット**

```bash
git add frontend/src/components/posts/post-hero.tsx frontend/src/components/posts/post-detail.tsx
git commit -m "feat: お題詳細から投稿者本人がお題を削除できるようにする"
```

### Task 5: 生成中にお題が消えたときの案内

**Files:**
- Modify: `frontend/src/lib/attempts/attempt-messages.ts`
- Modify: `frontend/src/components/posts/post-detail.tsx`

**Interfaces:**
- Consumes：Task 1 の `toast.info`
- Produces：`attempt-messages.ts` の `POST_DELETED_DURING_GENERATION_MESSAGE`（文言は Global Constraints のとおり）

- [ ] **Step 1: 文言を足す**

- [ ] **Step 2: 公開を受けた取り直しを覚える**
  `PostDetail` に `const awaitingPublishRefetchRef = useRef(false)`。`AttemptComposer` の `onPublished` を、印を立ててから `retry()` を呼ぶ関数にする。

  取得の effect の中で、次の形にする（StrictMode の 2 回目の実行と、中断された取得のどちらでも印を失わないため）：

```ts
const fromPublish = awaitingPublishRefetchRef.current; // 開始時には読むだけ。ここで消さない
apiFetch(...)
  .then((data) => {
    awaitingPublishRefetchRef.current = false;
    ...
  })
  .catch((error) => {
    if (controller.signal.aborted) return; // 中断したものは印を残す
    awaitingPublishRefetchRef.current = false;
    if (error instanceof ApiError && error.status === 404 && fromPublish) {
      toast.info(POST_DELETED_DURING_GENERATION_MESSAGE);
    }
    ...
  });
```

  ref を effect の中で読むことの lint（`react-hooks`）に引っかかる場合は、理由のコメントとともに最小の形で回避する（描画には使わない値なので ref でよい）。

- [ ] **Step 3: 型検査・lint・テスト**

  Run: `docker compose exec frontend npx tsc --noEmit && docker compose exec frontend npm run lint && docker compose exec frontend npm test`
  Expected: エラー 0・PASS

- [ ] **Step 4: ブラウザで確かめる**（開発環境＝StrictMode のまま）
  - ユーザー A のお題に、ユーザー B（別のブラウザプロファイルかシークレットウィンドウ）が描写して「画像を生成」。生成中に A がお題詳細から削除する
  - B の画面が「お題が見つかりませんでした」に切り替わり、info のトースト（中立の色・案内文）が**1 回だけ**出る。8 秒で消える
  - B のマイページ「自分の挑戦」から、その挑戦の詳細と画像が開ける
  - 消したお題の URL を直接開く・並び替えを押す、ではトーストが出ない
  - 開発環境の生成が速すぎて間に合わないときは、生成ジョブのダミーの待ち時間（`backend` の開発用設定）を確かめてから行う。待ち時間を変えた場合は確認後に戻す

- [ ] **Step 5: コミット**

```bash
git add frontend/src/lib/attempts/attempt-messages.ts frontend/src/components/posts/post-detail.tsx
git commit -m "feat: 生成中にお題が削除されたら、画像の見られる場所を案内する"
```

### Task 6: backlog の更新と全体の確認

**Files:**
- Modify: `docs/issues_backlog.md`（7-6c の項）
- Modify: `docs/superpowers/plans/2026-11-15-issue-8-2b-final-check.md`（お題の後片付けの手順）

- [ ] **Step 1: backlog の 7-6c に書き足す**
  設計書のパスと、決めたこと（info トースト＝ユーザー 2026-12-13、削除後の移り先＝マイページ「投稿したお題」、削除ボタンの共通化）。🟢 と完了の印は本番確認の後の別 PR で付ける（これまでの issue と同じ）。

- [ ] **Step 2: 8-2b の確認手順を直す**
  API を直接呼んでお題を消す手順を、マイページ（またはお題詳細）の「削除」から消す手順に置き換える。

- [ ] **Step 3: 全体の確認**

  Run: `docker compose exec frontend npx tsc --noEmit && docker compose exec frontend npm run lint && docker compose exec frontend npm test`
  Run: `docker compose exec backend bundle exec rspec && docker compose exec backend bundle exec rubocop`（変更は無いが CI と同じものを通す）
  Run: `e2e/scripts/run-local.sh`
  Expected: すべて PASS

- [ ] **Step 4: コミット**

```bash
git add docs/issues_backlog.md docs/superpowers/plans/2026-11-15-issue-8-2b-final-check.md
git commit -m "docs: 7-6c の決定を backlog に書き足し、8-2b の後片付けを画面からの削除にする"
```

- [ ] **Step 5: push の前に `/code-review high` を通す**（最終レビューとは別に。指摘を直したら差分に再度かける）
