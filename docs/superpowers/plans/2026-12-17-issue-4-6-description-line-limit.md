# issue 4-6 描写文の行数を 50 行までに制限する 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 51 行以上の描写文の保存・更新を 422 `too_many_lines` で断り、フロントが入力欄の下に直し方を出す。

**Architecture:** 判定は `Attempt` の検証 1 つ（描写文が変わるときだけ）。既存の `render_validation_errors` がコードを返すので、コントローラは変えない。フロントは辞書に文言を足し、行数を数える純粋な関数で、超過時だけカウンターを出す。

**Tech Stack:** Rails 8.1（API モード）・RSpec ／ Next.js 16（App Router）・TypeScript・Tailwind・Vitest

**Spec:** `docs/superpowers/specs/2026-12-17-issue-4-6-description-line-limit-design.md`

## Global Constraints

- 上限は 50 行。行数 = 末尾の改行を 1 つだけ除いたあとの「改行の数 + 1」。`\r\n` は 1 つ。
- 改行とみなす文字は Ruby の `\R` と同じ（`\n`・`\r\n`・`\r`・`\v`・`\f`・U+0085・U+2028・U+2029）。
- エラーコードは `too_many_lines`。文字数も超えていれば `["too_long", "too_many_lines"]` の順。
- 文言（そのまま使う）：「描写は 50 行以内で入力してください（改行で数えます）」
- 超過中もボタンは押せる。フロントで送信を止めない。
- 文字列はダブルクォート。コマンドは `docker compose exec backend ...` / `docker compose exec frontend ...`。
- ブランチは `feature/issue-4-6`（作成済み）。`git checkout` は使わない。
- コミットの末尾は `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` で止める（`Claude-Session:` を書かない）。

## Review Focus

- **既存の 51 行以上の挑戦で生成が止まる**：生成の開始・公開・失敗の記録は `update!` なので、条件が外れると例外になる。Task 1 の request spec と job spec で 3 か所とも押さえ、条件を外すと落ちることを確かめる。
- **`description` が null・欠落**：行数の計算で `nil` に触れて 500 になってはいけない。今までどおり 422 `blank` だけを返す（Task 1）。
- **50 行目で Enter を押した**：通る。空行で水増しした 51 行は通らない（Task 1・2 の境界）。
- **文字数と行数を同時に超えた**：両方のコードを返し、画面は文字数のエラーを出す。行数のカウンターも同時に赤で見える（Task 1・2）。
- **サーバーとフロントの数え方のずれ**：カウンターが出ていないのに 422 になると直し方が分からない。Task 1 と Task 2 は同じ境界の表を使う。

---

### Task 1: バックエンドの検証

**Files:**
- Modify: `backend/app/models/attempt.rb`
- Modify: `docs/screen_and_api_design.md`（`description` の制約の行）
- Test: `backend/spec/models/attempt_spec.rb`、`backend/spec/requests/api/attempts_spec.rb`、`backend/spec/jobs/generate_image_job_spec.rb`

**Interfaces:**
- Produces: `Attempt::MAX_DESCRIPTION_LINES = 50`、422 `{ "errors": { "description": ["too_many_lines"] } }`

- [ ] **Step 1: model spec を書く**（1,000 文字の例の直後）

```ruby
  describe "描写文の行数" do
    def error_codes(description)
      build(:attempt, description: description).tap(&:valid?).errors.details[:description].pluck(:error)
    end

    it "50 行ちょうどは通り、51 行は too_many_lines で落ちる" do
      expect(error_codes(([ "あ" ] * 50).join("\n"))).to eq([])
      expect(error_codes(([ "あ" ] * 51).join("\n"))).to eq([ :too_many_lines ])
    end

    it "\\r\\n は 1 つの改行と数える" do
      expect(error_codes(([ "あ" ] * 50).join("\r\n"))).to eq([])
      expect(error_codes(([ "あ" ] * 51).join("\r\n"))).to eq([ :too_many_lines ])
    end

    it "末尾の改行は 1 つだけ無視する" do
      fifty = ([ "あ" ] * 50).join("\n")
      expect(error_codes("#{fifty}\n")).to eq([])
      expect(error_codes("#{fifty}\r\n")).to eq([])
      expect(error_codes("#{fifty}\n\n")).to eq([ :too_many_lines ])
    end

    it "\\n 以外の改行文字も数える" do
      [ "\r", "\v", "\f", "\u0085", "\u2028", "\u2029" ].each do |newline|
        expect(error_codes(([ "あ" ] * 51).join(newline))).to eq([ :too_many_lines ]), newline.inspect
      end
    end

    it "文字数も超えていれば too_long、too_many_lines の順に両方返す" do
      expect(error_codes(([ "あ" * 30 ] * 51).join("\n"))).to eq([ :too_long, :too_many_lines ])
    end

    it "nil は blank だけになる" do
      expect(error_codes(nil)).to eq([ :blank ])
    end
  end
```

- [ ] **Step 2: request spec と job spec を書く**

既存の 51 行以上の挑戦は `build(:attempt, ...).tap { |a| a.save!(validate: false) }` で作る。文面は `([ "あ" ] * 51).join("\n")`。

request spec：
  - `POST /api/posts/:id/attempts`「描写が 50 行を超えると 422 と too_many_lines」：ステータスが `:unprocessable_content`、本文が `eq("errors" => { "description" => [ "too_many_lines" ] })`
  - `PATCH /api/attempts/:id`「50 行を超えると 422 と too_many_lines。元の描写は残る」：上と同じ 2 つと、`attempt.reload.description` が `"before"`
  - `PATCH`「51 行以上の既存の下書きは、描写を変えなければ保存できる」：同じ文面を送って `:ok`
  - `POST /api/attempts/:id/generate`「51 行以上の既存の下書きでも起動できる」：`have_enqueued_job(GenerateImageJob).with(legacy.id)`、`:accepted`、`legacy.reload` が `be_generating`

job spec（挑戦は `:generating` の trait）：
  - `#perform`「51 行以上の既存の挑戦でも公開できる」：`status` が `"published"`
  - 「失敗の扱い」「51 行以上の既存の挑戦でも失敗を記録できる」：`UPLOAD_RETRY_WAIT` を 0 にし、`Images::Uploader.call` に `UploadError` を上げさせて、`status` が `"failed"`、`failure_reason` が `"upload_failed"`

- [ ] **Step 3: 落ちることを確かめる**

Run: `docker compose exec backend bundle exec rspec spec/models/attempt_spec.rb spec/requests/api/attempts_spec.rb spec/jobs/generate_image_job_spec.rb`
Expected: `too_many_lines` を期待する例だけが FAIL。`nil` と既存の 51 行以上の例は、検証がまだ無いので PASS（Step 5 で効いていることを確かめる）

- [ ] **Step 4: `Attempt` に検証を足す**

  - 定数 `MAX_DESCRIPTION_LINES = 50`。50 行の根拠（改行なしの 1,000 文字とほぼ同じ高さ）をコメントに書く
  - `validate :description_within_max_lines, if: :will_save_change_to_description?` を、`description` の `validates` の後に置く（コードの順番を決めるため）。条件を付ける理由（既存の挑戦の `update!` を止めない）をコメントに書く
  - private の `description_within_max_lines`：`description.to_s.chomp.scan(/\R/).size + 1` が上限を超えたら `errors.add(:description, :too_many_lines)`

Run: Step 3 と同じ。Expected: 全件 PASS

- [ ] **Step 5: 条件が効いていることを確かめる**

`if: :will_save_change_to_description?` を一時的に外して Step 3 のコマンドを回す。
Expected: 既存の 51 行以上の 4 例（描写を変えない PATCH・生成の起動・公開・失敗の記録）が FAIL。確かめたら戻し、全件 PASS に戻ることを見る

- [ ] **Step 6: API の設計書を直す**

`docs/screen_and_api_design.md` の `description` の行を「**1〜1,000 文字、50 行まで**」にし、`too_many_lines`・数え方・「描写が変わるときだけ検証する」を足す。

- [ ] **Step 7: 全体を回してコミット**

Run: `docker compose exec backend bundle exec rspec` と `docker compose exec backend bundle exec rubocop`
Expected: 0 failures / no offenses

コミット：`feat: 描写文を 50 行までに制限する（too_many_lines）`

---

### Task 2: フロントの文言とカウンター

**Files:**
- Create: `frontend/src/lib/attempts/description-lines.ts`
- Modify: `frontend/src/lib/attempts/attempt-messages.ts`、`frontend/src/components/attempts/attempt-composer.tsx`
- Test: `frontend/test/lib/attempts/description-lines.test.ts`（新規）、`frontend/test/lib/attempts/attempt-messages.test.ts`

**Interfaces:**
- Consumes: Task 1 のコード `too_many_lines`
- Produces: `countDescriptionLines(text: string): number`、`DESCRIPTION_MAX_LINES = 50`（`attempt-messages.ts`）

- [ ] **Step 1: テストを書く**

```ts
const lines = (count: number, newline = "\n") => Array(count).fill("あ").join(newline);

describe("countDescriptionLines", () => {
  it.each([
    ["空", "", 1],
    ["50 行", lines(50), 50],
    ["51 行", lines(51), 51],
    ["\\r\\n 区切りの 51 行", lines(51, "\r\n"), 51],
    ["末尾の改行 1 つ", `${lines(50)}\n`, 50],
    ["末尾の \\r\\n 1 つ", `${lines(50)}\r\n`, 50],
    ["末尾の改行 2 つ", `${lines(50)}\n\n`, 51],
  ])("%s", (_label, text, expected) => {
    expect(countDescriptionLines(text)).toBe(expected);
  });

  it.each(["\r", "\v", "\f", "\u0085", "\u2028", "\u2029"])("%j も改行と数える", (newline) => {
    expect(countDescriptionLines(lines(51, newline))).toBe(51);
  });
});
```

`attempt-messages.test.ts` の `descriptionFieldError` の「%s を翻訳する」の表に `["too_many_lines", "描写は 50 行以内で入力してください（改行で数えます）"]` を足す。

- [ ] **Step 2: 落ちることを確かめる**

Run: `docker compose exec frontend npm test`
Expected: `description-lines` は import できず FAIL、`too_many_lines` は文言が違って FAIL

- [ ] **Step 3: 関数と文言を実装する**

  - `countDescriptionLines`：末尾の `\r\n`・`\n`・`\r` を 1 つ除き（Ruby の `chomp` と同じ）、`/\r\n|[\n\v\f\r\u0085\u2028\u2029]/` で分けた数を返す。サーバーの `Attempt#description_within_max_lines` と揃えることをコメントに書く
  - `DESCRIPTION_MAX_LINES = 50`（用途は表示だけ、と `DESCRIPTION_MAX_LENGTH` と同じ注記）と、辞書の `too_many_lines`（数字は定数から埋める）

Run: Step 2 と同じ。Expected: 全件 PASS

- [ ] **Step 4: カウンターを出す**（`attempt-composer.tsx`）

`id={counterId}` の `<p>` の中を 2 つに分ける。`<p>` は `shrink-0 tabular-nums text-ink-muted` に固定し、赤は超えた側の `<span>` にだけ付ける。

```tsx
{lineCount > DESCRIPTION_MAX_LINES && (
  <>
    <span className="text-danger">
      {lineCount} / {DESCRIPTION_MAX_LINES} 行
    </span>
    {" ・ "}
  </>
)}
<span className={overLimit ? "text-danger" : undefined}>
  {text.length} / {DESCRIPTION_MAX_LENGTH}
</span>
```

直前のコメントに、行数は超えたときだけ出す理由（折り返しの行数と違って見えるため）を足す。

- [ ] **Step 5: 静的検査とビルド**

Run: `docker compose exec frontend npm run lint`、`docker compose exec frontend npx tsc --noEmit`、`docker compose exec frontend npm test`
Expected: すべてエラーなし

- [ ] **Step 6: コミット**

コミット：`feat: 描写文が 50 行を超えたら行数と文言を出す`

---

### Task 3: 通しの確認と記録

**Files:**
- Modify: `docs/issues_backlog.md`（4-6）

- [ ] **Step 1: ブラウザで確かめる**（http://localhost:3001、PC 幅と 375px の両方）

  - 50 行では行数が出ず、51 行で「51 / 50 行 ・ N / 1000」と出て、行数だけが赤い
  - 51 行で「保存」を押すと入力欄の下に文言が出て、フォーカスが入力欄に戻る。並んでも横にはみ出さない
  - 51 行で「画像を生成」を押しても同じ文言が出て、生成は始まらない
  - 1 行消すと文言とカウンターの行数が両方消え、保存できる
  - 50 行の描写文の挑戦詳細で、描写欄の高さがスマホ幅で約 1,200px に収まる（確認用の挑戦はダミー生成で作り、終わったら論理削除する）

- [ ] **Step 2: E2E を回す**

Run: `e2e/scripts/run-local.sh`
Expected: 全件 passed（足すテストは無い）

- [ ] **Step 3: backlog を直す**

4-6 に設計書のパスと、「先に決めること」1〜5 の結論を 1 行ずつ書く。完了印（✅）は本番確認の後に付けるので、ここでは付けない。

コミット：`docs: backlog 4-6 に決めたことを書き足す`

- [ ] **Step 4: プッシュ前のレビュー**

ブランチ全体のレビューに加えて `/code-review high` を通す。指摘を直したら、その差分にもう一度かける。
そのあとユーザーに確認してからプッシュし、PR を作る（本文に `Closes #129`。セッションのリンクは載せない）。
