// @vitest-environment node
import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api";
import { settlePublishRefetch } from "@/lib/posts/publish-refetch";

const notFound = { kind: "failure", error: new ApiError(404, { error: "not_found" }) } as const;
const serverError = { kind: "failure", error: new ApiError(500, null) } as const;
const networkError = { kind: "failure", error: new TypeError("Failed to fetch") } as const;
const success = { kind: "success" } as const;

describe("settlePublishRefetch", () => {
  it("公開を受けた取り直しが 404 なら案内を出し、印を消す", () => {
    expect(settlePublishRefetch(true, notFound)).toEqual({ showNotice: true, stopAwaiting: true });
  });

  it("公開を受けた取り直しが成功したら案内を出さず、印を消す", () => {
    expect(settlePublishRefetch(true, success)).toEqual({ showNotice: false, stopAwaiting: true });
  });

  // お題が消えたかどうかまだ分からない。印を残し、再試行が 404 なら案内できるようにする。
  it("公開を受けた取り直しが 5xx なら案内を出さず、印を残す", () => {
    expect(settlePublishRefetch(true, serverError)).toEqual({ showNotice: false, stopAwaiting: false });
  });

  it("公開を受けた取り直しが通信エラーなら案内を出さず、印を残す", () => {
    expect(settlePublishRefetch(true, networkError)).toEqual({ showNotice: false, stopAwaiting: false });
  });

  // 取得の途中で公開が起きて印が立った場合に、その印を消さないため。
  it("公開と関係のない取得の 404 では案内を出さず、印に触れない", () => {
    expect(settlePublishRefetch(false, notFound)).toEqual({ showNotice: false, stopAwaiting: false });
  });

  it("公開と関係のない取得が成功しても印に触れない", () => {
    expect(settlePublishRefetch(false, success)).toEqual({ showNotice: false, stopAwaiting: false });
  });
});
