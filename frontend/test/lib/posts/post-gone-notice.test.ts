// @vitest-environment node
import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api";
import { settlePostDetailFetch } from "@/lib/posts/post-gone-notice";

const notFound = { kind: "failure", error: new ApiError(404, { error: "not_found" }) } as const;
const serverError = { kind: "failure", error: new ApiError(500, null) } as const;
const networkError = { kind: "failure", error: new TypeError("Failed to fetch") } as const;
const success = { kind: "success" } as const;

const afterPublish = { fromPublish: true, generating: false };
const whileGenerating = { fromPublish: false, generating: true };
const unrelated = { fromPublish: false, generating: false };

describe("settlePostDetailFetch", () => {
  describe("公開を受けた取り直し", () => {
    it("404 なら公開後の案内を出し、印を消す", () => {
      expect(settlePostDetailFetch(afterPublish, notFound)).toEqual({ notice: "published", stopAwaiting: true });
    });

    it("成功したら案内を出さず、印を消す", () => {
      expect(settlePostDetailFetch(afterPublish, success)).toEqual({ notice: null, stopAwaiting: true });
    });

    // お題が消えたかどうかまだ分からない。印を残し、再試行が 404 なら案内できるようにする。
    it("5xx なら案内を出さず、印を残す", () => {
      expect(settlePostDetailFetch(afterPublish, serverError)).toEqual({ notice: null, stopAwaiting: false });
    });

    it("通信エラーなら案内を出さず、印を残す", () => {
      expect(settlePostDetailFetch(afterPublish, networkError)).toEqual({ notice: null, stopAwaiting: false });
    });

    // 公開済みなので、生成中の文言ではなく公開後の文言にする。
    it("次の生成が始まっていても、404 なら公開後の案内を出す", () => {
      expect(settlePostDetailFetch({ fromPublish: true, generating: true }, notFound)).toEqual({
        notice: "published",
        stopAwaiting: true,
      });
    });
  });

  describe("生成中の取得（並び替え・ページ送り・再試行）", () => {
    // 404 で描写フォームごと画面から外れ、公開を知る手段がなくなる。生成はサーバーで続く。
    it("404 なら生成中の案内を出す", () => {
      expect(settlePostDetailFetch(whileGenerating, notFound)).toEqual({ notice: "generating", stopAwaiting: false });
    });

    it("5xx なら案内を出さない", () => {
      expect(settlePostDetailFetch(whileGenerating, serverError)).toEqual({ notice: null, stopAwaiting: false });
    });

    it("成功したら案内を出さない", () => {
      expect(settlePostDetailFetch(whileGenerating, success)).toEqual({ notice: null, stopAwaiting: false });
    });
  });

  describe("公開とも生成とも関係のない取得", () => {
    it("404 では案内を出さず、印に触れない", () => {
      expect(settlePostDetailFetch(unrelated, notFound)).toEqual({ notice: null, stopAwaiting: false });
    });

    // 取得の途中で公開が起きて立った印を消さないため。
    it("成功しても印に触れない", () => {
      expect(settlePostDetailFetch(unrelated, success)).toEqual({ notice: null, stopAwaiting: false });
    });
  });
});
