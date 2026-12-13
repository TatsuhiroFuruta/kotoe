/**
 * お題詳細の取得が終わったとき、お題が消えていたことを案内するかどうか（7-6c 設計書 決定 3）。
 *
 * 404 でページ全体が「お題が見つかりませんでした」に切り替わると、描写フォームも画面から外れる。
 * 生成した（している）人には、画像がどこで見られるかを案内する。
 * - published：描写フォームの公開を受けた取り直しが 404。挑戦は公開済み
 * - generating：生成中に、並び替え・ページ送り・再試行の取得が 404。生成はサーバーで続くが、
 *   フォームが外れてポーリングが止まるので、公開を受けた取り直しは起きない（/code-review の指摘）
 *
 * 公開を受けた取り直しの印（PostDetail の awaitingPublishRefetchRef）を消すのは、お題があるかどうかが
 * 分かったとき（成功か 404）だけ。5xx・通信エラーではまだ分からないので印を残し、再試行が 404 になったときに
 * 案内できるようにする。公開を受けた取り直しでない取得では印に触れない（取得の途中で公開が起きて立った印を
 * 消さないため）。中断した取得はここに来る前に呼び出し側で除く。
 */

import { ApiError } from "@/lib/api";

export type PostDetailFetchResult = { kind: "success" } | { kind: "failure"; error: unknown };

export type PostGoneNotice = "published" | "generating" | null;

export function settlePostDetailFetch(
  context: {
    /** 公開を受けた取り直しか（取得を始めた時点の印） */
    fromPublish: boolean;
    /** 応答を受けた時点で、描写フォームが生成中か */
    generating: boolean;
  },
  result: PostDetailFetchResult,
): { notice: PostGoneNotice; stopAwaiting: boolean } {
  if (result.kind === "success") return { notice: null, stopAwaiting: context.fromPublish };

  const notFound = result.error instanceof ApiError && result.error.status === 404;
  if (!notFound) return { notice: null, stopAwaiting: false };
  if (context.fromPublish) return { notice: "published", stopAwaiting: true };
  return { notice: context.generating ? "generating" : null, stopAwaiting: false };
}
