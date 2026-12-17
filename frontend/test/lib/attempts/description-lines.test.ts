import { describe, expect, it } from "vitest";

import { countDescriptionLines } from "@/lib/attempts/description-lines";

const lines = (count: number, newline = "\n") => Array(count).fill("あ").join(newline);

// 境界は backend/spec/models/attempt_spec.rb の「描写文の行数」と揃える。
describe("countDescriptionLines", () => {
  it.each([
    ["空", "", 1],
    ["50 行", lines(50), 50],
    ["51 行", lines(51), 51],
    ["\\r\\n 区切りの 51 行", lines(51, "\r\n"), 51],
    ["末尾の改行 1 つ", `${lines(50)}\n`, 50],
    ["末尾の \\r\\n 1 つ", `${lines(50)}\r\n`, 50],
    ["末尾の改行 2 つ", `${lines(50)}\n\n`, 51],
  ])("%s", (_label, text, expected) => {
    expect(countDescriptionLines(text)).toBe(expected);
  });

  it.each(["\r", "\v", "\f", "\u0085", "\u2028", "\u2029"])("%j も改行と数える", (newline) => {
    expect(countDescriptionLines(lines(51, newline))).toBe(51);
  });
});
