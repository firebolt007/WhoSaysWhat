import { expect, test } from "./fixtures";
import { FLAGS_TESTED_IN, transparencyHint } from "../src/avatar-ui/floating-hints";

// Help after 「透明」 fell back (avatar-ui/floating-hints.ts): only where the
// visitor can change something, with their Chrome version when it differs.

test("Chrome on macOS gets the two flags; its own version when it differs", () => {
  const mac = { browser: "chrome", os: "macos" } as const;
  const tested = transparencyHint("NOT_HIDDEN", { ...mac, version: FLAGS_TESTED_IN })!;
  expect(tested).toContain("chrome://flags");
  expect(tested).toContain("Exclude Picture-in-Picture windows from screen capture");
  expect(tested).toContain("Use ScreenCaptureKit picker for stream selection");
  expect(tested).not.toContain("你的是");
  expect(transparencyHint("NOT_HIDDEN", { ...mac, version: 170 })).toContain("你的是 Chrome 170");
  expect(transparencyHint("NOT_HIDDEN", { ...mac, version: undefined })).not.toContain("你的是");
});

test("no hint elsewhere, or for other reasons", () => {
  expect(transparencyHint("NOT_HIDDEN", { browser: "chrome", os: "windows", version: 159 })).toBeUndefined();
  expect(transparencyHint("NOT_HIDDEN", { browser: "edge", os: "macos", version: 159 })).toBeUndefined();
  expect(transparencyHint("DENIED", { browser: "chrome", os: "macos", version: 159 })).toBeUndefined();
});
