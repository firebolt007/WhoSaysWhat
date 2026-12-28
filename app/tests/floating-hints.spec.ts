import { expect, test } from "./fixtures";
import { transparencyHint } from "../src/avatar-ui/floating-hints";

// Help after 「透明」 fell back (avatar-ui/floating-hints.ts): the flags to
// change in Chrome and Edge, on any OS, with the version when it is known.

test("Chrome gets both flags and its version", () => {
  for (const os of ["macos", "windows"] as const) {
    const hint = transparencyHint("NOT_HIDDEN", { browser: "chrome", os, version: 159 })!;
    expect(hint).toContain("你的版本是159：");
    expect(hint).toContain("chrome://flags");
    expect(hint).toContain("Exclude Picture-in-Picture windows from screen capture");
    expect(hint).toContain("Use ScreenCaptureKit picker for stream selection");
    expect(hint).toContain("完全退出 chrome 再打开。");
  }
});

test("Edge gets only the capture flag", () => {
  const hint = transparencyHint("NOT_HIDDEN", { browser: "edge", os: "windows", version: 140 })!;
  expect(hint).toContain("你的版本是140：");
  expect(hint).toContain("edge://flags");
  expect(hint).toContain("Exclude Picture-in-Picture windows from screen capture");
  expect(hint).not.toContain("ScreenCaptureKit");
});

test("an unknown version is left out", () => {
  const hint = transparencyHint("NOT_HIDDEN", { browser: "chrome", os: "macos", version: undefined })!;
  expect(hint).not.toContain("版本");
  expect(hint).not.toContain("undefined");
  expect(hint.startsWith("在地址栏输入 chrome://flags，")).toBe(true);
});

test("no hint for other browsers or other reasons", () => {
  expect(transparencyHint("NOT_HIDDEN", { browser: "firefox", os: "macos", version: 140 })).toBeUndefined();
  expect(transparencyHint("NOT_HIDDEN", { browser: "safari", os: "macos", version: 18 })).toBeUndefined();
  expect(transparencyHint("DENIED", { browser: "chrome", os: "macos", version: 159 })).toBeUndefined();
});
