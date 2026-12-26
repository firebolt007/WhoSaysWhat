import { expect, test } from "./fixtures";
import { FACE_FALLBACK, POSE_FALLBACK, type PoseName } from "../src/avatar/pose";

test("the new expressions have a neutral fallback", () => {
  expect(FACE_FALLBACK).toMatchObject({ serious: "neutral", touched: "neutral", smug: "neutral" });
});

test("every pose falls back to stand: lie → sit → stand, walk → stand", () => {
  const chain = (pose: PoseName): PoseName[] => {
    const next = POSE_FALLBACK[pose];
    return next ? [pose, ...chain(next)] : [pose];
  };
  expect(chain("lie")).toEqual(["lie", "sit", "stand"]);
  expect(chain("walk")).toEqual(["walk", "stand"]);
  for (const pose of Object.keys(POSE_FALLBACK) as PoseName[])
    expect(chain(pose).at(-1)).toBe("stand");
});
