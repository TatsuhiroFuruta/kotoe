# issue 8-3（一部） サイト共通の OGP 画像 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Kotoe のどのページの URL を貼っても、共通の紹介画像付きのカードが出るようにする。

**Architecture:** HTML/CSS で組んだ画像を Playwright で PNG に書き出し、Next.js のファイル規約
（`opengraph-image.png`）で配信する。`layout.tsx` には `openGraph` の共通項目だけを足す。

**Tech Stack:** Next.js 16.2.10、`e2e/` に既にある Playwright（依存の追加なし）

**Spec:** `docs/superpowers/specs/2026-12-26-issue-8-3-ogp-image-design.md`

## Global Constraints

- 画像は 1200×630 の PNG。色は `globals.css` のトークンと同じ値。
- `metadataBase` は足さない。`openGraph.title` は書かない（各ページの `title` を使わせる）。
- 8-3 は完了させない。PR は `Refs #31`。

## Review Focus

- 自分の `metadata` を持つ下層ページ（`/posts` など）でも画像が付き、`og:title` はそのページのもの。
- 404 のお題の URL でも HTML に共通の画像が付く（取得はクライアントなので同じ経路）。
- 画像の URL が、ログインや CSP に関係なく 200 と `image/png` を返す。

### Task 1: 画像を作って組み込む

**Files:**
- Create: `docs/assets/ogp/ogp.html`、`docs/assets/ogp/render.cjs`
- Create: `frontend/src/app/opengraph-image.png`、`frontend/src/app/opengraph-image.alt.txt`
- Modify: `frontend/src/app/layout.tsx`（`metadata`）、`docs/issues_backlog.md`（8-3 に済んだ範囲を記す）

- [x] **Step 1:** 変更前の本番ビルドで `/`・`/posts`・`/posts/1` に `og:image` が無いことを確かめる。
- [x] **Step 2:** `node docs/assets/ogp/render.cjs` が `frontend/src/app/opengraph-image.png` を書き出す。
- [x] **Step 3:** 代替テキストと `openGraph: { type: "website", siteName: "Kotoe（言絵）", locale: "ja_JP" }` を足す。
- [x] **Step 4:** 本番ビルドで 3 ページの HTML に `og:image`（1200×630）・`og:image:alt`・ページごとの
  `og:title`・`twitter:card=summary_large_image` が出て、画像が 200・`image/png` で返る。
  `VERCEL_ENV=production VERCEL_PROJECT_PRODUCTION_URL=example.com` を渡すと `https://example.com/` で始まる。
- [x] **Step 5:** `npm run lint`・`npx tsc --noEmit`・`npm test` が通ることを確かめてコミットする。
