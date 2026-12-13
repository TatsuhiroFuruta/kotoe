"use client";

import { DeletePostButton } from "@/components/posts/delete-post-button";
import { FavoriteButton } from "@/components/posts/favorite-button";
import { PostTitleText } from "@/components/posts/post-title-text";
import { useAuth } from "@/lib/auth/auth-context";
import { postImageUrlOrNull } from "@/lib/cloudinary";
import { postImageAlt } from "@/lib/posts/post-title";
import type { PostSummary } from "@/types/api";

/**
 * 元画像・タイトル・投稿者・お気に入り。
 *
 * 元画像は aspect を渡さず切り抜かない（7-3b 設計書「決定 4」）。描写の対象そのものなので、
 * 一覧のサムネイルのように 4:3 に切ると描写すべき部分が見えなくなる。
 *
 * 表示の枠は画像そのものの縦横比にする（w-auto h-auto）。横幅は本文の幅まで、高さは 70vh
 * までに縮めて中央に置く。枠を本文の幅に固定して object-contain で収めると、横長の画像以外
 * （4:3・正方形・縦長の写真）では左右に枠の背景が帯になって見えるため。
 * 小さい画像も c_fit が 1280 の枠まで拡大して配信するので、切手大にはならない。
 *
 * 削除は投稿者本人にだけ出す（7-6c）。ログイン状態の確定前（loading）は出さない。
 */
export function PostHero({
  post,
  favorited,
  onFavoritedChange,
  onDeleted,
}: {
  post: PostSummary;
  favorited: boolean;
  onFavoritedChange: (favorited: boolean) => void;
  /** 投稿者がお題を削除したあと */
  onDeleted: () => void;
}) {
  const auth = useAuth();
  const src = postImageUrlOrNull(post.image_public_id);
  const isOwner = auth.status === "authenticated" && auth.user.id === post.user.id;

  return (
    <section className="flex flex-col gap-4">
      {/*
        next/image ではなく <img>（7-3a 設計書「決定 4」）。loading="lazy" にしない
        （ページの主役で、最初に見える画像のため）。
      */}
      {src === null ? (
        <div role="img" aria-label={postImageAlt(post.title)} className="aspect-4/3 w-full rounded-card bg-line" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={postImageAlt(post.title)}
          className="mx-auto block h-auto max-h-[70vh] w-auto max-w-full rounded-card"
        />
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          {/* 公開 UGC。{value} のまま置く。長い英数字のタイトルがはみ出さないよう wrap-break-word。 */}
          <h1 className="text-2xl font-semibold tracking-tight wrap-break-word text-ink">
            <PostTitleText title={post.title} />
          </h1>
          <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-muted">
            <div className="flex min-w-0 gap-1">
              <dt>投稿者</dt>
              <dd className="truncate font-medium text-ink">{post.user.name}</dd>
            </div>
            <div className="flex gap-1">
              <dt>挑戦</dt>
              <dd className="font-medium text-ink">{post.attempts_count}</dd>
            </div>
            <div className="flex gap-1">
              <dt>いいね</dt>
              <dd className="font-medium text-ink">{post.likes_count}</dd>
            </div>
          </dl>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <FavoriteButton postId={post.id} favorited={favorited} onChange={onFavoritedChange} />
          {isOwner && <DeletePostButton postId={post.id} onDeleted={onDeleted} />}
        </div>
      </div>
    </section>
  );
}
