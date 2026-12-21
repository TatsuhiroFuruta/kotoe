import { test as base, type BrowserContext } from "@playwright/test";

export { expect } from "@playwright/test";

// CSP の違反を集めて、テストの終わりに 0 件であることを確かめる（issue 8-5）。
// spec は @playwright/test ではなく、このファイルの test を import する。
//
// E2E のフロントは CSP_REPORT_ONLY を設定しないので遮断モードで動く。許可リストに漏れがあれば、
// 画像が出ない・API に届かないといった形でも落ちるが、ここで違反そのものを一覧で出す。

export type CspViolation = { directive: string; blockedURI: string; documentURI: string };

const BINDING = "__kotoeReportCsp";

/**
 * コンテキストの全ページ（画面遷移・新しいページを含む）の CSP 違反を sink に集める。
 * テストの中で browser.newContext() から作ったコンテキストにも、これを通してから使う。
 */
export async function attachCspCollector(
  context: BrowserContext,
  sink: CspViolation[],
): Promise<BrowserContext> {
  await context.exposeBinding(BINDING, (_source, violation: CspViolation) => {
    sink.push(violation);
  });
  await context.addInitScript((binding) => {
    document.addEventListener("securitypolicyviolation", (event) => {
      const report = (window as unknown as Record<string, (v: unknown) => void>)[binding];
      report({
        directive: event.effectiveDirective,
        blockedURI: event.blockedURI,
        documentURI: event.documentURI,
      });
    });
  }, BINDING);
  return context;
}

/**
 * ページからの通知（binding の呼び出し）は非同期に届く。各ページで 1 往復しておけば、
 * それより前に送られた通知は処理済みになる。閉じたページ・遷移中で評価できないページは飛ばす。
 * テストの中で作ったコンテキストは、close() の前にこれを呼ぶ。
 */
export async function flushCspReports(context: BrowserContext): Promise<void> {
  for (const page of context.pages()) {
    if (page.isClosed()) continue;
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0))).catch(() => {});
  }
}

function format(violations: CspViolation[]): string {
  return [
    `CSP 違反が ${violations.length} 件あります（frontend/src/lib/security/csp.ts の許可リストを確認）:`,
    ...violations.map((v) => `  ${v.directive}  blocked=${v.blockedURI}  page=${v.documentURI}`),
  ].join("\n");
}

export const test = base.extend<{ cspViolations: CspViolation[] }>({
  // Playwright の決まりで、fixture の第 1 引数は分割代入で書く（使わなくても {}）。
  cspViolations: async ({}, use) => {
    await use([]);
  },
  context: async ({ context, cspViolations }, use) => {
    await attachCspCollector(context, cspViolations);
    await use(context);
    await flushCspReports(context);
    base.expect(cspViolations, format(cspViolations)).toEqual([]);
  },
});
