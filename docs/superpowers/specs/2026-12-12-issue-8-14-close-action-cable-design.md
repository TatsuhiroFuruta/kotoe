# issue 8-14 使っていない Action Cable を外して /cable を閉じる 設計

- 対象 issue：`docs/issues_backlog.md` 8-14（GitHub #178）
- 依存：なし
- 作成日：2026-12-12

## なぜやるか

Kotoe は Action Cable（WebSocket）を使っていない。`app/channels` が無く、フロント・E2E・spec にも参照が無い。
それなのに `backend/config/application.rb` の `require "action_cable/engine"` が残っていて、本番に `/cable` が公開されている。
2026-12-08 に本番で確かめたところ、Origin を API 自身（`https://kotoe-api.onrender.com`）にした接続要求は
`101 Switching Protocols` で成立した。ブラウザ以外なら Origin は偽れる。

使っていない機能でも、読み込まれていて外から届く限り、脆弱性の入口になる
（websocket-driver の脆弱性は PR #177 で 0.9.2 に更新した）。**入口を閉じ、読み込みもやめる。**

## 今の状態

Action Cable を参照しているのは次の 3 か所だけ（2026-12-12 に `grep -i cable` で確認）。

| 場所 | 中身 |
|---|---|
| `backend/config/application.rb:14` | `require "action_cable/engine"` |
| `backend/config/cable.yml` | development：async、test：test、production：redis（redis の gem は入っていない） |
| `backend/config/environments/development.rb:80-81` | Action Cable の設定例（コメントだけ） |

一緒に読み込んでいる Action Text・Action Mailbox は Action Cable に依存しない。Turbo は入っていない。

## 方式

| | やり方 | 評価 |
|---|---|---|
| **1（採用）** | **`require "action_cable/engine"` をコメントアウトし、`cable.yml` を消す** | engine を読み込まないので、`/cable` のルートもコードの読み込みも無くなる |
| 2 | engine は残し、`config.action_cable.mount_path = nil` で入口だけ外す | コードは読み込まれたまま。「入口を閉じる」としては弱い |
| 3 | `gem "rails"` を個別の gem に分け、actioncable を gem ごと外す | 下の「範囲外」を参照 |

ユーザーが 1 を選んだ（2026-12-12）。

### 範囲外：gem ごと外すこと

`gem "rails"` は actioncable を含む部品をまとめた gem なので、actioncable だけを抜けない。
外すには `gem "rails"` をやめて、残りの部品（railties・activerecord・actionpack など 10 個ほど）を同じ版で並べる必要がある。
そうすると、以後の Rails の更新（CLAUDE.md の脆弱性対応の手順を含む）が 10 個を揃える作業になる。

外して消えるのは websocket-driver と websocket-extensions の 2 つ（どちらも actioncable しか使っていない。nio4r は puma も使うので残る）。
1 を入れた後は読み込まれないので、実行中に悪用される経路はほぼ無い。残るのは、
**bundler-audit が `Gemfile.lock` だけを見て判定するため、websocket-driver の advisory で CI が赤くなる**ことだけ。これまでに起きたのは PR #177 の 1 回。

**公開前に済ませる必要はない**（ユーザーと確認済み、2026-12-12）。websocket-driver の advisory が繰り返し CI を止めるようになったら、別の issue で考える。
この条件を backlog の 8-14 の「注意」に書き足す。

## 変更

1. `backend/config/application.rb`：`require "action_cable/engine"` をコメントアウトする（Rails の生成するテンプレートと同じく、外した部品が分かる形で残す）。
   使っていない理由を 1 行コメントで添える。
2. `backend/config/cable.yml` を削除する。
3. `backend/config/environments/development.rb`：Action Cable のコメント 2 行（80-81 行）を消す。
4. spec を 1 本足す（`backend/spec/requests/cable_spec.rb`）。**ルートの一覧に `/cable` が無い**ことを確かめる。
   誰かが engine を戻したときに気づくためのもの（設計者の判断）。
   - **upgrade 要求の応答（404）では確かめない。** 2026-12-12 に実測したところ、engine が有効な状態でも、
     テスト環境の要求（Rack::Test と同じ `Rack::MockRequest`、upgrade ヘッダと同じホストの Origin 付き）は 404 だった
     （同じ時点で、ローカルの開発サーバーへの curl は 101）。テストの要求には実際の接続の乗っ取り（`rack.hijack`）が無いためと考えられる。
     応答で確かめる spec は、engine の有無にかかわらず green になり、何も守らない。
   - engine が有効なとき、ルートには `/cable`（`ActionCable::Server::Base`、internal）が載っている（同日に実測）。
   - **ミューテーションで確かめる。** require を戻すと spec が赤になること、元へ戻すと green になることを見る。
     戻し方は git を使わず、書き換えたのと同じ手段（逆の置換）で戻す。
5. `docs/issues_backlog.md` 8-14：タスクのチェックと、「注意」に gem ごと外す条件を書き足す。

## 確かめること

- ローカル：`bundle exec rspec`・`bundle exec rubocop` が通る。backend と worker（Solid Queue）が起動する。
- ローカル：curl で、Origin を API 自身にした upgrade 要求を `http://localhost:3000/cable` に送り、101 にならない（404）ことを見る。
  変更前の状態では 101 になることを記録済み（2026-12-12）。
- E2E（`e2e/scripts/run-local.sh`）が通る。Action Cable を外しても起動とコアループに影響が無いことを見る。
- 本番（マージ・デプロイ後）：Origin を `https://kotoe-api.onrender.com` にした upgrade 要求が 101 にならないことを確かめ、#178 を閉じる。
  push だけでは本番に出ない（Render は main 追跡）。起動時に要る環境変数の追加は無い。

## 完了条件

本番の `/cable` が WebSocket の接続を受け付けない。

## 実装者に任せること

- spec の describe や example の文言。
- `application.rb` に添えるコメントの言い回し。
