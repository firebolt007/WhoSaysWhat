import { expect, test } from "@playwright/test";
import { classifyFraming } from "../src/avatar/framing";

// A 20 × 20 frame; `paint(x0, y0, x1, y1)` fills a block, both ends included.
function frame(...blocks: [number, number, number, number][]) {
  const width = 20,
    height = 20;
  const data = new Uint8ClampedArray(width * height * 4);
  for (const [x0, y0, x1, y1] of blocks)
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) data[(y * width + x) * 4 + 3] = 255;
  return { data, width, height };
}

test("a whole body: a margin under the feet, or feet touching the edge", () => {
  // Head and body, then two feet, with empty rows below.
  expect(classifyFraming(frame([6, 1, 13, 14], [6, 15, 8, 16], [11, 15, 13, 16]))).toBe("full");
  // The same figure standing on the frame's bottom edge: two narrow feet.
  expect(classifyFraming(frame([6, 3, 13, 16], [6, 17, 7, 19], [12, 17, 13, 19]))).toBe("full");
});

test("half body: the drawing is cut straight across the bottom edge", () => {
  // A head on shoulders that run off the bottom of the frame.
  expect(classifyFraming(frame([7, 2, 12, 9], [3, 10, 16, 19]))).toBe("half");
  // A picture with its own background is cut the same way.
  expect(classifyFraming(frame([0, 0, 19, 19]))).toBe("half");
});

test("nothing drawn counts as a whole body", () => {
  expect(classifyFraming(frame())).toBe("full");
});
