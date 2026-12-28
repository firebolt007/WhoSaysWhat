import { expect, type Locator, type Page } from "./fixtures";

// Backstage figures in browser tests (home.spec, floating.spec): where they
// stand, carrying them, a meeting by hand, and a pair of user characters.

/** Where a backstage figure's feet are, in the scene (its test hooks). */
export async function feetOf(figure: Locator) {
  return {
    x: Number(await figure.getAttribute("data-x")),
    y: Number(await figure.getAttribute("data-y")),
  };
}
/**
 * Carry a backstage figure so its feet land at `to` (scene pixels), pressing
 * a point of it no other figure covers (they stand where placed at random
 * and may overlap). Wait for its feet to be known first.
 */
export async function carryTo(page: Page, figure: Locator, to: { x: number; y: number }) {
  const from = await feetOf(figure);
  const grab = await figure.evaluate((root) => {
    const body = root.querySelector(".backstage-body")!;
    const r = body.getBoundingClientRect();
    for (let fy = 0.5; fy > 0.05; fy -= 0.1)
      for (const fx of [0.5, 0.3, 0.7, 0.15, 0.85]) {
        const x = r.left + r.width * fx,
          y = r.top + r.height * fy;
        if (document.elementFromPoint(x, y) === body) return { x, y };
      }
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  const dx = to.x - from.x,
    dy = to.y - from.y;
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.mouse.move(grab.x + dx / 2, grab.y + dy / 2, { steps: 4 });
  await page.mouse.move(grab.x + dx, grab.y + dy, { steps: 4 });
  await page.mouse.up();
}

/**
 * Make two standing figures meet by hand (guide step 10d): `still` is put
 * down away from `mover`, then `mover` right beside it (they meet at once),
 * and the pointer leaves.
 */
export async function meetByHand(page: Page, mover: Locator, still: Locator) {
  for (const figure of [mover, still])
    await expect.poll(async () => (await feetOf(figure)).x).toBeGreaterThan(0);
  const width = page.viewportSize()!.width;
  const start = await feetOf(mover);
  const at = await feetOf(still);
  let x = start.x < width / 2 ? width * 0.7 : width * 0.3;
  // Far enough to be a carry: a press that hardly moves is a click, and a
  // click's line keeps a figure from bumping (it is speaking).
  if (Math.abs(at.x - x) < 40) x += x < width / 2 ? 80 : -80;
  const spot = { x, y: at.y };
  await carryTo(page, still, spot);
  await expect.poll(async () => Math.abs((await feetOf(still)).x - spot.x)).toBeLessThan(5);
  const beside = await feetOf(still);
  await carryTo(page, mover, { x: beside.x + 20, y: beside.y });
  await page.mouse.move(5, 5);
  await expect(mover).toHaveAttribute("data-meeting", /./);
}

/** Two user characters for tests that need a pair off stage while the cast reads. */
export async function addPair(page: Page) {
  await page.evaluate(async () => {
    const source = "/src/characters.ts";
    const { createCharacter } = await import(source);
    const key = "whosayswhat.reader.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    for (const [id, name, color] of [
      ["ch_green", "青禾", "#b55335"],
      ["ch_white", "白露", "#467264"],
    ]) {
      const character = createCharacter(data, name, color);
      const pool = data.collections.find((c: { owner?: string }) => c.owner === character.id);
      character.id = id;
      pool.owner = id;
    }
    localStorage.setItem(key, JSON.stringify(data));
  });
}

