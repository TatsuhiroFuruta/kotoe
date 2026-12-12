# issue 8-14 使っていない Action Cable を外して /cable を閉じる 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Action Cable の engine を読み込まないようにして、本番の `/cable` が WebSocket の接続を受け付けない状態にする。

**Architecture:** `config/application.rb` の `require "action_cable/engine"` をコメントアウトし、`config/cable.yml` と development.rb の設定例を消す。
engine が `/cable` をルートに載せなくなることを、ルートの一覧を見る spec で守る。gem（actioncable・websocket-driver）は `gem "rails"` の依存として残す。

**Tech Stack:** Rails 8.1（API モード）、RSpec

**Spec:** `docs/superpowers/specs/2026-12-12-issue-8-14-close-action-cable-design.md`

## Global Constraints

- Gemfile・Gemfile.lock は変えない（gem ごと外すのは範囲外）。
- 文字列はダブルクォート（rubocop-rails-omakase）。
- コマンドはすべて `docker compose exec backend ...` で回す（ホストのポート：backend 3000、frontend 3001）。
- ミューテーションで書き換えたファイルは **git を使わず**、書き換えたのと同じ手段（逆の置換）で戻す。
- ブランチは `feature/issue-8-14`（作成済み。設計書は 4fa6d73 でコミット済み）。`git checkout` は使わない。
- コミットの末尾は `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` で止める（`Claude-Session:` を書かない）。

## Review Focus

- **engine を外しても起動とコアループが壊れない**：Action Text・Action Mailbox・Active Storage・Solid Queue（worker）は Action Cable に依存しない前提。Task 2 の E2E と worker の起動で確かめる。
- **本番の起動**：production.rb に `config.action_cable.*` の行が残っていると、engine が無いので起動時に落ちる。2026-12-12 の grep では無いが、Task 1 の変更後に `grep -rn -i cable backend/config` が空になることを確かめる。
- **spec が何も守っていない**：応答（404）で確かめると engine の有無にかかわらず green になる（設計書の実測）。Task 1 は「engine 有効で赤」を先に見てから実装する。
- **ローカルの開発サーバーが古い設定のまま**：`application.rb` の変更は再起動まで効かない。Task 2 の curl の前に backend と worker を再起動する。

---

### Task 1: engine を外し、`/cable` がルートに無いことを spec で守る

**Files:**
- Create: `backend/spec/requests/cable_spec.rb`
- Modify: `backend/config/application.rb:14`
- Modify: `backend/config/environments/development.rb:80-81`（削除）
- Delete: `backend/config/cable.yml`

**Interfaces:**
- Consumes: なし
- Produces: なし（後続の Task は「`/cable` が無い」状態だけを前提にする）

- [ ] **Step 1: 失敗する spec を書く**

`backend/spec/requests/cable_spec.rb`。冒頭のコメントに「応答（404）ではなくルートで確かめる理由」を 2〜3 行で書く
（engine が有効でもテストの要求は 404 になり、区別できないため。設計書を参照先に挙げる）。

```ruby
require "rails_helper"

RSpec.describe "Action Cable", type: :request do
  it "/cable をルートに載せない（engine を読み込まない）" do
    paths = Rails.application.routes.routes.map { |route| route.path.spec.to_s }

    expect(paths.grep(%r{\A/cable})).to be_empty
  end
end
```

- [ ] **Step 2: 赤になることを確かめる（engine が有効な今の状態）**

Run: `docker compose exec backend bundle exec rspec spec/requests/cable_spec.rb`
Expected: FAIL。`expected [] ... got ["/cable"]` のように `/cable` が出る。

- [ ] **Step 3: engine を外す**

- `application.rb:14` を `# require "action_cable/engine"` にし、直前に 1 行のコメント（WebSocket を使っていないので読み込まない。`/cable` を公開しないため。issue 8-14）を置く。
- `backend/config/cable.yml` を `git rm` で消す。
- `development.rb` の 80-81 行（`# Uncomment if you wish to allow Action Cable ...` と `# config.action_cable.disable_request_forgery_protection = true`）を消す。前後の空行が 2 行続かないようにする。
- `grep -rn -i cable backend/config` が `application.rb` のコメント行だけになることを確かめる。

- [ ] **Step 4: 緑になることを確かめる**

Run: `docker compose exec backend bundle exec rspec spec/requests/cable_spec.rb`
Expected: PASS（1 example, 0 failures）

- [ ] **Step 5: ミューテーション（require を戻して赤、元に戻して緑）**

```bash
perl -pi -e 's/^# require "action_cable\/engine"/require "action_cable\/engine"/' backend/config/application.rb
docker compose exec backend bundle exec rspec spec/requests/cable_spec.rb   # FAIL を期待
perl -pi -e 's/^require "action_cable\/engine"/# require "action_cable\/engine"/' backend/config/application.rb
docker compose exec backend bundle exec rspec spec/requests/cable_spec.rb   # PASS を期待
git diff backend/config/application.rb                                       # Step 3 の変更だけが残っていること
```

このミューテーションは `cable.yml` を消した後に行う。赤にならなければ Step 1 に戻って確かめ方を見直す。

- [ ] **Step 6: 全体の rspec と rubocop**

Run: `docker compose exec backend bundle exec rspec` と `docker compose exec backend bundle exec rubocop`
Expected: どちらも 0 failures / no offenses

- [ ] **Step 7: コミット**

```bash
git add backend/spec/requests/cable_spec.rb backend/config/application.rb backend/config/environments/development.rb
git status --short   # cable.yml の削除は Step 3 の git rm で済んでいる
git commit -m "feat: 使っていない Action Cable の engine を読み込まず、/cable を閉じる（issue 8-14）"
```

---

### Task 2: ローカルでの確認と backlog の更新

**Files:**
- Modify: `docs/issues_backlog.md`（8-14 の節）

**Interfaces:**
- Consumes: Task 1 で `/cable` がルートから消えた状態
- Produces: なし

- [ ] **Step 1: backend と worker を再起動し、起動を確かめる**

Run: `docker compose restart backend worker` の後、`docker compose ps` と `curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/health`
Expected: 両サービスが Up、health が 200。`docker compose logs --tail=50 worker` にエラーが無い。

- [ ] **Step 2: curl で 101 にならないことを見る**

```bash
curl -s -o /dev/null -w '%{http_code}\n' --max-time 5 \
  -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
  -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' \
  -H 'Origin: http://localhost:3000' http://localhost:3000/cable
```

Expected: `404`（変更前は `101` だった。2026-12-12 に記録済み）

- [ ] **Step 3: E2E**

Run: `e2e/scripts/run-local.sh`
Expected: すべて passed。Gemfile は変えていないので、事前の `bundle install` は不要。

- [ ] **Step 4: backlog を更新する**

`docs/issues_backlog.md` の 8-14：
- タスクの 1・2 個目を `[x]` にする（3 個目の本番確認はマージ後）。
- 「注意」の末尾に 1 行足す：gem ごと外すのは公開前でなくてよい（読み込まないので実行中の入口は無い。残るのは bundler-audit が `Gemfile.lock` だけで判定するための CI の赤）。websocket-driver の advisory が繰り返し CI を止めるようになったら別の issue で考える（2026-12-12 に決定、設計書を参照）。

- [ ] **Step 5: コミット**

```bash
git add docs/issues_backlog.md
git commit -m "docs: backlog 8-14 のローカル確認を済にし、gem ごと外す条件を書き足す"
```

---

### Task 3: レビュー・プッシュ・PR

- [ ] **Step 1:** superpowers の最終レビュー（ブランチ全体）を通し、指摘を直す。
- [ ] **Step 2:** `git push -u origin feature/issue-8-14`（push は本番に影響しない。Render は main 追跡）。
- [ ] **Step 3:** PR を作る。本文に、変更・ローカルの確認結果（curl 101 → 404、rspec・rubocop・E2E）・gem を残す理由・マージ後の本番確認の手順を書く。
  **`Refs #178`**（完了条件は本番での確認なので、マージ後に確かめてから手動で閉じる）。末尾は `🤖 Generated with [Claude Code](https://claude.com/claude-code)`。
- [ ] **Step 4:** ユーザーに `/code-review high` をかけてもらう。指摘を直したら、その差分にも再度かける。

---

### Task 4: 本番での確認（マージ・デプロイ後）

- [ ] **Step 1:** Render のデプロイが終わり、`https://kotoe-api.onrender.com/api/health` が 200 を返すことを確かめる。
- [ ] **Step 2:** Task 2 Step 2 の curl を、URL を `https://kotoe-api.onrender.com/cable`、Origin を `https://kotoe-api.onrender.com` にして送る。Expected: 101 以外（404 を期待）。
- [ ] **Step 3:** backlog の 8-14 の 3 個目のタスクを `[x]`・見出しを完了の印にする docs の変更を、次の docs PR に含めるか、ユーザーと決める。#178 に確認結果を書いて閉じる。
