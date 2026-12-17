class Attempt < ApplicationRecord
  include Discard::Model

  belongs_to :post
  belongs_to :user
  has_many :likes, dependent: :destroy
  has_many :reports, dependent: :restrict_with_exception

  enum :status, { draft: "draft", generating: "generating", published: "published", failed: "failed" }

  # description はそのまま画像生成APIのプロンプトになるため上限を持つ。
  # 丁寧な描写でも 300〜500 文字、書き込むタイプで 800 文字前後という実測に対する余裕。
  # 後から緩めるのは安全（既存データが違反にならない）が、きつくするのは危険。
  MAX_DESCRIPTION_LENGTH = 1_000

  # 比較ビューは描写文を全文表示するので、改行を並べると縦に極端に長くなる。
  # 50 行なら、スマホ幅で改行なしの 1,000 文字とほぼ同じ高さ（約 1,200px）に収まる。
  MAX_DESCRIPTION_LINES = 50

  # 表彰台（ベスト再現）の枠数。デザイン上の「1位を中央に大きく」は3枠が前提。
  BEST_LIMIT = 3

  # 生成が失敗した理由。文言ではなくコードを持ち、翻訳はフロントの辞書が担当する。
  #
  # status と違って enum にしない。status は状態機械でスコープに意味があるが、
  # failure_reason は分岐にも一覧にも使わない付随情報で、enum にすると
  # Attempt.api_error のようなスコープが生えて紛らわしくなる。
  # generation_disabled は、ジョブが積まれたあとにキルスイッチが入った場合。
  # API の 503 と同じコードを使う（フロントの辞書を分けずに済む）。
  FAILURE_REASONS = %w[
    content_policy rate_limited api_error upload_failed internal_error generation_disabled
  ].freeze

  validates :description, presence: true, length: { maximum: MAX_DESCRIPTION_LENGTH }
  # 描写が変わるときだけ効かせる。生成の開始・公開・失敗の記録は描写を変えない update! なので、
  # 常に検証すると、この上限より前に書かれた 51 行以上の挑戦で例外になり生成が止まる。
  validate :description_within_max_lines, if: :will_save_change_to_description?
  validates :status, presence: true
  validates :failure_reason, inclusion: { in: FAILURE_REASONS }, allow_nil: true

  # いいね数。Post と同じ理由（discard を counter cache が検知できない）で
  # SELECT 句の相関サブクエリにする。
  scope :with_likes_count, -> {
    select("attempts.*", "(#{likes_count_sql}) AS likes_count")
  }

  # 同着の順序を一意に定める（Post.recent と同じ理由）。
  scope :recent, -> { order(created_at: :desc, id: :desc) }

  # likes_count は with_likes_count が SELECT 句で付ける別名。単体では使えないので
  # 必ず listing_for / best_for 経由で呼ぶこと（Post.popular と同じ理由・同じ形）。
  scope :popular, -> { order(Arel.sql("likes_count DESC")).order(created_at: :desc, id: :desc) }

  # お題詳細に出す挑戦の組み立て口。他人の下書きを見せないのがここの要点。
  #
  # 公開クエリの値は "likes"（お題一覧の "popular" と不揃いだが
  # docs/screen_and_api_design.md がそう定義している）。翻訳はここ1か所で行う。
  # 未知の値は Post.listing と同じくエラーにせず新着順に落とす。
  def self.listing_for(post, sort: nil)
    relation = kept.published.where(post: post).includes(:user).with_likes_count

    sort == "likes" ? relation.popular : relation.recent
  end

  # ベスト再現＝いいね順の先頭 BEST_LIMIT 件。定義をここ1か所に閉じることで、
  # best_attempts と attempts?sort=likes の並びが定義上ずれない。
  def self.best_for(post) = listing_for(post, sort: "likes").limit(BEST_LIMIT)

  # マイページの「自分の挑戦」「下書き」の組み立て口。listing_for（お題詳細）と対になる。
  #
  # お題は kept で絞らない。Post#discard は挑戦にカスケードしないので、削除済みお題の
  # 下に自分の挑戦が残る。ここで隠すと片付ける手段（DELETE /api/attempts/:id）に
  # 画面から辿り着けなくなる（4-4 案A の前提）。削除済みかどうかは
  # PostSummarySerializer が discarded として返し、フロントが描き分ける。
  #
  # includes(:post) はカードに出すお題サマリのため、includes(:user) は
  # AttemptSerializer が投稿者を出すため。user は常に本人だが、Attempt 起点の
  # リレーションなので current_user は再利用されず、1 件のための SELECT が 1 本走る。
  # current_user.attempts 起点にすれば消せるものの、listing_for（お題詳細）との
  # 対称性が崩れるので、その 1 本は払う。
  def self.listing_for_user(user, status:)
    kept.where(user: user, status: status).includes(:user, :post).with_likes_count.recent
  end

  def self.likes_count_sql
    Like.where("likes.attempt_id = attempts.id").select("COUNT(*)").to_sql
  end

  private

  # 行数は「改行の数 + 1」。\R は \r\n を 1 つと数える。末尾の改行を 1 つだけ除く（chomp）のは、
  # 表示の高さが増えず、50 行目で Enter を押しただけのエラーを防ぐため。
  # フロントの countDescriptionLines（lib/attempts/description-lines.ts）と数え方を揃える。
  def description_within_max_lines
    lines = description.to_s.chomp.scan(/\R/).size + 1
    errors.add(:description, :too_many_lines) if lines > MAX_DESCRIPTION_LINES
  end
end
