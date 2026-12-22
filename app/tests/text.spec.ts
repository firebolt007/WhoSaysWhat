import { expect, test } from "@playwright/test";
import { joinBreaks, LINE_LENGTH, searchable } from "../src/text";

test("caption lines join while they fit; Japanese adds a space only after a sentence end", () => {
  expect(LINE_LENGTH).toBe(24);
  expect(joinBreaks("天然パーマが\nトレードマーク", "ja")).toBe("天然パーマがトレードマーク");
  expect(joinBreaks("あっ 逃げた！\n脇目も振らずに逃げやがった！", "ja")).toBe(
    "あっ 逃げた！ 脇目も振らずに逃げやがった！",
  );
  // Over the limit, the break stays.
  const long = "長い長い長い長い長い長い長い\n長い長い長い長い長い長い";
  expect(joinBreaks(long, "ja")).toBe(long);
  // Furigana does not count toward the length.
  // (6 characters without it, 11 with it.)
  expect(joinBreaks("銀時（ぎんとき）は\nどこだ", "ja", 7)).toBe("銀時（ぎんとき）はどこだ");
  // Three lines: as many neighbours as fit go together.
  expect(joinBreaks("一二三四五\n六七八九十\n一二三四五六七八九十一二三四五", "ja", 12)).toBe(
    "一二三四五六七八九十\n一二三四五六七八九十一二三四五",
  );
});

test("Chinese breaks separate subtitles: joined with a space while they fit", () => {
  expect(joinBreaks("别跑\n给我站住", "zh")).toBe("别跑 给我站住");
  const long = "这是一句很长很长很长很长的翻译\n后面还有一句同样很长很长的翻译";
  expect(joinBreaks(long, "zh")).toBe(long);
  expect(joinBreaks("", "zh")).toBe("");
});

test("search ignores breaks", () => {
  expect(searchable("天然パーマが\nトレードマーク")).toBe("天然パーマがトレードマーク");
});
