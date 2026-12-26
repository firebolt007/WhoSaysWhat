import { expect, test } from "./fixtures";
import { FACES, faceLook } from "../src/avatar/faces";
import { FACE_FALLBACK, FACE_NAMES, type FaceName } from "../src/avatar/pose";
import { STATES, SETS } from "../src/image/states";
import {
  CHARACTER_STYLES,
  areas,
  pickFace,
  poseOf,
  silent,
  styleOf,
  update,
  type FigureState,
} from "../src/figures";

// Face words (avatar/pose.ts) and the face map (avatar/faces.ts;
// BACKSTAGE_BEHAVIOUR.md §2.8 "Faces"), and faces given by weight
// (figures/motion.ts `pickFace`, figures/styles.ts).

test("nine face words; each falls back to neutral", () => {
  expect([...FACE_NAMES].sort()).toEqual([
    "angry",
    "happy",
    "neutral",
    "serious",
    "sleepy",
    "smug",
    "speechless",
    "surprised",
    "touched",
  ]);
  const chain = (face: FaceName): FaceName[] => {
    const next = FACE_FALLBACK[face];
    return next ? [face, ...chain(next)] : [face];
  };
  expect(chain("smug")).toEqual(["smug", "neutral"]);
  expect(chain("serious")).toEqual(["serious", "neutral"]);
  expect(chain("touched")).toEqual(["touched", "neutral"]);
  for (const face of FACE_NAMES) expect(chain(face).at(-1)).toBe("neutral");
});

test("a face borrows a designed state, the owner's version first", () => {
  // 高杉's own 开心 and 感动.
  expect(faceLook("happy", "takasugi")).toEqual(pickLayers(SETS.takasugi.happy!));
  expect(faceLook("happy", "takasugi")?.effect).toBe("ripple");
  expect(faceLook("touched", "takasugi")).toMatchObject({ motion: "breath", effect: "heartRipple" });
  // A state his set lacks: the designed one.
  expect(SETS.takasugi.smug).toBeUndefined();
  expect(faceLook("smug", "takasugi")).toEqual(pickLayers(STATES.smug));
  // Everyone else: the designed states.
  expect(faceLook("surprised", "usercustomed")).toEqual(pickLayers(STATES.surprised));
  expect(faceLook("touched", "katsura")).toEqual(pickLayers(STATES.touched));
});

test("sleepy has its own entry with no background; neutral shows nothing", () => {
  expect(faceLook("sleepy", "takasugi")).toEqual({ motion: "none", effect: "droop", symbol: "zzz" });
  expect(faceLook("sleepy", "katsura")?.background).toBeUndefined();
  expect(faceLook("neutral", "katsura")).toBeUndefined();
  for (const face of FACE_NAMES)
    if (face !== "neutral") expect(faceLook(face, "usercustomed"), face).toBeDefined();
  // Every borrowed state exists.
  for (const entry of Object.values(FACES))
    if (typeof entry === "string") expect(Object.keys(STATES)).toContain(entry);
});

test("a face given by weight: picked by the activity's roll", () => {
  const weights = { speechless: 4, angry: 1 } as const;
  expect(pickFace("happy", 0.9)).toBe("happy");
  expect(pickFace(undefined, 0.5)).toBeUndefined();
  expect(pickFace(weights, 0)).toBe("speechless");
  expect(pickFace(weights, 0.79)).toBe("speechless");
  expect(pickFace(weights, 0.81)).toBe("angry");
  expect(pickFace(weights, 1)).toBe("angry");
});

const { floor } = areas({ width: 1000, height: 600 });
const figure = { stride: 40, height: 100 };
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const idle = (): FigureState => ({
  x: 300,
  y: floor.bottom,
  facing: 1,
  activity: "idle",
  elapsed: 0,
  length: 5000,
});

test("高杉 on a spring: speechless or surprised, about 9 to 1, the same face all through one spring", () => {
  const random = seeded(11);
  const takasugi = { ...figure, styles: styleOf({ characterId: "gintama:takasugi" }) };
  const counts = { speechless: 0, surprised: 0 } as Record<string, number>;
  for (let i = 0; i < 4000; i++) {
    let body = update({ body: idle(), voice: silent() }, { type: "meet", activity: "spring" }, { area: floor, random, still: false }).body;
    expect(body.activity).toBe("spring");
    const face = poseOf(body, silent(), takasugi, false).face!;
    counts[face] = (counts[face] ?? 0) + 1;
    // On through the spring: the face does not change.
    for (let t = 0; t < 5; t++) {
      body = update({ body, voice: silent() }, { type: "tick", dt: 100 }, { area: floor, random, still: false }).body;
      expect(poseOf(body, silent(), takasugi, false).face).toBe(face);
    }
  }
  expect(Object.keys(counts).sort()).toEqual(["speechless", "surprised"]);
  expect(counts.speechless! / counts.surprised!).toBeGreaterThan(7.5);
  expect(counts.speechless! / counts.surprised!).toBeLessThan(10.8);
});
test("character styles: 高杉 and 桂 on a spring, everyone else as the table; carried shows no face of its own", () => {
  expect(CHARACTER_STYLES["gintama:takasugi"]?.spring?.face).toEqual({ speechless: 9, surprised: 1 });
  expect(CHARACTER_STYLES["gintama:katsura"]?.spring?.face).toEqual({ surprised: 1, smug: 1 });
  const katsura = { ...figure, styles: styleOf({ characterId: "gintama:katsura" }) };
  const someone = { ...figure, styles: styleOf({ characterId: "ch_6f1e2a" }) };
  const spring = { ...idle(), activity: "spring" as const };
  expect(poseOf({ ...spring, roll: 0.25 }, silent(), katsura, false).face).toBe("surprised");
  expect(poseOf({ ...spring, roll: 0.75 }, silent(), katsura, false).face).toBe("smug");
  expect(poseOf({ ...spring, roll: 0.75 }, silent(), someone, false).face).toBe("surprised");
  // Carried: neutral for everyone (2026-12-26), so a grab row's face can show.
  const carried = { ...idle(), activity: "carried" as const };
  for (const who of [katsura, someone, { ...figure, styles: styleOf({ characterId: "gintama:takasugi" }) }])
    expect(poseOf({ ...carried, roll: 0.75 }, silent(), who, false).face).toBe("neutral");
});

test("a passing face with a name: shown while it lasts, the activity's own face still wins", () => {
  const random = seeded(3);
  const context = { area: floor, random, still: false };
  let figure = update({ body: idle(), voice: silent() }, { type: "express", face: "surprised" }, context);
  expect(figure.voice).toMatchObject({ face: 3000, faceName: "surprised" });
  expect(poseOf(figure.body, figure.voice, { ...figure, ...{ stride: 40, height: 100 } }, false).face).toBe("surprised");
  // A click's expression has no name: the model's own expression shows.
  const click = update({ body: idle(), voice: silent() }, { type: "express" }, context);
  expect(poseOf(click.body, click.voice, { stride: 40, height: 100 }, false).face).toBeUndefined();
  // Asleep: the sleepy face wins over a passing one.
  const asleep = { ...idle(), activity: "sleep" as const, length: 30000, elapsed: 5000 };
  expect(poseOf(asleep, figure.voice, { stride: 40, height: 100 }, false).face).toBe("sleepy");
  // It passes: the word goes with it, and the row's face is back.
  for (let t = 0; t < 3100; t += 100)
    figure = update(figure, { type: "tick", dt: 100 }, context);
  expect(figure.voice.faceName).toBeUndefined();
  expect(poseOf(figure.body, figure.voice, { stride: 40, height: 100 }, false).face).not.toBe("surprised");
});

/** A state's layers, as a face's look gives them. */
function pickLayers(state: { motion: unknown; effect?: unknown; symbol?: unknown; background?: unknown }) {
  const { motion, effect, symbol, background } = state;
  return { motion, effect, symbol, background };
}
