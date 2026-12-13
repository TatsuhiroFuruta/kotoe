"use client";

import { useRef, useState } from "react";

import { buttonClasses } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ApiError, apiFetch } from "@/lib/api";
import { fallbackErrorMessage } from "@/lib/attempts/attempt-messages";
import { toast } from "@/lib/toast/toast-store";

/**
 * 「削除」ボタンと確認ダイアログ。挑戦・下書き（7-6b）とお題（7-6c）で使う。
 * 振る舞いは 7-6b 設計書 決定 4・5 のまま。対象ごとの違いは、送り先と文言だけ。
 *
 * 404 は成功と同じに扱う。別のタブで消した・既に消えている、のどちらでも「もう無い」ことに
 * 変わりはなく、失敗と見せると押し直しても直らないエラーが残る（7-6b 決定 4）。
 */
export function DeleteButton({
  apiPath,
  title,
  note,
  doneMessage,
  onDeleted,
}: {
  /** DELETE を送るパス（例：`/api/posts/12`） */
  apiPath: string;
  /** 確認ダイアログの見出し */
  title: string;
  /** 確認ダイアログの注記。無ければ出さない */
  note?: string;
  /** 成功トーストの文言 */
  doneMessage: string;
  onDeleted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleted, setDeleted] = useState(false);
  // state の pending は再描画まで反映されないので、同じタスク内の連打は ref で止める（7-5 と同じ）。
  const sendingRef = useRef(false);

  function close() {
    setOpen(false);
    setError(null);
    // 開いた「削除」へのフォーカスの復元は、<dialog> の close() に任せる
    // （Esc・「やめる」のどちらでも戻ることを Chrome で確認、2026-10-30）。
  }

  async function handleConfirm() {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setPending(true);
    setError(null);

    try {
      await apiFetch<unknown>(apiPath, { method: "DELETE" });
    } catch (caught: unknown) {
      if (!(caught instanceof ApiError && caught.status === 404)) {
        sendingRef.current = false;
        setPending(false);
        // 失効。理由のトーストは api.ts が出している（7-2.6）。ダイアログに残しても押し直せない。
        if (caught instanceof ApiError && caught.status === 401) {
          close();
          return;
        }
        setError(fallbackErrorMessage(caught));
        return;
      }
    }

    toast.success(doneMessage);
    // 挑戦詳細・お題詳細では、移り先の読み込みが終わるまでこのボタンが残る。送信中のままだと押し直したときに
    // 「処理中…」で閉じられないダイアログが開き、送信中を解くだけだと二度目の DELETE（404 で成功扱い）と
    // トーストが重なる。もう消したので、ボタンごと押せなくする（sendingRef は true のまま）。
    setDeleted(true);
    setPending(false);
    setOpen(false);
    onDeleted();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={deleted}
        className={`${buttonClasses({ variant: "secondary", size: "sm" })} text-sm`}
      >
        削除
      </button>
      <ConfirmDialog
        open={open}
        title={title}
        note={note}
        confirmLabel="削除する"
        pending={pending}
        error={error}
        onConfirm={handleConfirm}
        onCancel={close}
      />
    </>
  );
}
