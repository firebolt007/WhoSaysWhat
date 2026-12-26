import { expect, test } from "./fixtures";
import { drawOriginal, QuoteLibrary } from "../src/quotes";
import { initialData, newPool } from "../src/store";
import { resolveReading } from "../src/reading";
import type { Character, CharacterId, Line, ReadingView } from "../src/types";

const katsura = "gintama:katsura" as CharacterId;
const takasugi = "gintama:takasugi" as CharacterId;
const first = () => 0;

function line(id: string, fields: Partial<Line> = {}): Line {
  return {
    id, kind: "dialogue", episode: 1, start: 10, end: 20,
    speakers: [katsura], ja: id, zh: "", scene: "", ...fields,
  };
}

function archiveOf(...groups: Line[][]) {
  const lines = groups.flat();
  const view = {
    schema: "reading/1",
    items: groups.map((group) => ({
      kind: group[0].kind, members: group.map((m) => m.id),
    })),
  } as ReadingView;
  const loads: number[] = [];
  const units = resolveReading(view, lines);
  const episodes = new Set(lines.map((m) => m.episode!));
  return {
    loads,
    characterLines: new Map([[katsura, lines.map((m) => ({
      uuid: m.id, episode: m.episode!, start: m.start,
    }))]]),
    lineSpeakers: new Map(lines.map((m) => [m.id, m.speakers])),
    reading: new Map([...episodes].map((n) => [n, units.filter((u) => u.line.episode === n)])),
    async load(episode: number) {
      loads.push(episode);
      return lines.filter((m) => m.episode === episode);
    },
  };
}

test("a hit on the second subtitle returns the whole reading group with its source", async () => {
  const archive = archiveOf([line("a", { zh: "合译" }), line("b", { zh: "合译" })]);
  expect(await drawOriginal(archive, katsura, () => 0.9)).toEqual({
    id: "a", speaker: katsura, source: "original", ja: "a\nb", zh: "合译",
    origin: { episode: 1, start: 10, memberIds: ["a", "b"] },
  });
  expect(archive.loads).toEqual([1]);
  expect(await drawOriginal(archive, takasugi, first)).toBeUndefined();
  expect(archive.loads).toEqual([1]);
});

test("solo dialogue excludes other voices even on later subtitles and outside the catalog", async () => {
  const archive = archiveOf(
    [line("both", { speakers: [katsura, takasugi] })],
    [line("a"), line("b", { otherSpeakers: ["guest"] })],
    [line("c"), line("d", { speakers: [takasugi] })],
    [line("solo")],
  );
  expect(await drawOriginal(archive, katsura, first)).toMatchObject({ id: "solo" });
  const empty = archiveOf([line("note", { kind: "annotation" })], [line("  ")]);
  expect(await drawOriginal(empty, katsura, first)).toBeUndefined();
  const shared = archiveOf(
    [line("a", { group: "shared" })],
    [line("b", { group: "shared", speakers: [takasugi] })],
    [line("solo")],
  );
  expect(await drawOriginal(shared, katsura, first)).toMatchObject({ id: "solo" });
});

test("a dash excludes both sides of a continuation and every part of a chain", async () => {
  for (const dash of ["-", "―", "—", "－"]) {
    const archive = archiveOf(
      [line("start", { ja: `前半${dash}　` })],
      [line("middle", { ja: "続き―」" })],
      [line("end", { ja: "後半" })],
      [line("whole", { ja: "リーダー" })],
    );
    for (const roll of [0, 0.3, 0.6]) {
      expect(await drawOriginal(archive, katsura, () => roll)).toMatchObject({ id: "whole" });
    }
  }
});

test("look back one spoken unit even across an annotation and a change of speaker", async () => {
  const archive = archiveOf(
    [line("other", { speakers: [takasugi], ja: "もしも―" })],
    [line("note", { kind: "annotation", speakers: [] })],
    [line("a"), line("b")],
    [line("c", { ja: "動くなよ" })],
  );
  // The preceding speaker is absent from the character index for 桂.
  archive.characterLines.set(katsura, archive.characterLines.get(katsura)!.slice(2));
  expect(await drawOriginal(archive, katsura, first)).toMatchObject({ id: "c" });
  expect(archive.loads).toEqual([1]);
});

test("after three rejected episodes, reuse eligible lines without loading a fourth", async () => {
  const archive = archiveOf(
    [line("a", { ja: "ハァ…" })], [line("b", { ja: "途中―", episode: 2 })],
    [line("c", { ja: "うっ", episode: 3 })], [line("d", { episode: 4 })],
    [line("reply", { ja: "奇遇だな" })],
  );
  expect(await drawOriginal(archive, katsura, first)).toMatchObject({ id: "reply" });
  expect(archive.loads).toEqual([1, 2, 3]);
});

test("discard pure interjections, laughs, panting and grunts, keeping actual short replies", async () => {
  const sounds = [
    "フフッ…", "フハハハッ！", "ンッ…", "くっ… ううっ…", "えっ？", "う～ん",
    "ハァハァ…", "フゥ…\nハァハァ…", "ぐっ… ハァ… うっ", "えーい！", "ｳﾜｰｯ！", "……",
  ];
  const rejected = sounds.map((ja) => [line(ja, { zh: "翻译" })]);
  expect(await drawOriginal(archiveOf(...rejected), katsura, first)).toBeUndefined();
  for (const ja of ["さあな", "すまぬ！", "フッ… そうか", "誰だ？", "奇遇だな"]) {
    const archive = archiveOf(...rejected, [line("reply", { ja })]);
    expect(await drawOriginal(archive, katsura, first)).toMatchObject({ ja });
    expect(archive.loads).toEqual([1]);
  }
});

function withPool(speaker = katsura) {
  const data = initialData([]);
  const pool = newPool({ id: speaker, name: "test" } as Character);
  data.collections.push(pool);
  pool.lines = ["missing", "blank", "mine"];
  for (const id of ["mine", "blank"]) {
    data.userLines.push({
      id, kind: "dialogue", source: "custom", speakerIds: [speaker],
      ja: "", zh: id === "mine" ? "我的台词" : " ",
    });
  }
  return data;
}

test("the original filters never remove a sound deliberately saved in the card", async () => {
  const data = withPool();
  data.userLines[0].ja = "フフッ…";
  const quotes = new QuoteLibrary(archiveOf([line("ハァ…")]), () => data, first);
  expect(await quotes.draw(katsura)).toMatchObject({ source: "pool", ja: "フフッ…" });
});

test("prepare reuses one original per speaker and avoids every member of recent groups", async () => {
  const archive = archiveOf([line("a"), line("b")], [line("c")], [line("d")]);
  const quotes = new QuoteLibrary(archive, () => initialData([]), first);
  quotes.prepare([katsura, takasugi]);
  quotes.prepare([katsura, takasugi]);
  expect(archive.loads).toEqual([1]);
  for (const id of ["a", "c", "d", "a"]) {
    expect(await quotes.draw(katsura)).toMatchObject({ id });
  }
  expect(archive.loads).toHaveLength(5);
  quotes.clear();
  expect(await quotes.draw(katsura)).toMatchObject({ id: "a" });
});

test("source choice is independent of list size, and a prepared line survives pool draws", async () => {
  const archive = archiveOf([line("a")], [line("b")], [line("c")]);
  let data = withPool();
  let roll = 0;
  const quotes = new QuoteLibrary(archive, () => data, () => roll);
  quotes.prepare([katsura]);
  roll = 0.5;
  expect(await quotes.draw(katsura)).toMatchObject({ source: "pool", zh: "我的台词" });
  data.userLines[0].zh = "改写";
  expect(await quotes.draw(katsura, "pool")).toMatchObject({ zh: "改写" });
  expect(archive.loads).toHaveLength(1);
  roll = 0.49;
  expect(await quotes.draw(katsura)).toMatchObject({ source: "original", id: "a" });
  data = initialData([]);
  expect(await quotes.draw(katsura, "pool")).toBeUndefined();
  expect(await quotes.draw(katsura, "original")).toMatchObject({ id: "b" });
});

test("a user character draws only from its own pool and handles empty or missing lines", async () => {
  const user = "ch_local" as CharacterId;
  const data = withPool(user);
  const archive = archiveOf([line("a")]);
  const quotes = new QuoteLibrary(archive, () => data, first);
  quotes.prepare([user]);
  expect(await quotes.draw(user)).toMatchObject({ speaker: user, zh: "我的台词" });
  data.userLines[0].zh = "";
  expect(await quotes.draw(user)).toBeUndefined();
  expect(archive.loads).toHaveLength(0);
});

test("a failed episode falls back to the current pool and the next draw can recover", async () => {
  const archive = archiveOf([line("a")]);
  const data = withPool();
  const load = archive.load;
  archive.load = async () => { throw new Error("offline"); };
  const quotes = new QuoteLibrary(archive, () => data, first);
  quotes.prepare([katsura]);
  archive.load = load;
  const result = quotes.draw(katsura);
  data.userLines[0].zh = "最新";
  expect(await result).toMatchObject({ zh: "最新" });
  expect(await quotes.draw(katsura)).toMatchObject({ id: "a" });
});

test("only the latest request consumes a pending line, departure cancels the draw", async () => {
  const archive = archiveOf([line("a")], [line("b")]);
  const quotes = new QuoteLibrary(archive, () => initialData([]), first);
  const old = quotes.draw(katsura);
  const current = quotes.draw(katsura);
  expect(await old).toBeUndefined();
  expect(await current).toMatchObject({ id: "a" });
  const left = quotes.draw(katsura);
  quotes.prepare([]);
  expect(await left).toBeUndefined();
  expect(archive.loads).toHaveLength(2);
  expect(await quotes.draw(katsura)).toMatchObject({ id: "a" });
});

test("backstage prepares both originals, speaks bilingual lines and leaves the pools empty", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Keep the real episode files, reading views and index rows. Narrow the
  // draw to one known solo line per speaker to verify who says which line.
  await page.route("**/data/character_index.jsonl", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).split("\n").filter((row) =>
      row.includes("be6f78f5-20db-4563-9476-06ffd4c5c939") ||
      row.includes("6be108de-0273-40df-a651-aab2fec1ffbd"),
    ).join("\n");
    await route.fulfill({ response, body });
  });
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/lines.jsonl")) requests.push(request.url());
  });
  await page.goto("/");
  await expect.poll(() => requests.length).toBe(2);
  for (const [id, ja, zh] of [
    [katsura, "ヅラじゃない　桂だ", "不是假发 是桂"],
    [takasugi, "祭りがあるって聞いてよ", "因为我听说有祭典啊"],
  ]) {
    const actor = page.locator(`.backstage-figure[data-id="${id}"]`);
    await expect(actor).toHaveAttribute("data-render-state", "ready");
    await actor.locator(".backstage-body").dispatchEvent("click");
    await expect(actor.locator(".backstage-bubble-ja")).toHaveText(ja);
    await expect(actor.locator(".backstage-bubble small")).toHaveText(zh);
  }
  expect(requests).toHaveLength(2);
  const current = page.locator('.backstage-figure[data-id="gintama:takasugi"] .backstage-bubble');
  await page.getByRole("button", { name: "台下台词语言" }).click();
  const original = page.getByRole("switch", { name: "原文" });
  await original.click();
  await expect(current).toHaveText("因为我听说有祭典啊");
  await expect(current.locator("span")).toHaveAttribute("lang", "zh-Hans");
  await expect(page.locator(".backstage-actors [aria-live]")).toHaveText("高杉：因为我听说有祭典啊");
  await original.click();
  await page.getByRole("switch", { name: "翻译" }).click();
  await expect(current).toHaveText("祭りがあるって聞いてよ");
  expect(await page.evaluate(() =>
    JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!).userLines,
  )).toEqual([]);
});

test("an unavailable episode leaves the empty bubble fallback and live card edits usable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/data/episodes/**/lines.jsonl", (route) => route.abort());
  await page.goto("/");
  const actor = page.locator('.backstage-figure[data-id="gintama:takasugi"]');
  await expect(actor).toHaveAttribute("data-render-state", "ready");
  const body = actor.locator(".backstage-body");
  await body.dispatchEvent("click");
  await expect(actor.locator(".backstage-bubble")).toHaveText("……");
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开高杉的角色卡" }).click();
  await page.getByRole("button", { name: "加一句台下台词" }).click();
  await page.getByRole("textbox", { name: "中文翻译" }).fill("刚写的台词");
  await page.getByRole("button", { name: "关上拉门" }).click();
  await body.focus();
  await page.keyboard.press("Enter");
  await expect(actor.locator(".backstage-bubble")).toHaveText("刚写的台词");
  await page.getByRole("button", { name: "台下台词语言" }).click();
  await page.getByRole("switch", { name: "翻译" }).click();
  await expect(actor.locator(".backstage-bubble")).toHaveText("刚写的台词");
});

test("a late line cannot replace a newer bubble or speak as the character leaves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const actor = page.locator('.backstage-figure[data-id="gintama:takasugi"]');
  await expect(actor).toHaveAttribute("data-render-state", "ready");
  const spoken = await actor.evaluate(async (root) => {
    // Control completion order at the draw boundary, keeping real clicks and exits.
    const path = "/src/quotes.ts";
    const { QuoteLibrary } = await import(path);
    const replies: ((value: { ja: string; zh: string }) => void)[] = [];
    QuoteLibrary.prototype.draw = () => new Promise((resolve) => replies.push(resolve));
    const body = root.querySelector<HTMLButtonElement>(".backstage-body")!;
    const live = document.querySelector(".backstage-actors [aria-live]")!;
    body.click();
    body.click();
    replies[1]({ ja: "new", zh: "" });
    await Promise.resolve();
    replies[0]({ ja: "old", zh: "" });
    await Promise.resolve();
    const bubble = root.querySelector(".backstage-bubble")?.textContent;
    body.click();
    root.querySelector<HTMLButtonElement>(".backstage-cast")!.click();
    replies[2]({ ja: "late", zh: "" });
    await Promise.resolve();
    return { bubble, announcement: live.textContent };
  });
  expect(spoken).toEqual({ bubble: "new", announcement: "高杉：new" });
  await expect(actor).toHaveCount(0);
});
