module Api
  # 挑戦（Attempt）。生成の可否や回数の判定は Attempts::Generation に、JSON の形は
  # シリアライザに寄せ、ここは HTTP の入出力だけを扱う。
  class AttemptsController < ApplicationController
    include AttemptRendering
    include PostRendering

    # show だけ認証不要。公開済みの挑戦は誰でも見られる（共有用パーマリンク）。
    before_action :authenticate_user!, except: :show

    def create
      # 削除済み・存在しないお題は RecordNotFound → 404。
      post = Post.kept.find(params[:post_id])
      attempt = current_user.attempts.new(post: post, description: attempt_attributes[:description])

      return render_validation_errors(attempt) unless attempt.save

      render json: { attempt: attempt_json(attempt) }, status: :created
    end

    def update
      attempt = editable_attempt
      return render_error("attempt_not_draft") unless attempt.draft?

      attempt.description = attempt_attributes[:description]
      return render_validation_errors(attempt) unless attempt.save

      render json: { attempt: attempt_json(attempt) }
    end

    def generate
      attempt = editable_attempt
      result = Attempts::Generation.call(attempt)

      return render_generation_error(result) unless result.ok?

      render json: { attempt: attempt_json(attempt) }, status: :accepted
    end

    def show
      attempt = visible_attempt
      # 削除済みのお題も引く（4-7）。お題を消しても、挑戦した人の作品と共有リンクは残す。
      post = Post.includes(:user).with_counts.find(attempt.post_id)

      render json: {
        attempt: AttemptSerializer.call(attempt, liked: liked?(attempt)),
        post: show_post_json(post)
      }
    end

    def destroy
      # 生成中でも削除できる。ジョブ側が kept で絞っているので、走っても何もしない。
      # generated_at は消さない（削除しても回数は戻さない）。
      owned_attempt.discard!
      head :no_content
    end

    private

    # PATCH / generate 用。自分の未削除の挑戦のうち、お題も生きているものだけを掴む。
    #
    # current_user.attempts に限定することで、所有チェックの書き忘れが起こりようがない。
    # 他人の挑戦・存在しない ID・削除済みは、すべて RecordNotFound → 404 になる。
    #
    # お題側も見るのは Post#discard が挑戦にカスケードしないため（likeable_attempt と
    # 同じ形・同じ理由）。挑戦だけを見ると kept のままなので、お題一覧・詳細からは
    # 辿れないのに書き込みだけ通る。とくに generate は、
    # 比較相手のいない結果のために 1 日の生成枠と実費を失わせる
    # （枠は enqueue 時に消費し、削除しても戻らない）。
    def editable_attempt
      current_user.attempts.kept.joins(:post).merge(Post.kept).find(params[:id])
    end

    # DELETE 用。所有と削除済みの扱いは editable_attempt と同じ（他人の挑戦・存在しない
    # ID・削除済みは 404）で、お題の状態だけを見ない。お題が消えたあとに自分の挑戦を
    # 片付ける手段を残すため（4-4 案A）。マイページが削除済みお題の下の挑戦を出しているのは、
    # この導線が生きている前提である（Attempt.listing_for_user 参照）。
    def owned_attempt
      current_user.attempts.kept.find(params[:id])
    end

    # show の post。削除済みのお題はタイトルと元画像を伏せる（PostSummarySerializer。伏せる理由はそちら）。
    # discarded は show でだけ足し、PostSerializer には持たせない。一覧・詳細には削除済みのお題が
    # 出てこないので、そこでは常に false で意味が無い。フロントはこの値で型を絞る。
    def show_post_json(post)
      return PostSummarySerializer.call(post) if post.discarded?

      PostSerializer.call(post, favorited: favorited?(post)).merge(discarded: false)
    end

    # 公開済みは誰でも、それ以外は本人だけ。見えない場合は 403 ではなく 404 にして
    # 存在ごと隠す。未認証も 401 ではなく 404 にする（published が認証不要である以上、
    # 401 は「認証すれば見える何かがある」と漏らすため）。
    def visible_attempt
      attempt = Attempt.kept.includes(:user).with_likes_count.find(params[:id])
      raise ActiveRecord::RecordNotFound unless attempt.published? || attempt.user_id == current_user&.id

      attempt
    end

    # params[:attempt] の型はクライアントが決められる。スカラー（attempt=foo）や
    # 配列（attempt[]=foo）を送られても 500 にせず、通常の検証エラー（422）として扱う。
    #
    # respond_to?(:dig) では足りない。Array も dig に応答するため素通りし、
    # ["foo"][:description] が TypeError になる。受け取ってよい型だけを名指しする。
    def attempt_attributes
      params[:attempt].is_a?(ActionController::Parameters) ? params[:attempt] : {}
    end

    def render_error(code, extra = {})
      render json: { error: code }.merge(extra), status: :unprocessable_content
    end

    # エラーコードを HTTP に翻訳する。判定は Attempts::Generation が済ませている。
    #
    # 422 は「あなたの操作の問題」（訂正できる）、503 は「こちら側の都合」
    # （キルスイッチ・サービス全体の上限）。上限到達のときは、フロントが
    # 「あと◯時間で回復します」を組み立てられるよう補助情報を足す。
    # 文言そのものは返さない（i18n はフロント）。
    #
    # 全体の上限では limit を返さない。サービスの容量は内部の事情で、ユーザーが
    # 行動を変えられる情報ではないため。
    def render_generation_error(result)
      case result.error_code
      when "generation_disabled"
        render json: { error: result.error_code }, status: :service_unavailable
      when "service_generation_limit_reached"
        render json: { error: result.error_code, resets_at: next_reset_at }, status: :service_unavailable
      when "generation_limit_reached"
        render_error(result.error_code, limit: result.limit, resets_at: next_reset_at)
      else
        render_error(result.error_code)
      end
    end

    # 「1日」は JST の暦日なので回復は JST の翌 0 時。返す形は他のフィールドと同じく
    # UTC の ISO8601 に揃える。
    def next_reset_at
      Time.zone.tomorrow.beginning_of_day.utc.iso8601
    end
  end
end
