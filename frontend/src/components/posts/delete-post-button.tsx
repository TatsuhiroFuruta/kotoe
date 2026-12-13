"use client";

import { DeleteButton } from "@/components/ui/delete-button";
import { DELETE_POST_NOTE, DELETE_POST_TITLE, POST_DELETED_MESSAGE } from "@/lib/posts/post-messages";

/**
 * 自分のお題の「削除」ボタン（7-6c）。マイページの「投稿したお題」とお題詳細で使う。
 * API は他人・削除済みのお題に 404 を返し、DeleteButton はそれを成功と同じに扱う。
 */
export function DeletePostButton({ postId, onDeleted }: { postId: number; onDeleted: () => void }) {
  return (
    <DeleteButton
      apiPath={`/api/posts/${postId}`}
      title={DELETE_POST_TITLE}
      note={DELETE_POST_NOTE}
      doneMessage={POST_DELETED_MESSAGE}
      onDeleted={onDeleted}
    />
  );
}
