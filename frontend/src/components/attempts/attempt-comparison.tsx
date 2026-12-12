import { cloudinaryUrlOrNull, postImageUrlOrNull } from "@/lib/cloudinary";
import { postImageAlt } from "@/lib/posts/post-title";
import type { Attempt, AttemptShowPost } from "@/types/api";

// 再現画像はカード・結果パネルと、元画像はお題詳細のヒーローと同じ変換にし、Cloudinary の
// 派生画像を共有する（7-3b 設計書「決定 4」・cloudinary.ts の「1 画像 1 サイズ」）。
const GENERATED_IMAGE_WIDTH = 640;

/**
 * 元画像と再現画像を、同じ幅の正方形枠 2 つで並べる（7-4 設計書「決定 4」）。
 * 順番は元画像 → 再現画像（お題 → 再現の時系列。お題詳細と同じ並び）。
 *
 * 元画像は縦横比が自由で、切り抜かない（描写の対象そのもののため。7-3b 決定 4）。
 * 枠に object-contain で収め、余白は bg-line の帯になる。再現画像は 1:1 なので枠いっぱいになる。
 *
 * お題が削除済みなら、元画像の代わりに同じ寸法の空枠と説明を出す（4-7。API も元画像を返さない）。
 */
export function AttemptComparison({ post, attempt }: { post: AttemptShowPost; attempt: Attempt }) {
  const publicId = attempt.generated_image_public_id;
  const generatedSrc =
    publicId === null
      ? null
      : cloudinaryUrlOrNull(publicId, { width: GENERATED_IMAGE_WIDTH, aspect: "1:1" });

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {post.discarded ? (
        <DiscardedOriginalFigure />
      ) : (
        <ComparisonFigure
          caption="お題"
          src={postImageUrlOrNull(post.image_public_id)}
          alt={postImageAlt(post.title)}
          fit="contain"
        />
      )}
      {/* alt に描写文を入れない。長文になりうるうえ、画像の中身ではなく「当てようとした言葉」のため（カードと同じ）。 */}
      <ComparisonFigure
        caption="再現"
        src={generatedSrc}
        alt={`${attempt.user.name} さんの再現画像`}
        fit="cover"
      />
    </div>
  );
}

function ComparisonFigure({
  caption,
  src,
  alt,
  fit,
}: {
  caption: string;
  src: string | null;
  alt: string;
  fit: "contain" | "cover";
}) {
  const fitClass = fit === "contain" ? "object-contain" : "object-cover";

  return (
    <figure className="flex min-w-0 flex-col gap-2">
      <figcaption className="text-sm font-semibold text-ink-muted">{caption}</figcaption>
      {/*
        next/image ではなく <img>（7-3a 設計書「決定 4」）。loading="lazy" にしない（ページの主役で、
        最初に見える画像のため）。URL を組み立てられないときは同じ寸法の空枠を出す（カードと同じ）。
      */}
      {src === null ? (
        <div role="img" aria-label={alt} className="aspect-square w-full rounded-card bg-line" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          className={`aspect-square w-full rounded-card bg-line ${fitClass}`}
        />
      )}
    </figure>
  );
}

/** お題が削除済みのときの元画像の枠。寸法は ComparisonFigure の空枠と同じにして、並びを崩さない。 */
function DiscardedOriginalFigure() {
  return (
    <figure className="flex min-w-0 flex-col gap-2">
      <figcaption className="text-sm font-semibold text-ink-muted">お題</figcaption>
      <div
        role="img"
        aria-label="元画像は表示できません"
        className="flex aspect-square w-full items-center justify-center rounded-card bg-line p-4 text-center"
      >
        {/* 読み上げは親の aria-label が担うので、見た目の文だけにする（二重に読ませない）。 */}
        <span aria-hidden="true" className="text-sm text-ink-muted">
          元画像は表示できません
        </span>
      </div>
    </figure>
  );
}
