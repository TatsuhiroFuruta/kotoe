/**
 * 描写文の行数（改行の数 + 1）。backend の Attempt#description_within_max_lines と数え方を揃える。
 * ずれると、カウンターが出ていないのに 422 too_many_lines になり、直し方が分からなくなる。
 *
 * - 末尾の改行を 1 つだけ除く（Ruby の chomp と同じ。表示の高さが増えないため）
 * - \r\n は 1 つと数え、改行とみなす文字は Ruby の \R に合わせる
 */
export function countDescriptionLines(text: string): number {
  return text.replace(/(?:\r\n|\n|\r)$/, "").split(/\r\n|[\n\v\f\r\u0085\u2028\u2029]/).length;
}
