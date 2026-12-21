/**
 * Cloudinary の配信 URL を組み立てる。お題画像・生成画像の URL はすべてここを通す
 * （7-3a の一覧が最初。7-3b・7-4・7-6 が使い回す）。
 *
 * next/image を使わず <img> にこの URL を入れる。next/image の Vercel 最適化は
 * Cloudinary と二重に処理して 2 つの無料枠を両方消費し、カスタムローダーは
 * 幅ごとの srcset で変換数が約 8 倍になる。Cloudinary の無料枠は超過すると
 * 翌月まで全画像が止まるので、変換は 1 画像 1 サイズに抑える（設計書「決定 4」）。
 *
 * ダウンロード用の URL は cloudinaryDownloadUrl()（7-3c）。オリジンの固定と public_id の
 * 検証は内部の deliveryUrl() を共有する（同じ検証を 2 箇所に書かない）。
 */

// 固定する。img の src に入る値なので、public_id がどんな文字列でも
// このオリジンの外へ出られないようにする（CLAUDE.md の XSS：href / src）。
// CSP の img-src（src/lib/security/csp.ts）もこの値を使う。
export const CLOUDINARY_ORIGIN = "https://res.cloudinary.com";

/**
 * 縦横比はリテラル型に絞り、変換文字列を呼び出し側に書かせない。
 * 自由に書けると、呼び出しごとに少しずつ違う変換が生まれ、それぞれが
 * 別の派生画像として変換数を消費する。
 */
export type CloudinaryAspect = "4:3" | "1:1";

/**
 * aspect を省くと切り抜かない（c_fit：幅×幅の正方形に縦横比を保って収める。小さい画像は
 * 拡大、大きい画像は縮小される）。お題の元画像は描写の対象そのものなので、詳細のヒーローでは
 * 切り抜かない（7-3b 設計書「決定 4」）。高さにも同じ上限を付けるのは、縦に極端に長い画像を
 * 実寸のまま転送しないため。
 * 一覧のサムネイルや生成画像のようにグリッドを揃えたい場所だけ aspect を渡す。
 */
export type CloudinaryOptions = { width: number; aspect?: CloudinaryAspect };

/**
 * 配信 URL の組み立てと、その前提の検証。表示用・ダウンロード用の両方がここを通る。
 * caller はエラーメッセージに出す呼び出し元の名前（どちらの関数で落ちたかを残すため）。
 */
function deliveryUrl(publicId: string, transformation: string, caller: string): string {
  // 関数の中で読む（モジュールの先頭で読まない）。Next は
  // process.env.NEXT_PUBLIC_* という字面をビルド時に値へ置き換えるので
  // どちらでも本番は動くが、中で読めばテストが vi.stubEnv で差し替えられる。
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  if (!cloudName) {
    throw new Error("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME が設定されていません");
  }

  // public_id は kotoe/<env>/posts/<id> のように / を含む。/ はパスの区切りとして
  // 残し、セグメントごとにエンコードする（? や # が残ると public_id が途中で切れる）。
  //
  // 空・. ・.. のセグメントは拒否する。encodeURIComponent はこれらをそのまま残すので、
  // URL の正規化でパスを上へ辿られる。バックエンドが発行する public_id には
  // 現れないので、来たらデータの異常として落とす。
  const segments = publicId.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw new Error(`${caller}: public_id の形式が不正です`);
  }
  const path = segments.map(encodeURIComponent).join("/");

  return `${CLOUDINARY_ORIGIN}/${encodeURIComponent(cloudName)}/image/upload/${transformation}/${path}`;
}

export function cloudinaryUrl(publicId: string, { width, aspect }: CloudinaryOptions): string {
  if (!Number.isInteger(width) || width <= 0) {
    throw new Error(`cloudinaryUrl: 幅は正の整数で指定してください（${width}）`);
  }

  // f_auto で配信形式（AVIF / WebP など）をブラウザに合わせ、q_auto で画質を自動にする。
  const size =
    aspect === undefined ? `c_fit,w_${width},h_${width}` : `c_fill,ar_${aspect},w_${width}`;

  return deliveryUrl(publicId, `${size},f_auto,q_auto`, "cloudinaryUrl");
}

/**
 * 描画中に使う版。組み立てられないときは例外にせず null を返す。
 *
 * cloudinaryUrl() の例外を描画中に投げると、error boundary が無いのでヘッダーごと
 * アプリ全体が落ちる。お題 1 件の public_id が壊れているだけで、残りの 11 件まで
 * 見られなくなる。画面側は null のときプレースホルダを描く。
 *
 * cloudinaryUrl() 自体は例外のままにしておく。黙って壊れた URL を配らないという
 * 性質は変えず、「落とすか・伏せるか」の判断だけを呼び出し側に移す。原因は
 * console.error に残す（握り潰すと、画像が出ない理由がどこにも残らない）。
 */
export function cloudinaryUrlOrNull(
  publicId: string,
  options: CloudinaryOptions,
): string | null {
  try {
    return cloudinaryUrl(publicId, options);
  } catch (error) {
    console.error("画像の URL を組み立てられませんでした", error);
    return null;
  }
}

/**
 * お題の元画像を切り抜かずに出す URL。詳細のヒーローと比較ビュー（7-4）で同じ変換を使い、
 * 派生画像を 1 つにする（上の「1 画像 1 サイズ」）。比較ビューの枠は 1280 より小さいが、
 * 別の幅にすると、お題ごとに派生画像が 1 つ増える。
 *
 * 1280 は、本文の最大幅（max-w-5xl ≒ 1024px）に対し Retina で少し足りない程度の 1 本。
 * 幅を増やすほど変換と転送量が増える（7-3a 設計書「決定 4」）。
 */
const POST_IMAGE_OPTIONS: CloudinaryOptions = { width: 1280 };

export function postImageUrlOrNull(publicId: string): string | null {
  return cloudinaryUrlOrNull(publicId, POST_IMAGE_OPTIONS);
}

/**
 * 保存名に使ってよい文字。fl_attachment:<名前> は変換文字列の一部なので、区切り
 * （, / :）や空白が混ざると別の変換として解釈される。呼び出し側は kotoe-attempt-<id> を渡す。
 */
const FILENAME_PATTERN = /^[A-Za-z0-9_-]+$/;

/**
 * 生成画像のダウンロード URL（4-3 からの申し送り）。
 *
 * - f_png：保存形式の WebP を PNG にする（.webp は macOS のプレビューで開けない環境がある）
 * - fl_attachment：Content-Disposition: attachment で返させる。<a download> は別オリジンでは
 *   効かないので、保存させるにはこれが要る
 * - 縮小しない（原寸 1024px）。表示用と変換が違うので派生画像は別になるが、押された回数しか作られない
 */
export function cloudinaryDownloadUrl(publicId: string, { filename }: { filename: string }): string {
  if (!FILENAME_PATTERN.test(filename)) {
    throw new Error(`cloudinaryDownloadUrl: 保存名は英数字・-・_ で指定してください（${filename}）`);
  }

  return deliveryUrl(publicId, `f_png,fl_attachment:${filename}`, "cloudinaryDownloadUrl");
}

/** 描画中に使う版。cloudinaryUrlOrNull() と同じ理由で、例外を null に丸めて原因を残す。 */
export function cloudinaryDownloadUrlOrNull(
  publicId: string,
  options: { filename: string },
): string | null {
  try {
    return cloudinaryDownloadUrl(publicId, options);
  } catch (error) {
    console.error("ダウンロード用の URL を組み立てられませんでした", error);
    return null;
  }
}
