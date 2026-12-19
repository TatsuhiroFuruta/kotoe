import { API_BASE_URL } from "../support/env";
import { expect, test } from "../support/csp";

// CSP のヘッダと nonce（issue 8-5）。違反の検査は support/csp.ts の fixture が全テストで行う。
//
// / と /signup は 8-5 の前は静的にプリレンダリングされていたページ（/posts は searchParams を
// 読むので元から動的）。作り置きのページには nonce が入らず、遮断モードで Next.js のスクリプトが
// 止まるので、全ページが動的になっていることをここで押さえる。

function nonceOf(csp: string): string {
  const match = /'nonce-([^']+)'/.exec(csp);
  if (!match) throw new Error(`CSP に nonce がありません: ${csp}`);
  return match[1];
}

for (const path of ["/", "/signup", "/posts"]) {
  test(`${path} に遮断の CSP が付き、すべてのスクリプトに同じ nonce がある`, async ({ page }) => {
    const response = await page.goto(path);
    const headers = response!.headers();

    expect(headers["content-security-policy-report-only"]).toBeUndefined();
    const csp = headers["content-security-policy"];
    expect(csp).toContain("script-src 'self' 'nonce-");
    expect(csp).toContain(`connect-src 'self' ${API_BASE_URL}`);

    // ブラウザは DOM の nonce 属性を空にして隠すので、プロパティで読む。
    const nonces = await page
      .locator("script")
      .evaluateAll((els) => els.map((el) => (el as HTMLScriptElement).nonce));
    expect(nonces.length).toBeGreaterThan(0);
    expect(nonces).toEqual(nonces.map(() => nonceOf(csp)));
  });
}

test("nonce は読み込みのたびに変わる", async ({ page }) => {
  const first = await page.goto("/signup");
  const second = await page.goto("/signup");
  const a = nonceOf(first!.headers()["content-security-policy"]);
  const b = nonceOf(second!.headers()["content-security-policy"]);
  expect(a).not.toBe(b);
});

// ブラウザの文書の先読み（<link rel=prefetch> など。古い Chrome は Purpose: prefetch を付け、
// 結果を数分取っておいて後の表示に使うことがある）も、CSP の付いた HTML を受け取ること。
// 除外してよいのは next/link の先読み（next-router-prefetch、中身は HTML ではなく RSC のデータ）だけ。
test("Purpose: prefetch 付きの文書の取得にも CSP が付く", async ({ request }) => {
  const response = await request.get("/signup", { headers: { Purpose: "prefetch" } });
  expect(response.headers()["content-security-policy"]).toContain("'nonce-");
});
