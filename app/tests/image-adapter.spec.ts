import { Container } from "pixi.js";
import { expect, test } from "./fixtures";
import type { AvatarInstance } from "untitled-pixi-live2d-engine/avatar";
import type { ModelPackage } from "../src/avatar/types";
import { FACE_NAMES, isPoseable, type FaceName, type Pose } from "../src/avatar/pose";
import { hasStateLayers, imageAdapter, withStates } from "../src/image/adapter";
import { SymbolView } from "../src/image/symbols";
import { STATES, statesIn } from "../src/image/states";

// The site's image format (image/adapter.ts): an image's expressions are its
// owner's states, played by the engine as a base motion plus an effect.

const image = (characterId?: string): ModelPackage => ({
  kind: "image",
  entry: "a.png",
  files: [],
  emotions: [],
  warnings: [],
  ...(characterId && { characterId }),
});

/** An engine image that records what it is asked to do. */
function engineImage() {
  const calls: unknown[][] = [];
  const avatar: AvatarInstance = {
    view: new Container() as AvatarInstance["view"],
    width: 300,
    height: 600,
    presentation: "portrait",
    supportsMouseTracking: false,
    setMotion: (id) => void calls.push(["motion", id]),
    setEffect: (id, options) => void calls.push(["effect", id, options]),
    setReducedMotion: (value) => void calls.push(["reduced", value]),
    destroy: () => void calls.push(["destroy"]),
  };
  return { avatar, calls };
}

test("an image offers its owner's states as expressions, with icons, and no motions", async () => {
  expect(imageAdapter.format).toBe("image");
  expect(imageAdapter.extensions).toContain(".png");
  const takasugi = await imageAdapter.choices(image("gintama:takasugi"));
  expect(takasugi.motions).toEqual([]);
  expect(takasugi.expressions).toEqual(
    statesIn("takasugi").map(([id, state]) => ({ id, label: state.label, emoji: state.icon })),
  );
  const someone = await imageAdapter.choices(image("ch_6f1e2a"));
  expect(someone.expressions.map((option) => option.id)).toEqual(
    statesIn("usercustomed").map(([id]) => id),
  );
  // A package nobody wrote an owner into gets usercustomed too.
  expect((await imageAdapter.choices(image())).expressions).toEqual(someone.expressions);
});

test("an expression plays its state as a base motion and an effect; 默认 restores the picture", () => {
  const { avatar, calls } = engineImage();
  const shown = withStates(avatar, "takasugi");
  expect(shown.setMotion).toBeUndefined();
  expect(shown).toMatchObject({
    width: 300,
    height: 600,
    presentation: "portrait",
    supportsMouseTracking: false,
  });
  const heart = { heart: { x: 0.5, y: 0.55 } };
  shown.setExpression!("happy");
  shown.setExpression!("touched");
  shown.setExpression!(null);
  expect(calls).toEqual([
    ["motion", "breath"],
    ["effect", "ripple", heart],
    ["motion", "breath"],
    ["effect", "heartRipple", heart],
    ["motion", null],
    ["effect", null, heart],
  ]);
});

test("a state the set lacks is refused before anything plays", () => {
  const { avatar, calls } = engineImage();
  const shown = withStates(avatar, "takasugi");
  expect(() => shown.setExpression!("afraid")).toThrow("Unknown image expression");
  expect(() => shown.setExpression!("toString")).toThrow("Unknown image expression");
  expect(calls).toEqual([]);
  withStates(avatar, "usercustomed").setExpression!("afraid");
  expect(calls).toEqual([
    ["motion", "breath"],
    ["effect", "melt", undefined],
  ]);
});

/** A pose with only what a picture reads: its face. */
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

test("a picture shows every face word: its state's movement, asked again only when the face changes", () => {
  const { avatar, calls } = engineImage();
  const shown = withStates(avatar, "takasugi");
  expect(isPoseable(shown)).toBe(true);
  expect([...shown.faces].sort()).toEqual([...FACE_NAMES].sort());
  expect(shown.poses).toEqual(["stand", "walk"]);
  const heart = { heart: { x: 0.5, y: 0.55 } };
  shown.setPose(posed("surprised"));
  shown.setPose(posed("surprised"));
  shown.setPose(posed("happy"));
  shown.setPose(posed("neutral"));
  expect(calls).toEqual([
    ["motion", "elastic"],
    ["effect", null, heart],
    // 高杉's own 开心.
    ["motion", "breath"],
    ["effect", "ripple", heart],
    ["motion", null],
    ["effect", null, heart],
  ]);
});

test("the pose's face wins over an expression; with no face the expression shows", () => {
  const { avatar, calls } = engineImage();
  const shown = withStates(avatar, "katsura");
  shown.setPose(posed("sleepy"));
  calls.length = 0;
  // A click while asleep: the sleepy face still shows.
  shown.setExpression!("angry");
  expect(calls).toEqual([]);
  // A passing expression (no face in the pose): it shows, then 默认.
  shown.setPose(posed());
  shown.setExpression!(null);
  expect(calls).toEqual([
    ["motion", STATES.angry.motion],
    ["effect", null, undefined],
    ["motion", null],
    ["effect", null, undefined],
  ]);
});

test("an expression's symbol sits inside the picture and the stage is told its background; a face's are not", () => {
  const { avatar } = engineImage();
  const shown = withStates(avatar, "katsura");
  expect(hasStateLayers(shown)).toBe(true);
  const symbolIn = () => avatar.view.children.find((child) => child instanceof SymbolView) as SymbolView | undefined;
  shown.setExpression!("angry");
  expect(shown.background).toBe("heat");
  expect(symbolIn()?.shown).toBe("vein");
  // Beside the head (a guess: the upper right of the picture).
  expect(symbolIn()?.position).toMatchObject({ x: 300 * 0.78, y: 600 * 0.16 });
  // The backstage's face wins: its symbol and background are the scene's.
  shown.setPose(posed("angry"));
  expect(shown.background).toBeUndefined();
  expect(symbolIn()?.shown).toBeNull();
  shown.setPose(posed());
  shown.setExpression!(null);
  expect(shown.background).toBeUndefined();
  expect(symbolIn()?.shown).toBeNull();
});

test("reduced motion and destroying pass through to the engine's image", () => {
  const { avatar, calls } = engineImage();
  const shown = withStates(avatar, "katsura");
  shown.setReducedMotion!(true);
  shown.destroy();
  expect(calls).toEqual([["reduced", true], ["destroy"]]);
});
