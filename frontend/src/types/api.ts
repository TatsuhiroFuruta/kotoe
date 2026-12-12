// Rails API のレスポンスの型。

/** GET /api/health */
export type HealthResponse = {
  status: "ok" | "error";
  database: "ok" | "error";
};

/** 認証系 API とユーザー表現。POST /api/auth/sign_in などが返す形。 */
export type User = {
  id: number;
  name: string;
  email: string;
};

/**
 * GET /api/me。User に統計が付く。
 * stats は AuthProvider では保持しない。ログイン時点のスナップショットにすぎず、
 * お題を投稿しても挑戦されても更新されないため、認証コンテキストに置くと
 * 7-6 のマイページヘッダーが必ず古い値を表示することになる。7-6 が自分で取る。
 */
export type MeResponse = User & {
  stats: {
    posts_count: number;
    attempts_count: number;
    likes_received_count: number;
  };
};

/** 401 のボディ（Warden の FailureApp）。文言ではなくコードが来る。 */
export type AuthErrorBody = {
  error: "invalid_credentials" | "unauthorized";
};

/** 422 のボディ。値は属性ごとのエラーコードの配列（"taken" / "blank" など）。 */
export type ValidationErrorBody = {
  errors: Record<string, string[]>;
};

/** 他人に見せるユーザーの表現（UserSerializer.public_profile）。email を含まない。 */
export type PublicUser = {
  id: number;
  name: string;
};

/**
 * お題 1 件（PostSerializer）。一覧・詳細・作成の応答で共通。
 * attempts_count / likes_count は公開済みの挑戦だけを数えた値。
 */
export type PostSummary = {
  id: number;
  /** 無題なら null（3-3）。表示は PostTitleText / postImageAlt を通す */
  title: string | null;
  /** Cloudinary の public_id。表示には必ず cloudinaryUrl() を通す */
  image_public_id: string;
  user: PublicUser;
  attempts_count: number;
  likes_count: number;
  /** リクエストした本人がお気に入り済みか。未ログインなら常に false。一覧では描画しない */
  favorited: boolean;
  /** ISO 8601（UTC） */
  created_at: string;
};

/** kaminari のページ情報（PaginationSerializer）。1 ページの件数はサーバーが 12 に固定している。 */
export type PaginationMeta = {
  current_page: number;
  total_pages: number;
  total_count: number;
};

/** GET /api/posts */
export type PostsIndexResponse = {
  posts: PostSummary[];
  meta: PaginationMeta;
};

/** 挑戦の状態。published と failed が終端（4-2）。 */
export type AttemptStatus = "draft" | "generating" | "published" | "failed";

/**
 * 生成が失敗した理由（Attempt::FAILURE_REASONS）。文言はフロントの辞書
 * （lib/attempts/attempt-messages.ts）が持つ。未知の値が来ても表示は辞書側が丸める。
 */
export type FailureReason =
  | "content_policy"
  | "rate_limited"
  | "api_error"
  | "upload_failed"
  | "internal_error"
  | "generation_disabled";

/**
 * 挑戦 1 件（AttemptSerializer）。お題詳細の一覧・表彰台と、挑戦 API で共通。
 * お題詳細に出るのは published だけ（Attempt.listing_for）。
 */
export type Attempt = {
  id: number;
  description: string;
  /** published 以外は null。表示には必ず cloudinaryUrl() を通す */
  generated_image_public_id: string | null;
  status: AttemptStatus;
  /** failed のときだけ値が入る */
  failure_reason: FailureReason | null;
  /** 8-4（CLIP）まで常に null。描画しない */
  similarity_score: number | null;
  user: PublicUser;
  likes_count: number;
  /** リクエストした本人がいいね済みか。未ログインなら常に false。描画するのは比較ビューだけ */
  liked: boolean;
  /** ISO 8601（UTC） */
  created_at: string;
};

/**
 * me/attempts・me/drafts の post。削除済みなら title と image_public_id は null（6-3）。
 * 削除済みでなくても、無題なら title は null（3-3）。削除済みかは title ではなく discarded で見る。
 */
export type AttemptPostSummary = {
  id: number;
  title: string | null;
  image_public_id: string | null;
  discarded: boolean;
};

export type MyAttempt = Attempt & { post: AttemptPostSummary };

/** GET /api/me/attempts・/api/me/drafts。どちらもキーは attempts */
export type MyAttemptsResponse = { attempts: MyAttempt[]; meta: PaginationMeta };

/**
 * GET /api/posts/:id。
 * meta は attempts のページングだけを指す。best_attempts はページングを持たず、
 * sort・page によらず常にいいね上位 3 件（6-1）。同じ挑戦が両方に現れうる。
 */
export type PostDetailResponse = {
  post: PostSummary;
  best_attempts: Attempt[];
  attempts: Attempt[];
  meta: PaginationMeta;
};

/** POST / DELETE /api/posts/:id/favorite。どちらも冪等で、更新後の favorited を含む。 */
export type FavoriteResponse = {
  post: PostSummary;
};

/**
 * POST /api/posts（201）。FavoriteResponse と形は同じだが意味が違うので、名前を分けておく
 * （片方の形が変わったときに、もう片方が巻き込まれないように）。
 */
export type PostCreateResponse = {
  post: PostSummary;
};

/** PATCH /api/posts/:id（200）。タイトルの編集（3-3）。名前を分ける理由は PostCreateResponse と同じ */
export type PostUpdateResponse = {
  post: PostSummary;
};

/** POST /api/posts/:id/attempts・PATCH /api/attempts/:id・POST /api/attempts/:id/generate */
export type AttemptResponse = {
  attempt: Attempt;
};

/**
 * GET /api/attempts/:id の post で、お題が削除済みのとき（4-7）。API は title と image_public_id を
 * null で返すが、型には持たせない。読むと「無題」「画像なし」のお題と同じ見え方になり、伏せたことに気づけない。
 */
export type DiscardedAttemptPost = { id: number; discarded: true };

/** GET /api/attempts/:id の post。discarded で絞ってから中身を読む */
export type AttemptShowPost = (PostSummary & { discarded: false }) | DiscardedAttemptPost;

/**
 * GET /api/attempts/:id。published 以外は本人にしか見えず、それ以外は 404。
 * お題が削除済みでも返る（4-7）。
 */
export type AttemptShowResponse = {
  attempt: Attempt;
  post: AttemptShowPost;
};

/** POST / DELETE /api/attempts/:id/like。どちらも冪等で、更新後の liked と likes_count を含む。 */
export type LikeResponse = {
  attempt: Attempt;
};

/**
 * 生成を起動できなかったときのボディ（422 / 503）。limit は個人の上限のときだけ、
 * resets_at（JST の翌 0 時を UTC の ISO 8601 で）は上限のときだけ付く。
 */
export type GenerationErrorBody = {
  error: string;
  limit?: number;
  resets_at?: string;
};
