import { expect, test, type Page } from "./fixtures";
import type { Pomodoro as Timer, PomodoroState } from "../src/home/pomodoro";
import type { CharacterId } from "../src/types";

const start = Date.parse("2026-12-31T23:59:55Z");

async function setup(page: Page) {
  await page.clock.install({ time: new Date(start - 60_000) });
  await page.goto("/data/manifest.json");
  await page.clock.pauseAt(new Date(start));
  return page.evaluateHandle(async () => {
    const path = "/src/home/pomodoro.ts";
    const { Pomodoro } = await import(path);
    const events: string[] = [];
    const states: PomodoroState[] = [];
    const timer: Timer = new Pomodoro({
      startFocus(id: string) { events.push("start"); return id === "ch_me"; },
      interruptFocus(id: string) { events.push("interrupt " + id); },
      endFocus(id: string) { events.push("end " + id); },
    });
    const unsubscribe = timer.subscribe(state => states.push(state));
    const begin = (duration: number, id = "ch_me") => timer.start(id as CharacterId, "bookreading", duration);
    const show = () => document.dispatchEvent(new Event("visibilitychange"));
    const sessionId = () => {
      if (timer.state.status === "idle") throw new Error("Missing session");
      return timer.state.sessionId;
    };
    return { timer, events, states, unsubscribe, begin, show, sessionId };
  });
}

test("only an accepted reservation starts a session and a delayed tick finishes it once", async ({ page }) => {
  const run = await setup(page);
  const started = await run.evaluate(({ begin, events, timer, sessionId }) => {
    const invalid = [0, -1, 0.1, NaN, Infinity].some(n => begin(n));
    const refused = begin(10, "missing");
    const ok = begin(10);
    const duplicate = begin(10);
    return { invalid, refused, ok, duplicate, events, state: timer.state, id: sessionId() };
  });
  expect(started).toMatchObject({
    invalid: false, refused: false, ok: true, duplicate: false, events: ["start", "start"],
    state: {
      status: "running", characterId: "ch_me", activity: "bookreading",
      durationSeconds: 10, remainingSeconds: 10, deadlineSeconds: start / 1000 + 10,
    },
  });
  const id = started.id;
  await page.clock.runFor(1000);
  await page.clock.fastForward(6500);
  await page.clock.runFor(500);
  await page.clock.fastForward(12_000);
  const result = await run.evaluate(({ timer, events, states, show, begin, sessionId }) => {
    show();
    show();
    const id = sessionId();
    timer.interrupt(id);
    timer.dismiss("old");
    const blocked = !begin(3);
    const completed = timer.state;
    timer.dismiss(id);
    return { events, states: states.map(s => s.status === "running" ? s.remainingSeconds : s.status),
      completed, blocked, after: timer.state };
  });
  expect(result).toMatchObject({
    events: ["start", "start", "end " + id],
    states: ["idle", 10, 9, 3, 2, "completed", "idle"],
    completed: { status: "completed", sessionId: id, remainingSeconds: 0, durationSeconds: 10 },
    blocked: true, after: { status: "idle" },
  });
});

test("a delayed visible tick catches up, and an overdue stop counts as completion", async ({ page }) => {
  const run = await setup(page);
  await run.evaluate(({ begin }) => begin(1500));
  await page.clock.setSystemTime(new Date(start + 1_497_000));
  const remaining = await run.evaluate(({ timer, show }) => {
    show();
    show();
    return timer.state;
  });
  expect(remaining).toMatchObject({ remainingSeconds: 3 });
  await page.clock.setSystemTime(new Date(start + 1_500_000));
  const result = await run.evaluate(({ timer, show, events, states, sessionId }) => {
    const id = sessionId();
    timer.interrupt(id);
    show();
    return { events, id, updates: states.length, status: timer.state.status };
  });
  expect(result).toMatchObject({ events: ["start", "end " + result.id], updates: 4, status: "completed" });
});

test("early stop, lost companion and leaving clean up without notes or stale events", async ({ page }) => {
  const run = await setup(page);
  const ids = await run.evaluate(({ begin, timer, unsubscribe, sessionId }) => {
    begin(5);
    const one = sessionId();
    timer.interrupt(one);
    timer.interrupt(one);
    begin(5);
    timer.interrupt(one);
    const two = sessionId();
    timer.companionLost();
    unsubscribe();
    begin(5);
    const three = sessionId();
    timer.leave();
    return [one, two, three];
  });
  expect(new Set(ids).size).toBe(3);
  await page.clock.fastForward(60_000);
  const result = await run.evaluate(({ timer, events, states, show }) => {
    show();
    return { events, states: states.map(s => s.status), after: timer.state };
  });
  expect(result).toEqual({
    events: ["start", "interrupt " + ids[0], "start", "start", "interrupt " + ids[2]],
    states: ["idle", "running", "idle", "running", "idle"], after: { status: "idle" },
  });
});

test("the scene keeps a session across redraws and completes while its ticker is paused", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(start));
  await page.goto("/data/manifest.json");
  const visit = await page.evaluateHandle(async () => {
    const css = "/src/style.css";
    const lib = "/src/avatar/library.ts";
    const scenePath = "/src/home/scene.ts";
    await import(css);
    const { AvatarLibrary } = await import(lib);
    const { BackstageScene } = await import(scenePath);
    const library = await AvatarLibrary.open(new URL("/avatars/", location.href));
    const owner = { id: "ch_me", name: "青川", color: "#2f8f83" };
    library.useCharacters(() => owner);
    const scene = new BackstageScene(library, { canFloat: () => false });
    document.body.replaceChildren();
    scene.mount(document.body);
    const figure = { ...owner, model: library.get("chibi", owner.id), models: ["chibi"] };
    scene.update([figure]);
    await scene.queue;
    scene.scene.pause();
    const timer = scene.pomodoro;
    const begin = () => timer.start(owner.id, "bookreading", 60);
    const tick = (dt: number) => scene.dispatch(owner.id, { type: "tick", dt });
    const companion = () => scene.placed.get(owner.id).state.focus?.sessionId;
    if (!begin()) throw new Error("No reading place");
    scene.update([figure]);
    tick(60_000);
    tick(500);
    return { scene, library, timer, begin, tick, companion };
  });
  const running = await visit.evaluate(({ timer, companion }) => ({
    state: timer.state, companion: companion(),
  }));
  expect(running.state).toMatchObject({ status: "running", remainingSeconds: 60, sessionId: running.companion });
  await page.clock.setFixedTime(new Date(start + 65_000));
  const result = await visit.evaluate(({ scene, library, timer, begin, tick, companion }) => {
    document.dispatchEvent(new Event("visibilitychange"));
    tick(500);
    const completed = timer.state;
    const released = !companion() && !scene.actorsLayer.inert;
    timer.dismiss(completed.sessionId);
    const again = begin();
    scene.interruptFocus(companion());
    const lost = timer.state;
    const last = begin();
    scene.leave();
    const left = timer.state;
    scene.dispose();
    library.dispose();
    return { completed, released, again, lost, last, left };
  });
  expect(result).toMatchObject({
    completed: { status: "completed", sessionId: running.companion, remainingSeconds: 0 },
    released: true, again: true, lost: { status: "idle" }, last: true, left: { status: "idle" },
  });
});

test("hiding interrupts once before the deadline and preserves a finished note", async ({ page }) => {
  const run = await setup(page);
  await run.evaluate(({ begin, show }) => {
    begin(25);
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    show();
    show();
  });
  const result = await run.evaluate(({ timer, events, begin, show }) => {
    const first = timer.state.status;
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    show();
    begin(25);
    return { first, events };
  });
  expect(result.first).toBe("idle");
  expect(result.events).toEqual(["start", expect.stringMatching(/^interrupt /), "start"]);
  await page.clock.setFixedTime(new Date(start + 25_000));
  const finished = await run.evaluate(({ timer, show }) => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    show();
    show();
    return timer.state.status;
  });
  expect(finished).toBe("completed");
});
