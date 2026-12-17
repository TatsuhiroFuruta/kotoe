require "rails_helper"

RSpec.describe Attempt, type: :model do
  it "有効な factory を持つ" do
    expect(build(:attempt)).to be_valid
  end

  it { is_expected.to belong_to(:post) }
  it { is_expected.to belong_to(:user) }
  it { is_expected.to have_many(:likes).dependent(:destroy) }
  it { is_expected.to have_many(:reports).dependent(:restrict_with_exception) }

  it { is_expected.to validate_presence_of(:description) }
  it { is_expected.to validate_length_of(:description).is_at_most(1000) }
  it { is_expected.to validate_inclusion_of(:failure_reason).in_array(described_class::FAILURE_REASONS).allow_nil }

  # description はそのまま画像生成APIのプロンプトになる。無制限だとコストとエラーの
  # 両方に効くため上限を持つ（設計ドキュメント参照）。
  it "1,000 文字ちょうどは通り、1,001 文字は too_long で落ちる" do
    expect(build(:attempt, description: "あ" * 1000)).to be_valid

    attempt = build(:attempt, description: "あ" * 1001)
    expect(attempt).not_to be_valid
    expect(attempt.errors.details[:description].pluck(:error)).to include(:too_long)
  end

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

  it "generated_at は既定で nil" do
    expect(create(:attempt).generated_at).to be_nil
  end

  it "status は既定で draft" do
    expect(Attempt.new.status).to eq("draft")
  end

  it "generated_image_public_id と similarity_score は null 可" do
    attempt = build(:attempt, generated_image_public_id: nil, similarity_score: nil)
    expect(attempt).to be_valid
  end

  it "status enum のスコープと述語が使える" do
    attempt = create(:attempt, status: "published")
    expect(attempt.published?).to be true
    expect(Attempt.published).to include(attempt)
  end

  it "未知の status を代入すると ArgumentError" do
    expect { build(:attempt, status: "unknown") }.to raise_error(ArgumentError)
  end

  it "discard すると kept から外れ discarded に入る" do
    attempt = create(:attempt)
    attempt.discard
    expect(attempt.discarded?).to be true
    expect(Attempt.kept).not_to include(attempt)
    expect(Attempt.discarded).to include(attempt)
  end

  describe ".listing_for" do
    let(:post) { create(:post) }

    it "published かつ未削除の挑戦を新着順で返す" do
      older = create(:attempt, :published, post: post, created_at: 2.days.ago)
      newer = create(:attempt, :published, post: post, created_at: 1.day.ago)

      expect(Attempt.listing_for(post).map(&:id)).to eq([ newer.id, older.id ])
    end

    it "下書きを含めない" do
      create(:attempt, post: post)

      expect(Attempt.listing_for(post)).to be_empty
    end

    it "削除済みの挑戦を含めない" do
      create(:attempt, :published, post: post).discard!

      expect(Attempt.listing_for(post)).to be_empty
    end

    it "他のお題の挑戦を含めない" do
      create(:attempt, :published, post: create(:post))

      expect(Attempt.listing_for(post)).to be_empty
    end

    it "likes_count を持つ" do
      attempt = create(:attempt, :published, post: post)
      create_list(:like, 2, attempt: attempt)

      expect(Attempt.listing_for(post).first.likes_count).to eq(2)
    end

    # いいねの多い挑戦をわざと「古い」ほうに置く。こうしないと新着順でも同じ並びになり、
    # popular を実装しなくてもテストが通ってしまう。
    it "sort: \"likes\" でいいねの多い順に並ぶ" do
      many = create(:attempt, :published, post: post, created_at: 2.days.ago)
      few = create(:attempt, :published, post: post, created_at: 1.day.ago)
      create_list(:like, 3, attempt: many)
      create(:like, attempt: few)

      expect(Attempt.listing_for(post, sort: "likes").map(&:id)).to eq([ many.id, few.id ])
    end

    # 同着で順序が不定になると、ページをまたいで重複や抜けが出る（Post.popular と同じ理由）。
    #
    # created_at は同じ Time オブジェクトを渡すこと。1.day.ago を2回書くと
    # timestamp(6) にマイクロ秒差が残り、created_at だけで並びが決まってしまう。
    # それだと popular から id の指定を消してもこのテストが通り、何も守れない。
    it "sort: \"likes\" の同着は新着順、created_at も同着なら id の降順" do
      same_time = 1.day.ago
      old = create(:attempt, :published, post: post, created_at: 2.days.ago)
      same_a = create(:attempt, :published, post: post, created_at: same_time)
      same_b = create(:attempt, :published, post: post, created_at: same_time)

      expect(Attempt.listing_for(post, sort: "likes").map(&:id)).to eq([ same_b.id, same_a.id, old.id ])
    end

    it "未知の sort は新着順にフォールバックする" do
      old_and_popular = create(:attempt, :published, post: post, created_at: 2.days.ago)
      newer = create(:attempt, :published, post: post, created_at: 1.day.ago)
      create_list(:like, 3, attempt: old_and_popular)

      expect(Attempt.listing_for(post, sort: "nonsense").map(&:id)).to eq([ newer.id, old_and_popular.id ])
    end
  end

  describe ".best_for" do
    let(:post) { create(:post) }

    # いいねを作成順と逆向きに振る。同じ向きに振ると likes_count DESC と
    # created_at DESC の並びが一致し、best_for がいいねを見ていなくても通ってしまう
    # （listing_for 側で「古いほうに多く付ける」としているのと同じ理由）。
    it "いいねの多い順に BEST_LIMIT 件まで返す" do
      attempts = create_list(:attempt, 4, :published, post: post)
      attempts.each_with_index { |attempt, index| create_list(:like, 4 - index, attempt: attempt) }

      expect(Attempt.best_for(post).map(&:id)).to eq(attempts.first(3).map(&:id))
    end

    it "挑戦が BEST_LIMIT 件未満ならその件数だけ返す" do
      older = create(:attempt, :published, post: post, created_at: 2.days.ago)
      newer = create(:attempt, :published, post: post, created_at: 1.day.ago)

      expect(Attempt.best_for(post).map(&:id)).to eq([ newer.id, older.id ])
    end

    it "挑戦が無ければ空" do
      expect(Attempt.best_for(post)).to be_empty
    end

    # listing_for 経由であることの固定。ここが直接 kept.where(post:) を書くように
    # 変わると、下書きが表彰台に出る。
    it "下書き・削除済み・他のお題の挑戦を含めない" do
      create(:attempt, post: post)
      create(:attempt, :published, post: post).discard!
      create(:attempt, :published, post: create(:post))
      published = create(:attempt, :published, post: post)

      expect(Attempt.best_for(post).map(&:id)).to eq([ published.id ])
    end
  end

  describe ".listing_for_user" do
    let(:user) { create(:user) }

    # 新着順であることを見るため、作成順は期待する順序と逆にする。
    it "status: :published は自分の公開済みの挑戦を新着順で返す" do
      older = create(:attempt, :published, user: user, created_at: 2.days.ago)
      newer = create(:attempt, :published, user: user, created_at: 1.day.ago)

      expect(Attempt.listing_for_user(user, status: :published).map(&:id)).to eq([ newer.id, older.id ])
    end

    it "status: :draft は下書きだけを返す" do
      draft = create(:attempt, user: user)
      create(:attempt, :published, user: user)

      expect(Attempt.listing_for_user(user, status: :draft).map(&:id)).to eq([ draft.id ])
    end

    it "生成中・失敗はどちらの status でも返さない" do
      create(:attempt, :generating, user: user)
      create(:attempt, :failed, user: user)

      expect(Attempt.listing_for_user(user, status: :published)).to be_empty
      expect(Attempt.listing_for_user(user, status: :draft)).to be_empty
    end

    it "他人の挑戦を含めない" do
      create(:attempt, :published)

      expect(Attempt.listing_for_user(user, status: :published)).to be_empty
    end

    it "削除済みの挑戦を含めない" do
      create(:attempt, :published, user: user).discard!

      expect(Attempt.listing_for_user(user, status: :published)).to be_empty
    end

    # Post#discard は挑戦にカスケードしない。ここで隠すと、片付ける手段
    # （DELETE /api/attempts/:id）に画面から辿り着けなくなる（4-4 案A の前提）。
    it "削除済みのお題にぶら下がる自分の挑戦は含める" do
      post = create(:post)
      attempt = create(:attempt, :published, post: post, user: user)
      post.discard!

      expect(Attempt.listing_for_user(user, status: :published).map(&:id)).to eq([ attempt.id ])
    end

    it "likes_count を持つ" do
      attempt = create(:attempt, :published, user: user)
      create_list(:like, 2, attempt: attempt)

      expect(Attempt.listing_for_user(user, status: :published).first.likes_count).to eq(2)
    end
  end
end
