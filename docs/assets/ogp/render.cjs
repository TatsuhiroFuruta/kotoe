// ogp.html を frontend/src/app/opengraph-image.png に書き出す。
// 使い方（macOS。ヒラギノを使うため）: cd e2e && npm ci && npx playwright install chromium-headless-shell
//   そのあとリポジトリの直下で node docs/assets/ogp/render.cjs
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "../../..");
const { chromium } = require(path.join(root, "e2e/node_modules/playwright-core"));

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    await page.goto(pathToFileURL(path.join(__dirname, "ogp.html")).href);
    await page.screenshot({ path: path.join(root, "frontend/src/app/opengraph-image.png") });
  } finally {
    await browser.close();
  }
})();
