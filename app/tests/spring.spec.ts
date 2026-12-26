import { expect, test } from "./fixtures";
import { SPRING_REST, updateSpring, type SpringState } from "../src/figures";

const pull = (dx: number, dy: number, height = 100) =>
  updateSpring(SPRING_REST, { type: "pull", dx, dy, height });
const advance = (state: SpringState, dt: number) =>
  updateSpring(state, { type: "tick", dt });

test("a pull follows the pointer, in proportion to the picture's height", () => {
  const held = pull(20, -10);
  expect(held).toEqual({ lean: { value: 0.2, velocity: 0 }, stretch: { value: 0.1, velocity: 0 } });
  expect(pull(40, -20, 200)).toEqual(held);
  expect(pull(-20, 10).lean.value).toBe(-held.lean.value);
  expect(pull(-20, 10).stretch.value).toBe(-held.stretch.value);
  expect(pull(10, 10, 0)).toBe(SPRING_REST);
});

test("release crosses centre, rebounds less each time and eventually stops exactly", () => {
  const held = pull(30, -12);
  const rebound = advance(held, 260);
  expect(rebound.lean.value).toBeLessThan(0);
  expect(Math.abs(rebound.lean.value)).toBeLessThan(held.lean.value);
  const back = advance(rebound, 260);
  expect(back.lean.value).toBeGreaterThan(0);
  expect(back.lean.value).toBeLessThan(Math.abs(rebound.lean.value));
  const fading = advance(held, 1400);
  expect(fading.stretch).toEqual(SPRING_REST.stretch);
  expect(fading.lean).not.toEqual(SPRING_REST.lean);
  expect(advance(held, 2500)).toBe(SPRING_REST);
  expect(advance(SPRING_REST, 16)).toBe(SPRING_REST);
});

test("a second grab holds the current pose and cancels the previous velocity", () => {
  const moving = advance(pull(20, 0), 90);
  expect(moving.lean.velocity).toBeLessThan(0);
  const grab = { type: "pull", dx: 0, dy: 0, height: 100 } as const;
  const held = updateSpring(moving, grab);
  expect(held.lean).toEqual({ value: moving.lean.value, velocity: 0 });
  expect(updateSpring(moving, { ...grab, dx: -10 }).lean.value).toBeCloseTo(moving.lean.value - 0.1);
  expect(moving.lean.velocity).toBeLessThan(0);
});

test("an impulse changes speed, not position, and survives a zero crossing", () => {
  const pushed = updateSpring(SPRING_REST, { type: "impulse", lean: 2, stretch: 0 });
  expect(pushed.lean).toEqual({ value: 0, velocity: 2 });
  const crossing = advance(pushed, 260);
  expect(crossing.lean.value).toBeCloseTo(0, 10);
  expect(crossing.lean.velocity).toBeLessThan(0);
  expect(advance(crossing, 50).lean.value).toBeLessThan(0);
  expect(crossing.stretch).toEqual(SPRING_REST.stretch);
});

test("huge pulls and repeated pushes stay within the tilt and stretch limits", () => {
  const max = pull(1e6, -1e6);
  expect(max.lean.value).toBeCloseTo(22 * Math.PI / 180);
  expect(max.stretch.value).toBeCloseTo(0.14);
  let state = max;
  for (let i = 0; i < 100; i++) {
    const speed = i % 2 ? 1e6 : -1e6;
    state = advance(updateSpring(state, { type: "impulse", lean: speed, stretch: -speed }), 17);
    expect(Math.abs(state.lean.value)).toBeLessThanOrEqual(max.lean.value);
    expect(Math.abs(state.stretch.value)).toBeLessThanOrEqual(max.stretch.value);
  }
});

test("30, 60 and 120 Hz match a single step, including nonzero release velocity", () => {
  const start = updateSpring(pull(15, 6), { type: "impulse", lean: -1, stretch: 0.7 });
  const expected = advance(start, 700);
  for (const hz of [30, 60, 120]) {
    let state = start;
    for (let i = 0; i < (hz * 7) / 10; i++) state = advance(state, 1000 / hz);
    for (const axis of ["lean", "stretch"] as const) {
      expect(state[axis].value).toBeCloseTo(expected[axis].value, 10);
      expect(state[axis].velocity).toBeCloseTo(expected[axis].velocity, 10);
    }
  }
  expect(advance(start, 0)).toBe(start);
  expect(advance(start, -10)).toBe(start);
  expect(advance(start, 60_000)).toBe(SPRING_REST);
});

test("reduced motion clears both axes immediately and ignores further input", () => {
  const moving = advance(pull(35, -10), 50);
  expect(updateSpring(moving, { type: "tick", dt: 1 }, true)).toBe(SPRING_REST);
  expect(updateSpring(moving, { type: "pull", dx: 30, dy: 40, height: 100 }, true)).toBe(SPRING_REST);
  expect(updateSpring(moving, { type: "impulse", lean: 3, stretch: 1 }, true)).toBe(SPRING_REST);
});
