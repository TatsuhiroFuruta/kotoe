/**
 * お題詳細で、描写フォームの公開を受けた取り直しが終わったときの扱い（7-6c 設計書 決定 3）。
 *
 * 生成中にお題が削除されると、公開を受けた取り直しが 404 になる。そのときだけ、画像の見られる場所を案内する。
 * 印（PostDetail の awaitingPublishRefetchRef）を消すのは、お題があるかどうかが分かったとき（成功か 404）だけ。
 * 5xx・通信エラーではまだ分からないので印を残し、再試行が 404 になったときに案内できるようにする。
 *
 * 公開と関係のない取得（fromPublish が false）では印に触れない。取得の途中で公開が起きて立った印を
 * 消さないため。中断した取得はここに来る前に呼び出し側で除く。
 */

import { ApiError } from "@/lib/api";

export type PublishRefetchResult = { kind: "success" } | { kind: "failure"; error: unknown };

export function settlePublishRefetch(
  fromPublish: boolean,
  result: PublishRefetchResult,
): { showNotice: boolean; stopAwaiting: boolean } {
  if (!fromPublish) return { showNotice: false, stopAwaiting: false };
  if (result.kind === "success") return { showNotice: false, stopAwaiting: true };

  const notFound = result.error instanceof ApiError && result.error.status === 404;
  return { showNotice: notFound, stopAwaiting: notFound };
}
