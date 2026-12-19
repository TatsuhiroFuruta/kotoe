// @vitest-environment node
import { describe, expect, it } from "vitest";

import { buildCsp, cspHeaderName } from "@/lib/security/csp";

const N = "bm9uY2U=";

describe("buildCsp", () => {
  it("本番・https の API：決まった順の全指示と upgrade-insecure-requests", () => {
    expect(buildCsp({ nonce: N, apiBaseUrl: "https://kotoe-api.onrender.com", isDev: false })).toBe(
      "default-src 'self'; script-src 'self' 'nonce-bm9uY2U=' 'strict-dynamic'; style-src 'self' 'nonce-bm9uY2U='; " +
        "img-src 'self' blob: data: https://res.cloudinary.com; font-src 'self'; " +
        "connect-src 'self' https://kotoe-api.onrender.com; object-src 'none'; base-uri 'self'; " +
        "form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
    );
  });

  it("開発：script-src に 'unsafe-eval'、style-src は 'unsafe-inline'。http の API なので upgrade なし", () => {
    expect(buildCsp({ nonce: N, apiBaseUrl: "http://localhost:3000", isDev: true })).toBe(
      "default-src 'self'; script-src 'self' 'nonce-bm9uY2U=' 'strict-dynamic' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' blob: data: https://res.cloudinary.com; font-src 'self'; " +
        "connect-src 'self' http://localhost:3000; object-src 'none'; base-uri 'self'; " +
        "form-action 'self'; frame-ancestors 'none'",
    );
  });

  it("本番・http の API（E2E と同じ）：style-src は nonce、緩める指示も upgrade も無い", () => {
    const csp = buildCsp({ nonce: N, apiBaseUrl: "http://localhost:3100", isDev: false });
    expect(csp).toContain("style-src 'self' 'nonce-bm9uY2U=';");
    expect(csp).toContain("connect-src 'self' http://localhost:3100;");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });

  it("API の URL のパスと末尾のスラッシュは落とし、オリジンだけを connect-src に入れる", () => {
    const csp = buildCsp({ nonce: N, apiBaseUrl: "https://api.example.com/api/v1/", isDev: false });
    expect(csp).toContain("connect-src 'self' https://api.example.com;");
    expect(csp).not.toContain("/api/v1");
  });

  it.each([undefined, "", "not a url"])(
    "API の URL が %j なら connect-src は 'self' だけで、upgrade も付けない",
    (apiBaseUrl) => {
      const csp = buildCsp({ nonce: N, apiBaseUrl, isDev: false });
      expect(csp).toContain("connect-src 'self'; ");
      expect(csp).not.toContain("upgrade-insecure-requests");
    },
  );
});

describe("cspHeaderName", () => {
  it("\"1\" のときだけ Report-Only", () => {
    expect(cspHeaderName("1")).toBe("Content-Security-Policy-Report-Only");
  });

  it.each([undefined, "", "0", "true", " 1"])("%j は遮断（打ち間違いで緩む側に倒さない）", (value) => {
    expect(cspHeaderName(value)).toBe("Content-Security-Policy");
  });
});
