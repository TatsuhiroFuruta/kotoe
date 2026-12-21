/**
 * CSP（Content-Security-Policy）の中身とヘッダ名を決める（issue 8-5）。
 * nonce の発行とヘッダの付与は src/proxy.ts が行い、ここは文字列を作るだけにする。
 *
 * 外部から読み込むもの・通信先を足したら、ここの許可リストも直すこと。漏れていると
 * 遮断モードで止まり、E2E（e2e/support/csp.ts）が CSP 違反として落ちる。
 *
 * 'strict-dynamic' があるので、script-src にホスト名を足しても無視される。外部の
 * スクリプト（8-8 の GA4 など）は next/script に x-nonce の値を渡して読み込む。
 */

import { CLOUDINARY_ORIGIN } from "@/lib/cloudinary";

export const CSP_HEADER = "Content-Security-Policy";
export const CSP_REPORT_ONLY_HEADER = "Content-Security-Policy-Report-Only";

export type CspOptions = {
  nonce: string;
  /** NEXT_PUBLIC_API_BASE_URL。オリジンだけを connect-src に入れる。 */
  apiBaseUrl: string | undefined;
  /** 開発サーバー（NODE_ENV === "development"）か。 */
  isDev: boolean;
};

// 未設定・URL として読めないときは null。その場合 api.ts の通信もどのみち失敗するので、
// ここで例外にして全ページを落とすことはしない。
function originOf(url: string | undefined): URL | null {
  if (!url) return null;
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

export function buildCsp({ nonce, apiBaseUrl, isDev }: CspOptions): string {
  const api = originOf(apiBaseUrl);
  const nonceSource = `'nonce-${nonce}'`;

  const directives = [
    "default-src 'self'",
    // 開発だけ 'unsafe-eval'：React が開発時のデバッグ情報の再構成に eval を使う（Next.js の同梱ドキュメント）。
    `script-src 'self' ${nonceSource} 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // 開発のオーバーレイなどは nonce の無いインラインスタイルを使うため、開発だけ緩める。
    `style-src 'self' ${isDev ? "'unsafe-inline'" : nonceSource}`,
    // blob: は投稿画像のプレビュー（URL.createObjectURL、7-5）。
    `img-src 'self' blob: data: ${CLOUDINARY_ORIGIN}`,
    "font-src 'self'",
    // connect-src を省くと default-src 'self' に落ち、別オリジンの Rails API を叩けなくなる。
    `connect-src 'self'${api ? ` ${api.origin}` : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  // ローカルと E2E は http://localhost の API を叩くので、https へ書き換えさせない。
  if (api?.protocol === "https:") directives.push("upgrade-insecure-requests");

  return directives.join("; ");
}

/**
 * 応答ヘッダの名前。CSP_REPORT_ONLY が厳密に "1" のときだけ Report-Only にする。
 * 打ち間違い（"true" など）で守りが緩む側に倒れないよう、それ以外はすべて遮断。
 */
export function cspHeaderName(
  reportOnly: string | undefined,
): typeof CSP_HEADER | typeof CSP_REPORT_ONLY_HEADER {
  return reportOnly === "1" ? CSP_REPORT_ONLY_HEADER : CSP_HEADER;
}
