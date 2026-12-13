"use client";

import { DeleteButton } from "@/components/ui/delete-button";
import {
  ATTEMPT_DELETED_MESSAGE,
  DELETE_ATTEMPT_NOTE,
  DELETE_ATTEMPT_TITLE,
  DELETE_DRAFT_TITLE,
  DRAFT_DELETED_MESSAGE,
} from "@/lib/attempts/attempt-messages";

const COPY = {
  attempt: { title: DELETE_ATTEMPT_TITLE, note: DELETE_ATTEMPT_NOTE, done: ATTEMPT_DELETED_MESSAGE },
  // 下書きはまだ生成回数を使っていないので、回数の注記を付けない（7-6b 設計書 決定 5）。
  draft: { title: DELETE_DRAFT_TITLE, note: undefined, done: DRAFT_DELETED_MESSAGE },
} as const;

/**
 * 挑戦・下書きの「削除」ボタン。マイページの 2 タブと挑戦詳細で使う（7-6b 決定 3）。
 * 確認ダイアログと送信の扱いは DeleteButton が持つ。
 */
export function DeleteAttemptButton({
  attemptId,
  kind,
  onDeleted,
}: {
  attemptId: number;
  kind: "attempt" | "draft";
  onDeleted: () => void;
}) {
  const copy = COPY[kind];

  return (
    <DeleteButton
      apiPath={`/api/attempts/${attemptId}`}
      title={copy.title}
      note={copy.note}
      doneMessage={copy.done}
      onDeleted={onDeleted}
    />
  );
}
