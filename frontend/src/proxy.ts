import { NextResponse, type NextRequest } from "next/server";

import { buildCsp, CSP_HEADER, cspHeaderName } from "@/lib/security/csp";

/**
 * リクエストごとに nonce を作り、CSP を付ける（issue 8-5）。
 * 形は Next.js の同梱ドキュメント（01-app/02-guides/content-security-policy.md）の
 * 「Adding a nonce with Proxy」に合わせている。ポリシーの中身は src/lib/security/csp.ts。
 *
 * 既定は遮断。CSP_REPORT_ONLY=1 のときだけ、ブラウザに返すヘッダを Report-Only にする
 * （観測の間だけ Vercel に置く。手順は docs/deployment.md）。
 */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = buildCsp({
    nonce,
    apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL,
    isDev: process.env.NODE_ENV === "development",
  });

  // Next.js は描画のときに「リクエストの」CSP ヘッダから nonce を読み、自分のスクリプトに付ける
  // （16.2.10 の app-render.js は content-security-policy を先に、無ければ -report-only を読む）。
  // ブラウザには送られない内部のヘッダなので、モードに関わらず先に読まれる遮断の名前で渡す。
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set(CSP_HEADER, policy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(cspHeaderName(process.env.CSP_REPORT_ONLY), policy);
  return response;
}

export const config = {
  matcher: [
    {
      // 静的ファイル・画像最適化・favicon にはヘッダが要らない。api は Route Handler 用（今は無い）。
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      // next/link の先読みは除く。中身は RSC のデータで、HTML として表示されることは無い。
      // 同梱ドキュメントの例は purpose: prefetch も除くが、それはブラウザの文書の先読みで、
      // 取っておかれた HTML が後で表示されうるので除かない（CSP 無しの HTML を返さない）。
      missing: [{ type: "header", key: "next-router-prefetch" }],
    },
  ],
};
