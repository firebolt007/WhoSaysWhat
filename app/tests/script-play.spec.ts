import { expect, test, type Locator, type Page } from "./fixtures";
import { addPair, feetOf, meetByHand } from "./backstage-figures";
import { castKatsuraTakasugi } from "./cast";
import { asChibi, scriptLines, sideBySide } from "../src/home/script-play";
import { selectLineModel, selectLineState } from "../src/avatar/appearance";
import type { AvatarLibrary, AvatarModel } from "../src/avatar/library";
import { MEETING, furniture, poseOf, silent, update } from "../src/figures";
import { createGroup, createScript, playableScripts } from "../src/groups";
import { insertCustom, setField } from "../src/lines";
import { initialData } from "../src/store";
import type { Character, CharacterId } from "../src/types";

// Playing a group's script on the veranda (doc/FEAT_SCRIPT.md step 3):
// what the scene is given and where the two stand (home/script-play.ts), an
// expression that is held (figures/machine.ts), then the page itself.

const [A, B] = ["ch_a", "ch_b"] as CharacterId[] as [CharacterId, CharacterId];
const people = [A, B].map((id) => ({ id, name: id, color: "#111111" }) as Character);
function written(texts: string[]) {
  const data = initialData(people);
  const group = createGroup(data, [A, B], [A, B], (id) => id);
  const script = createScript(data, group.id);
  const ids: string[] = [];
  for (const text of texts) {
    const line = insertCustom(data, script, ids.at(-1));
    setField(data, script, line.id, "ja", text);
    ids.push(line.id);
  }
  return { data, group, script, ids };
}
/** A library whose pictures list their expressions only once read. */
function fakeLibrary(half: string[] = [], broken: string[] = []) {
  const read = new Set<string>();
  const states = (...ids: string[]) => ids.map((id) => ({ id, label: id, emoji: id }));
  const chibi = (owner: string) =>
    ({ id: `chibi:${owner}`, characterId: owner, kind: "chibi", states: states("happy"), motions: [] });
  const get = (id: string | undefined | null, owner?: string) => {
    if (!id) return undefined;
    if (id === "chibi") return chibi(owner!);
    if (id.startsWith("chibi:")) return chibi(id.slice(6));
    const kind = id.startsWith("live") ? "live2d" : "image";
    return { id, characterId: A, kind, motions: [], states: read.has(id) ? states("happy", "gloomy") : [] };
  };
  return {
    get: (id: string, owner?: string) => get(id, owner) as unknown as AvatarModel,
    defaultFor: (owner: string) => chibi(owner) as unknown as AvatarModel,
    package: async (id: string) => {
      if (broken.includes(id)) throw new Error("gone");
      read.add(id);
    },
    framingOf: async (id: string) => (half.includes(id) ? "half" : "full"),
  } as unknown as AvatarLibrary;
}

test("a script as played: models are read first, so a picture's expression is known; empty lines are left out", async () => {
  const { data, script, ids } = written(["一", "二", " ", "四", "五"]);
  selectLineModel(script, ids[0]!, A, "photo");
  selectLineState(script, ids[0]!, A, "photo", "gloomy");
  const lines = await scriptLines(data, script, fakeLibrary());
  expect(lines.map((l) => [l.speaker, l.ja, l.model.id, l.stateId])).toEqual([
    [A, "一", "photo", "gloomy"],
    [B, "二", "chibi:ch_b", null],
    [B, "四", "chibi:ch_b", null],
    [A, "五", "photo", "gloomy"],
  ]);
});

test("a half body, or a model that cannot be read, gives way to the chibi, with the expression if it has it", async () => {
  const { data, script, ids } = written(["一", "二", "三"]);
  selectLineModel(script, ids[0]!, A, "live");
  selectLineState(script, ids[0]!, A, "live", "happy");
  selectLineState(script, ids[2]!, A, "live", "gloomy");
  for (const library of [fakeLibrary(["live"]), fakeLibrary([], ["live"])]) {
    const lines = await scriptLines(data, script, library);
    expect(lines.map((l) => l.model.id)).toEqual(["chibi:ch_a", "chibi:ch_b", "chibi:ch_a"]);
    // Read, 消沉 is known but the chibi has none; not read, nothing is known.
    expect(lines[2]!.stateId).toBeNull();
  }
  const [first] = await scriptLines(data, script, fakeLibrary(["live"]));
  expect(first!.stateId).toBe("happy");
  expect(asChibi({ ...first!, stateId: "gloomy" }).stateId).toBeNull();
});

test("the scripts to play: the group's, in order, without those that say nothing", () => {
  const { data, group, script } = written([" "]);
  expect(playableScripts(data, group.id)).toEqual([]);
  const second = createScript(data, group.id);
  const line = insertCustom(data, second);
  setField(data, second, line.id, "zh", "好");
  expect(playableScripts(data, group.id)).toEqual([second]);
  setField(data, script, script.lines![0]!, "ja", "うん");
  expect(playableScripts(data, group.id)).toEqual([script, second]);
});

test("side by side by their widths, inside the scene, and in front of furniture they would be behind", () => {
  const wide = { width: 1440, height: 900 };
  const [one, two] = sideBySide(wide, [], [200, 100], { x: 700, y: 700 });
  expect(two.x - one.x).toBeCloseTo(153);
  expect([one.y, two.y]).toEqual([700, 700]);
  // At the edge both are moved in, keeping their distance.
  const [left, right] = sideBySide(wide, [], [200, 100], { x: 0, y: 700 });
  expect(left.x).toBeCloseTo(100);
  expect(right.x - left.x).toBeCloseTo(153);
  // Behind the table: in front of it. Clear of it: where the group stood.
  const pieces = furniture(wide);
  const table = pieces.find((piece) => piece.kind === "table")!;
  const [near] = sideBySide(wide, pieces, [150, 150], { x: table.left, y: table.top });
  expect(near.y).toBeGreaterThan(table.foot);
  expect(sideBySide(wide, pieces, [150, 150], { x: 720, y: 620 })[0].y).toBe(620);
  // Beside the book leaning on the screen, not under it, on a phone too.
  for (const stage of [wide, { width: 390, height: 780 }]) {
    const room = furniture(stage);
    const book = room.find((piece) => piece.reserve)!.reserve!;
    const [first] = sideBySide(stage, room, [80, 80], { x: 0, y: stage.height * 0.8 });
    expect(first.x - 40).toBeGreaterThanOrEqual(book.right - 0.01);
  }
  // A phone too narrow for both: they overlap a little, on the floor.
  const phone = { width: 390, height: 780 };
  const [a, b] = sideBySide(phone, furniture(phone), [260, 260], { x: 100, y: 560 });
  expect((a.x + b.x) / 2).toBeCloseTo(195);
  expect(b.x - a.x).toBeCloseTo(390 * 0.52);
  expect(a.y).toBeLessThanOrEqual(780 * 0.98);
});

test("an expression held for a script sends no face, however long, until it is let go", () => {
  const area = { left: 0, right: 500, top: 400, bottom: 500 };
  const context = { area, random: () => 0.5, still: false };
  const state = {
    x: 100, y: 450, facing: -1 as const, activity: "together" as const, elapsed: 0, length: 0,
  };
  const figure = { stride: 40, height: 100 };
  const faceOf = (f: { body: typeof state | any; voice: ReturnType<typeof silent> }) =>
    poseOf(f.body, f.voice, figure, false).face;
  let now: { body: any; voice: ReturnType<typeof silent> } = { body: state, voice: silent() };
  expect(faceOf(now)).toBe("neutral");
  now = update(now, { type: "express", lasts: Infinity }, context);
  for (let i = 0; i < 100; i++) {
    const next = update(now, { type: "tick", dt: 100 }, context);
    expect(next.effects).not.toContain("resetFace");
    now = next;
  }
  expect(faceOf(now)).toBeUndefined();
  now = update(now, { type: "express", lasts: 0 }, context);
  expect(faceOf(now)).toBe("neutral");
  // Without a time it passes as before.
  now = update(now, { type: "express" }, context);
  for (let i = 0; i < 31; i++) now = update(now, { type: "tick", dt: 100 }, context);
  expect(faceOf(now)).toBe("neutral");
  // Placed for a script, it faces as drawn.
  expect(update(now, { type: "appear", x: 200, y: 450, facing: 1 }, context).body).toMatchObject({ x: 200, facing: 1 });
});

// ---- On the page -------------------------------------------------------

const KEY = "whosayswhat.reader.v2";
type Line = { ja: string; who: string; model?: string; state?: string };
/** The group of a pair with these scripts, met by hand in group mode. */
async function groupMode(page: Page, pair: [string, string], ...scripts: Line[][]) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/data/manifest.json");
  await page.evaluate(
    async ({ key, pair, scripts }) => {
      const [g, l, a] = ["/src/groups.ts", "/src/lines.ts", "/src/avatar/appearance.ts"];
      const { createGroup, createScript } = await import(g);
      const { insertCustom, setField } = await import(l);
      const { selectLineModel, selectLineState } = await import(a);
      const data = JSON.parse(localStorage.getItem(key)!);
      data.settings.cast = [];
      data.settings.main = null;
      // Nobody else to stand in front of the group.
      if (!pair.some((id) => id.startsWith("gintama:"))) data.settings.showGintama = false;
      const group = createGroup(data, pair, pair, (id: string) => id);
      for (const lines of scripts) {
        const script = createScript(data, group.id);
        for (const { ja, who, model, state } of lines) {
          const line = insertCustom(data, script, undefined, [who]);
          setField(data, script, line.id, "ja", ja);
          if (model) selectLineModel(script, line.id, who, model);
          if (state) selectLineState(script, line.id, who, model ?? "chibi", state);
        }
      }
      localStorage.setItem(key, JSON.stringify(data));
    },
    { key: KEY, pair, scripts },
  );
  await page.goto("/");
  const [one, two] = pair.map((id) => page.locator(`.backstage-figure[data-id="${id}"]`)) as [Locator, Locator];
  for (const figure of [one, two]) await expect(figure).toHaveAttribute("data-render-state", "ready");
  await page.evaluate(() => {
    const saved = window as unknown as { realRandom: () => number };
    saved.realRandom = Math.random;
    Math.random = () => 0.1;
  });
  const group = page.locator('.backstage-figure[data-id^="group_"]');
  // Again if they already touched where they were placed (an ordinary meeting).
  await expect(async () => {
    await meetByHand(page, one, two);
    await expect(group).toHaveAttribute("data-render-state", "ready", { timeout: 4000 });
  }).toPass({ timeout: 25_000 });
  await page.evaluate(() => {
    Math.random = (window as unknown as { realRandom: () => number }).realRandom;
  });
  return { one, two, group };
}
const play = async (group: Locator) => {
  await group.locator(".backstage-body").hover();
  await group.getByRole("button", { name: "播放「台词集 1」" }).click();
};

test.describe("on the veranda", () => {
  test.beforeEach(({ page }) => castKatsuraTakasugi(page));

  test("播放: the group comes apart and the two say the lines in order, then one walks away", async ({ page }) => {
    await addPair(page);
    const { one, two, group } = await groupMode(page, ["ch_green", "ch_white"], [
      { ja: "雨だ", who: "ch_green", state: "happy" },
      { ja: "うん", who: "ch_white" },
      { ja: "帰ろう", who: "ch_green" },
    ]);
    await play(group);
    await expect(group).toHaveCount(0);
    await expect(one.locator(".backstage-bubble")).toHaveText("雨だ");
    // Side by side, the switch put away; a click neither answers nor stops it.
    const [a, b] = [await feetOf(one), await feetOf(two)];
    expect(a.y).toBe(b.y);
    expect(b.x - a.x).toBeGreaterThan(40);
    await expect(one).toHaveAttribute("data-playing", "");
    await expect(one.locator(".backstage-switch")).toBeHidden();
    await one.evaluate((root) => root.removeAttribute("data-reaction"));
    await one.locator(".backstage-body").click();
    await expect(one).not.toHaveAttribute("data-reaction", /./);
    await page.mouse.move(5, 5);
    await expect(two.locator(".backstage-bubble")).toHaveText("うん");
    await expect(one.locator(".backstage-bubble")).toHaveCount(0);
    await expect(one.locator(".backstage-bubble")).toHaveText("帰ろう");
    await expect(one).not.toHaveAttribute("data-playing", /.*/, { timeout: 10_000 });
    await expect(one).toHaveAttribute("data-activity", "idle");
    await expect(two).toHaveAttribute("data-activity", "idle");
  });

  test("a picture is worn for its line, its expression's background drawn; a redraw keeps it, and a drag ends it all", async ({ page }) => {
    const katsura = "gintama:katsura";
    const takasugi = "gintama:takasugi";
    const { one, two, group } = await groupMode(page, [katsura, takasugi], [
      { ja: "おい", who: katsura },
      { ja: "なんだ、何か用でもあるのか、こんな時間に、わざわざここまで来て", who: takasugi, model: "site:takasugi:portrait", state: "happy" },
      { ja: "いや", who: katsura },
      { ja: "そうか", who: takasugi },
    ]);
    // Reading a model can take a while: until then the group says so, and waits.
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/takasugi/layer2.png", async (route) => {
      await held;
      await route.continue();
    });
    await play(group);
    await page.mouse.move(5, 5);
    await expect(group.getByRole("button", { name: "准备中…" })).toBeVisible();
    release();
    await expect(group).toHaveCount(0);
    // On from the start: the model of its first line.
    await expect(two).toHaveAttribute("data-model-kind", "image");
    await expect(two.locator(".backstage-bubble")).toContainText("なんだ", { timeout: 15_000 });
    await expect(two).toHaveAttribute("data-background", "flowers");
    // Opening the roster redraws the page: still worn, and it plays on.
    await page.getByRole("button", { name: "人物栏", exact: true }).click();
    await expect(two).toHaveAttribute("data-model-kind", "image");
    await page.keyboard.press("Escape");
    // While the other speaks, it keeps its look.
    await expect(one.locator(".backstage-bubble")).toHaveText("いや", { timeout: 15_000 });
    await expect(two).toHaveAttribute("data-background", "flowers");
    // Carried off: the script ends, the chibi is back, and no expression stays.
    const box = (await one.locator(".backstage-body").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 - 60, box.y + box.height / 2, { steps: 4 });
    await page.mouse.up();
    await expect(two).toHaveAttribute("data-model-kind", "chibi");
    await expect(two).toHaveAttribute("data-render-state", "ready");
    await expect(two).not.toHaveAttribute("data-background", /./);
    await expect(two).not.toHaveAttribute("data-playing", /.*/);
    await expect(two.locator(".backstage-switch")).not.toHaveAttribute("hidden", "");
  });

  test("several scripts: 播放 opens a menu, the meeting waits for it, and the chosen one plays", async ({ page }) => {
    test.setTimeout(75_000);
    await addPair(page);
    const { one, group } = await groupMode(page, ["ch_green", "ch_white"],
      [{ ja: "雨だ", who: "ch_green" }, { ja: "うん", who: "ch_white" }],
      [{ ja: " ", who: "ch_green" }],
      [{ ja: "晴れた", who: "ch_green" }],
    );
    const button = group.locator(".backstage-play");
    const menu = page.locator(".script-menu");
    await group.locator(".backstage-body").hover();
    await expect(button).toHaveAccessibleName("选择台词集播放");
    await button.click();
    // The one without a word is left out.
    await expect(menu.locator(".menu-item")).toHaveText(["台词集 12 句", "台词集 31 句"]);
    // Longer than a meeting lasts, with the pointer elsewhere: it waits, its tag shown.
    await page.mouse.move(5, 5);
    await page.waitForTimeout(MEETING.lasts.grouped + 1500);
    await expect(menu).toBeVisible();
    await expect(button).toBeVisible();
    // Closed without choosing: nothing plays, and the focus is back on the button.
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(group).toHaveCount(1);
    await button.click();
    await menu.getByRole("button", { name: "台词集 3" }).click();
    await expect(menu).toHaveCount(0);
    await expect(one.locator(".backstage-bubble")).toHaveText("晴れた");
    await expect(one).not.toHaveAttribute("data-playing", /.*/, { timeout: 10_000 });
  });

  test("the menu closes with its meeting: dragged away, or closed and its time over", async ({ page }) => {
    await addPair(page);
    const { one, group } = await groupMode(page, ["ch_green", "ch_white"],
      [{ ja: "雨だ", who: "ch_green" }],
      [{ ja: "晴れた", who: "ch_green" }],
    );
    const menu = page.locator(".script-menu");
    await group.locator(".backstage-body").hover();
    await group.locator(".backstage-play").click();
    await expect(menu).toBeVisible();
    const box = (await group.locator(".backstage-body").boundingBox())!;
    // Its lower part, which the menu does not cover.
    const at = { x: box.x + box.width / 2, y: box.y + box.height - 12 };
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x - 60, at.y, { steps: 4 });
    await expect(menu).toHaveCount(0);
    await page.mouse.up();
    await expect(group).toHaveCount(0);
    await expect(one).toBeVisible();
    await expect(one).not.toHaveAttribute("data-playing", /.*/);
  });
});
