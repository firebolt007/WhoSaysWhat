import type { Container, Ticker } from "pixi.js";
import { expect, test } from "./fixtures";
import { FACE_NAMES, isPoseable, type FaceName, type Pose } from "../src/avatar/pose";
import { animate } from "../src/chibi/adapter";
import { drawChibi } from "../src/chibi/draw";

// The chibi's faces (chibi/faces.ts, chibi/adapter.ts; guide step 6a):
// simple emoticon eyes and mouths for every face word on the user-made
// chibi; sleepy also pauses blinking and slows the breathing.

/** A chibi with a ticker the test drives by hand. */
function chibi(base: "stick" | "elizabeth" = "stick") {
  const parts = drawChibi({ base, color: "#b55335" });
  let frame: ((ticker: Ticker) => void) | undefined;
  const instance = animate(parts, { add: (fn) => void (frame = fn as never), remove: () => {} } as never, base);
  const run = (ms: number, step = 16) => {
    const seen: { time: number; eyes: number; body: number }[] = [];
    for (let time = 0; time < ms; time += step) {
      frame!({ deltaMS: step } as Ticker);
      seen.push({ time, eyes: parts.eyes.scale.y, body: parts.body.scale.y });
    }
    return seen;
  };
  return { parts, instance, run };
}
const posed = (face?: FaceName): Pose => ({
  lift: 0,
  lean: 0,
  squash: 1,
  flip: 1,
  fade: 1,
  view: "front",
  pose: "stand",
  phase: "loop",
  progress: 0,
  ...(face && { face }),
});
/** The face graphics showing, by their labels; "designed" for the designed eyes. */
const showing = (container: Container) =>
  container.children
    .filter((child) => child.visible)
    .map((child) => (child.label.startsWith("face:") ? child.label : "designed"));

test("the user-made chibi shows every face word; neutral is its designed face", () => {
  const { parts, instance } = chibi();
  expect(isPoseable(instance)).toBe(true);
  expect([...instance.faces].sort()).toEqual([...FACE_NAMES].sort());
  expect(showing(parts.eyes)).toEqual(["designed", "designed"]);
  for (const face of FACE_NAMES) {
    instance.setPose(posed(face));
    const expected = face === "neutral" ? ["designed", "designed"] : [`face:${face}`];
    expect(showing(parts.eyes), face).toEqual(expected);
    expect(showing(parts.mouth!), face).toEqual(face === "neutral" ? ["designed"] : [`face:${face}`]);
    // Every face draws something.
    for (const child of [...parts.eyes.children, ...parts.mouth!.children].filter((c) => c.visible))
      expect(child.getLocalBounds().width, face).toBeGreaterThan(0);
  }
  // No face in the pose: the face it shows stays.
  instance.setPose(posed("angry"));
  instance.setPose(posed());
  expect(showing(parts.eyes)).toEqual(["face:angry"]);
});

test("sleepy: no blinking, slower and deeper breathing, back to normal when awake", () => {
  const { instance, run } = chibi();
  // Awake: the first blink comes after 2.6 s.
  expect(run(3000).some((frame) => frame.eyes < 1)).toBe(true);
  instance.setPose(posed("sleepy"));
  run(2000); // eased in
  const asleep = run(16000);
  expect(asleep.every((frame) => frame.eyes === 1)).toBe(true);
  const period = (frames: typeof asleep) => {
    const peaks = frames.filter(
      (frame, i) => i > 0 && i < frames.length - 1 && frame.body > frames[i - 1]!.body && frame.body >= frames[i + 1]!.body,
    );
    return (peaks.at(-1)!.time - peaks[0]!.time) / (peaks.length - 1);
  };
  const depth = (frames: typeof asleep) => Math.max(...frames.map((frame) => frame.body)) - 1;
  expect(period(asleep)).toBeGreaterThan(5000);
  expect(period(asleep)).toBeLessThan(5400);
  instance.setPose(posed("neutral"));
  run(2000);
  const awake = run(13000);
  expect(period(awake)).toBeGreaterThan(3100);
  expect(period(awake)).toBeLessThan(3300);
  expect(depth(asleep)).toBeGreaterThan(depth(awake));
});

test("Elizabeth closes her eyes when sleepy and shows no other face", () => {
  const { parts, instance, run } = chibi("elizabeth");
  expect([...instance.faces]).toEqual(["neutral", "sleepy"]);
  const before = parts.eyes.children.length;
  instance.setPose(posed("sleepy"));
  expect(run(500).every((frame) => frame.eyes < 1)).toBe(true);
  instance.setPose(posed("neutral"));
  expect(run(500).every((frame) => frame.eyes === 1)).toBe(true);
  expect(parts.eyes.children.length).toBe(before);
});

test("with reduced motion faces still change; nothing breathes", () => {
  const { parts, instance, run } = chibi();
  instance.setReducedMotion!(true);
  instance.setPose(posed("happy"));
  expect(run(200).every((frame) => frame.body === 1)).toBe(true);
  expect(showing(parts.eyes)).toEqual(["face:happy"]);
});
