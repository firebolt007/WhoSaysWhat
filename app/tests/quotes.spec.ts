import { expect, test } from "./fixtures";
import { buildCollectionIndex, drawOriginal, QuoteLibrary } from "../src/quotes";
import { initialData, newCollection, newPool } from "../src/store";
import { createCharacter } from "../src/characters";
import { createGroup, createScript } from "../src/groups";
import { insertCustom } from "../src/lines";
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
    episode: 1, start: 10, memberIds: ["a", "b"],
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

test("a meeting prefers the member's group lines without consuming the prepared original", async () => {
  const data = withPool(takasugi);
  const pair = [katsura, takasugi] as const;
  const group = createGroup(data, pair, pair, (id) => id);
  const pool = data.collections.find((c) => c.owner === group.id)!;
  const lineInGroup = insertCustom(data, pool, undefined, [katsura]);
  lineInGroup.zh = "一起走吧";
  const archive = archiveOf([line("original")]);
  const quotes = new QuoteLibrary(archive, () => data, first);
  quotes.prepare(pair);
  expect(await quotes.draw(katsura, "both", group.id)).toMatchObject({
    source: "pool", speaker: katsura, id: lineInGroup.id,
  });
  expect(await quotes.draw(takasugi, "both", group.id)).toMatchObject({
    source: "pool", speaker: takasugi, id: "mine",
  });
  expect(await quotes.draw(group.id as string as CharacterId)).toMatchObject({
    source: "pool", id: lineInGroup.id,
  });
  expect(archive.loads).toEqual([1]);
  expect(await quotes.draw(katsura)).toMatchObject({ source: "original", id: "original" });
});

test("a group's script is never said at random, even when the group has no other line", async () => {
  const data = initialData([]);
  const pair = [katsura, takasugi] as const;
  const group = createGroup(data, pair, pair, (id) => id);
  // Before the off-stage list, so the first pool of the group is the script.
  const script = createScript(data, group.id);
  data.collections.unshift(data.collections.pop()!);
  insertCustom(data, script, undefined, [katsura]).ja = "台本";
  const quotes = new QuoteLibrary(archiveOf(), () => data, first);
  expect(await quotes.draw(katsura, "pool", group.id)).toBeUndefined();
  expect(await quotes.draw(group.id as string as CharacterId, "pool")).toBeUndefined();
  const pool = data.collections.find((c) => c.owner === group.id && !c.script)!;
  const said = insertCustom(data, pool, undefined, [katsura]);
  said.ja = "台下";
  expect(await quotes.draw(katsura, "pool", group.id)).toMatchObject({ id: said.id });
});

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

test("a user character with no collections uses its pool and handles empty or missing lines", async () => {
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

function personalLines() {
  const data = initialData([]);
  const user = createCharacter(data, "小樱", "#bc637a")!.id;
  const pool = data.collections.find((c) => c.owner === user)!;
  const spring = newCollection("春天");
  const summer = newCollection("夏天");
  data.collections.push(spring, summer);
  const add = (collection: typeof spring, text: string, speakers = [user]) => {
    const line = insertCustom(data, collection, undefined, speakers);
    line.zh = text;
    return line;
  };
  return { data, user, pool, spring, summer, add };
}

test("the collection index covers every personal collection and only solo user dialogue", () => {
  const { data, user, pool, spring, summer, add } = personalLines();
  const a = add(spring, "第一句");
  const b = add(summer, "第二句");
  add(spring, "　 ");
  add(spring, "合说", [user, katsura]);
  add(spring, "未标注", []);
  add(summer, "旁白").kind = "annotation";
  add(summer, "内置角色", [katsura]);
  add(pool, "在卡片里");
  spring.lines!.push("missing");
  const index = buildCollectionIndex(data);
  expect(index.get(user)).toEqual([
    { collectionId: spring.id, lineId: a.id, short: true },
    { collectionId: summer.id, lineId: b.id, short: true },
  ]);
  expect(index.has(katsura)).toBe(false);
});

test("automatic collection draws weight lines equally and keep deliberate sounds and fragments", async () => {
  const { data, user, spring, summer, add } = personalLines();
  const a = add(spring, "第一句");
  const b = add(spring, "");
  b.ja = "ハァ…";
  const c = add(summer, "下回分解―");
  data.settings.collectionId = spring.id;
  const archive = archiveOf([line("a")]);
  for (const [roll, expected, owner] of [
    [0, a, spring], [0.6, b, spring], [0.99, c, summer],
  ] as const) {
    const quotes = new QuoteLibrary(archive, () => data, () => roll);
    quotes.prepare([user]);
    expect(await quotes.draw(user)).toEqual({
      source: "collection", id: expected.id, speaker: user, collectionId: owner.id,
      ja: expected.ja, zh: expected.zh,
    });
    expect(await quotes.draw(user, "original")).toBeUndefined();
  }
  expect(archive.loads).toEqual([]);
});

test("neither built-in can draw a personal collection even when its archive is empty", async () => {
  const { data, spring, add } = personalLines();
  for (const id of [katsura, takasugi]) {
    add(spring, "不应自动出现", [id]);
    const quotes = new QuoteLibrary(archiveOf(), () => data, first);
    quotes.prepare([id]);
    expect(await quotes.draw(id)).toBeUndefined();
    expect(await quotes.draw(id, "collection")).toBeUndefined();
  }
});

test("one buffered entry survives a pool draw and re-reads edited text before speaking", async () => {
  const { data, user, pool, spring, summer, add } = personalLines();
  const a = add(spring, "原句");
  const b = add(summer, "另一句");
  add(pool, "卡片");
  let rolls = 0;
  let value = 0;
  const quotes = new QuoteLibrary(archiveOf(), () => data, () => { rolls++; return value; });
  quotes.prepare([user]);
  quotes.prepare([user]);
  expect(rolls).toBe(1);
  value = 0.5;
  expect(await quotes.draw(user)).toMatchObject({ source: "pool", zh: "卡片" });
  expect(rolls).toBe(3);
  a.zh = "改写";
  quotes.invalidateCollections();
  value = 0.49;
  expect(await quotes.draw(user)).toMatchObject({ id: a.id, zh: "改写" });
  expect(rolls).toBe(5);
  expect(await quotes.draw(user, "collection")).toMatchObject({ id: b.id });
  quotes.clear();
  value = 0;
  expect(await quotes.draw(user, "collection")).toMatchObject({ id: a.id });
});

test("a visible personal quote loses its destination when the line leaves its collection", async () => {
  const { data, user, spring, add } = personalLines();
  const line = add(spring, "原句");
  const quotes = new QuoteLibrary(archiveOf(), () => data, first);
  const quote = await quotes.draw(user, "collection");
  if (quote?.source !== "collection") throw new Error("Expected a personal quote");
  expect(quotes.readerTarget(quote)).toEqual({ collectionId: spring.id, lineId: line.id });
  spring.lines = [];
  expect(quotes.readerTarget(quote)).toBeUndefined();
});

test("discard a buffered entry after deletion, reassignment, import or an empty edit", async () => {
  for (const change of ["collection", "line", "speaker", "blank", "replace"]) {
    const { data, user, spring, summer, add } = personalLines();
    const a = add(spring, "旧句");
    const b = add(summer, "仍有效");
    let current = data;
    const quotes = new QuoteLibrary(archiveOf(), () => current, first);
    quotes.prepare([user]);
    if (change === "collection") data.collections = data.collections.filter((c) => c !== spring);
    if (change === "line") spring.lines = [];
    if (change === "speaker") a.speakerIds = [takasugi];
    if (change === "blank") a.zh = " ";
    if (change === "replace") {
      current = structuredClone(data);
      current.userLines = current.userLines.filter((l) => l.id !== a.id);
    }
    expect(await quotes.draw(user), change).toMatchObject({ id: b.id });
  }
});

test("a pool copy and a buffered collection line avoid each other in both directions", async () => {
  const { data, user, pool, spring, add } = personalLines();
  const a = add(spring, "原句");
  const b = add(spring, "另一句");
  const copy = add(pool, "改过的副本");
  copy.copiedFrom = a.id;
  const other = add(pool, "另一条台下台词");
  other.copiedFrom = "deleted";
  const quotes = new QuoteLibrary(archiveOf(), () => data, first);
  quotes.prepare([user]);
  expect(await quotes.draw(user, "pool")).toMatchObject({ id: copy.id, copiedFrom: a.id });
  expect(await quotes.draw(user, "collection")).toMatchObject({ id: b.id });
  quotes.clear();
  expect(await quotes.draw(user, "collection")).toMatchObject({ id: a.id });
  expect(await quotes.draw(user, "pool")).toMatchObject({ id: other.id });
  pool.lines = [copy.id];
  expect(await quotes.draw(user, "pool")).toMatchObject({ id: copy.id });
});

test("the second UUID of a grouped original also matches its pool copy during preload", async () => {
  const data = withPool();
  data.userLines[0].copiedFrom = "b";
  const archive = archiveOf([line("a"), line("b")], [line("c")]);
  const quotes = new QuoteLibrary(archive, () => data, first);
  quotes.prepare([katsura]);
  const copy = quotes.draw(katsura, "pool");
  const original = quotes.draw(katsura, "original");
  expect(await copy).toMatchObject({ copiedFrom: "b" });
  expect(await original).toMatchObject({ id: "c" });
});

test("a sixth distinct draw lets the oldest entry return", async () => {
  const { data, user, spring, add } = personalLines();
  for (const text of "1234567") add(spring, text);
  const quotes = new QuoteLibrary(archiveOf(), () => data, first);
  const seen = [];
  for (let i = 0; i < 7; i++) seen.push((await quotes.draw(user))?.zh);
  expect(seen).toEqual(["1", "2", "3", "4", "5", "6", "1"]);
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

test("only the latest request consumes a pending line, leaving home cancels the draw", async () => {
  const archive = archiveOf([line("a")], [line("b")]);
  const quotes = new QuoteLibrary(archive, () => initialData([]), first);
  const old = quotes.draw(katsura);
  const current = quotes.draw(katsura);
  expect(await old).toBeUndefined();
  expect(await current).toMatchObject({ id: "a" });
  const left = quotes.draw(katsura);
  quotes.clear();
  expect(await left).toBeUndefined();
  expect(archive.loads).toHaveLength(2);
  expect(await quotes.draw(katsura)).toMatchObject({ id: "a" });
});

test("book slips use the visible speakers' possible sources without loading or drawing", () => {
  const { data, user, spring, summer, pool, add } = personalLines();
  data.settings.main = katsura;
  data.settings.collectionId = spring.id;
  add(spring, "内置角色的自编台词", [takasugi]);
  add(summer, "合说", [user, katsura]);
  add(summer, "   ");
  const archive = archiveOf([line("solo")]);
  const quotes = new QuoteLibrary(archive, () => data, () => { throw new Error("unexpected draw"); });
  expect(quotes.canAnswer(katsura)).toBe(true);
  expect(quotes.canAnswer(takasugi)).toBe(false);
  expect(quotes.canAnswer(user)).toBe(false);
  data.hiddenBuiltins.push(katsura);
  expect(quotes.canAnswer(katsura)).toBe(false);
  data.hiddenBuiltins = [];
  data.settings.showGintama = false;
  expect(quotes.canAnswer(katsura)).toBe(false);
  const solo = add(summer, "独白");
  quotes.invalidateCollections();
  expect(quotes.canAnswer(user)).toBe(true);
  solo.zh = "";
  quotes.invalidateCollections();
  expect(quotes.canAnswer(user)).toBe(false);
  // 台下台词 never gives a slip.
  add(pool, "卡片");
  expect(quotes.canAnswer(user)).toBe(false);
  expect(archive.loads).toEqual([]);
});

test("the book answers from an indexed solo original only, never from 台下台词", async () => {
  const archive = archiveOf([line("both", { speakers: [katsura, takasugi] })]);
  const data = withPool(takasugi);
  const quotes = new QuoteLibrary(archive, () => data, first);
  expect(quotes.canAnswer(katsura)).toBe(false);
  expect(quotes.canAnswer(takasugi)).toBe(false);
  expect(await quotes.drawAnswer([katsura, takasugi])).toBeUndefined();
  expect(archive.loads).toEqual([]);
  // The bubbles still speak it.
  expect(await quotes.draw(takasugi)).toMatchObject({ source: "pool", zh: "我的台词" });
});

test("each selected speaker gets one equal share regardless of duplicates or line count", async () => {
  const { data, user, summer, add } = personalLines();
  const other = createCharacter(data, "小明", "#bc637a")!.id;
  for (let i = 0; i < 20; i++) add(summer, String(i));
  add(summer, "只有一句", [other]);
  for (const roll of [0, 0.499, 0.5, 0.999]) {
    const quotes = new QuoteLibrary(archiveOf(), () => data, () => roll);
    const result = await quotes.drawAnswer([user, user, other]);
    expect(result).toMatchObject({ speaker: roll < 0.5 ? user : other, source: "collection" });
  }
});

test("a rejected original falls through to another speaker once, and an empty book stays blank", async () => {
  const { data, user, summer, add } = personalLines();
  const archive = archiveOf([line("ハァ…")]);
  const quotes = new QuoteLibrary(archive, () => data, first);
  expect(await quotes.drawAnswer([])).toBeUndefined();
  expect(await quotes.drawAnswer([takasugi, user])).toBeUndefined();
  expect(archive.loads).toEqual([]);
  expect(quotes.canAnswer(katsura)).toBe(true);
  expect(await quotes.drawAnswer([katsura, katsura])).toBeUndefined();
  // The rejected line, once: the book draws no buffer for the bubbles.
  expect(archive.loads).toHaveLength(1);
  add(summer, "こちら");
  quotes.invalidateCollections();
  expect(await quotes.drawAnswer([katsura, user])).toMatchObject({ speaker: user, zh: "こちら" });
  expect(archive.loads).toHaveLength(2);
});

test("the book and bubbles share recent history; the book skips the bubbles' buffer", async () => {
  const archive = archiveOf([line("a")], [line("b")], [line("c")]);
  const data = initialData([]);
  const quotes = new QuoteLibrary(archive, () => data, first);
  quotes.prepare([katsura]);
  const bubble = quotes.draw(katsura);
  quotes.prepare([]);
  expect(await bubble).toMatchObject({ id: "a" });
  // The bubbles have b ready; the book draws b itself, so the bubbles move on.
  const pending = quotes.drawAnswer([katsura]);
  quotes.prepare([]);
  expect(await pending).toMatchObject({ id: "b" });
  quotes.prepare([katsura]);
  expect(await quotes.draw(katsura)).toMatchObject({ id: "c" });
});

test("a speaker absent from the veranda can answer, but leaving home cancels the entire draw", async () => {
  const { data, user, spring, add } = personalLines();
  add(spring, "保留给下一次");
  add(spring, "下一句");
  const archive = archiveOf([line("solo")]);
  const quotes = new QuoteLibrary(archive, () => data, first);
  quotes.prepare([]);
  const pending = quotes.drawAnswer([katsura]);
  quotes.prepare([]);
  expect(await pending).toMatchObject({ id: "solo" });
  const leaving = quotes.drawAnswer([katsura, user]);
  quotes.clear();
  expect(await leaving).toBeUndefined();
  expect(await quotes.drawAnswer([user])).toMatchObject({ zh: "保留给下一次" });
  quotes.prepare([]);
  expect(await quotes.drawAnswer([user])).toMatchObject({ zh: "下一句" });
});

test("drawing for one speaker leaves another speaker's pending line alone", async () => {
  const { data, user, summer, add } = personalLines();
  add(summer, "第一句");
  add(summer, "第二句");
  const quotes = new QuoteLibrary(archiveOf([line("a")], [line("b")]), () => data, first);
  const original = quotes.drawAnswer([katsura]);
  const personal = quotes.drawAnswer([user]);
  expect(await original).toMatchObject({ id: "a" });
  expect(await personal).toMatchObject({ zh: "第一句" });
  expect(await quotes.draw(katsura)).toMatchObject({ id: "b" });
  expect(await quotes.draw(user)).toMatchObject({ zh: "第二句" });
});

test("bubbles speak lines of at most 24 characters per language; the book any length", async () => {
  const long = "长".repeat(25);
  const fits24 = "短".repeat(24);
  // A personal collection and the pool, each with one short and one long line.
  const { data, user, spring, pool, add } = personalLines();
  add(spring, fits24);
  add(spring, long);
  add(pool, "台下短句");
  add(pool, long).ja = "ja";
  for (const roll of [0, 0.3, 0.6, 0.99]) {
    const quotes = new QuoteLibrary(archiveOf(), () => data, () => roll);
    for (let i = 0; i < 4; i++) {
      const quote = await quotes.draw(user);
      expect(quote?.zh.length).toBeLessThanOrEqual(24);
    }
  }
  // Japanese counts too, spaces and line breaks do not.
  const archive = archiveOf(
    [line("侍".repeat(25))],
    [line("武".repeat(12) + "\n" + "士".repeat(12) + " ")],
  );
  const bubbles = new QuoteLibrary(archive, () => initialData([]), first);
  expect(await bubbles.draw(katsura)).toMatchObject({ ja: "武".repeat(12) + "\n" + "士".repeat(12) + " " });
  // Only long lines: the bubble has nothing to say (it shows 「……」).
  // (Ordinary words: a line of only interjections is never spoken anyway.)
  const longOnly = new QuoteLibrary(archiveOf([line("刀".repeat(30))]), () => initialData([]), first);
  expect(await longOnly.draw(katsura)).toBeUndefined();
  // The book still answers with them.
  const book = new QuoteLibrary(archiveOf([line("刀".repeat(30))]), () => initialData([]), first);
  expect(await book.drawAnswer([katsura])).toMatchObject({ ja: "刀".repeat(30) });
  const { data: own, user: writer, summer, add: write } = personalLines();
  write(summer, long);
  const shelf = new QuoteLibrary(archiveOf(), () => own, first);
  expect(await shelf.draw(writer)).toBeUndefined();
  expect(await shelf.drawAnswer([writer])).toMatchObject({ zh: long });
});

test("backstage speaks from an unselected personal collection without loading an episode", async ({ page }) => {
  const { data, user, pool, spring, summer, add } = personalLines();
  const original = add(summer, "夏日的问候");
  original.ja = "こんにちは";
  data.settings.collectionId = spring.id;
  data.settings.showGintama = false;
  data.settings.backstageLanguages = { ja: false, zh: true };
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/data/manifest.json");
  await page.evaluate((data) => localStorage.setItem("whosayswhat.reader.v2", JSON.stringify(data)), data);
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/lines.jsonl")) requests.push(request.url());
  });
  await page.goto("/");
  const actor = page.locator(`.backstage-figure[data-id="${user}"]`);
  await expect(actor).toHaveAttribute("data-render-state", "ready");
  await actor.locator(".backstage-body").dispatchEvent("click");
  await expect(actor.locator(".backstage-bubble")).toHaveText("夏日的问候");
  expect(requests).toEqual([]);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!));
  expect(saved.settings.collectionId).toBe(spring.id);
  expect(saved.collections.find((c: { id: string }) => c.id === pool.id).lines).toEqual([]);
});

test("a quote opens its personal collection with the speaker as main and restores the previous cast", async ({ page }) => {
  const { data, user, spring, summer, add } = personalLines();
  const main = createCharacter(data, "小明", "#bc637a")!.id;
  const other = createCharacter(data, "小雨", "#bc637a")!.id;
  const guest = createCharacter(data, "小夏", "#bc637a")!.id;
  add(spring, "春日", [guest]);
  const target = add(summer, "夏日的问候");
  add(summer, "你好", [guest]);
  data.settings = {
    main, cast: [main, other], collectionId: spring.id, showGintama: false,
  };
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/data/manifest.json");
  await page.evaluate((data) => localStorage.setItem("whosayswhat.reader.v2", JSON.stringify(data)), data);
  await page.goto("/");
  const names = page.locator(".cast-chip .name-slip-name");
  await expect(names).toHaveText(["小明", "小雨"]);
  const actor = page.locator(`.backstage-figure[data-id="${user}"]`);
  await expect(actor).toHaveAttribute("data-render-state", "ready");
  // Some reactions only change the face or pose. Wait for a speaking click.
  const followQuote = async () => {
    await expect.poll(async () => {
      await actor.locator(".backstage-body").dispatchEvent("click");
      return actor.getAttribute("data-reaction");
    }).toContain("line");
    await actor.getByRole("button", { name: "在台词集中查看原句" }).click();
  };
  await followQuote();
  const hit = page.locator(`.reading-line.search-hit[data-id="${target.id}"]`);
  await expect(hit).toBeInViewport();
  await expect(page.locator(".mini-avatar")).toHaveCount(2);
  await expect(page.locator(".mini-avatar").first()).toHaveAttribute("title", "小樱");
  await expect(page.locator(".mini-avatar").last()).toHaveAttribute("title", "小夏");
  // An edit saves the collection without saving the temporary cast.
  const title = page.getByRole("textbox", { name: "台词集名称" });
  await title.fill("盛夏");
  await title.press("Enter");
  await page.getByRole("button", { name: "← 角色后台" }).click();
  await expect(names).toHaveText(["小明", "小雨"]);
  await expect(page.locator(".collection-name")).toHaveText("春天");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!));
  expect(saved.settings).toMatchObject(data.settings);
  expect(saved.collections.find((c: { id: string }) => c.id === summer.id).name).toBe("盛夏");

  // Reloading a quote visit opens the saved reader selection.
  await expect(actor).toHaveAttribute("data-render-state", "ready");
  await followQuote();
  await expect(hit).toBeInViewport();
  await page.reload();
  await expect(title).toHaveValue("春天");
  await expect(page.locator(".mini-avatar").first()).toHaveAttribute("title", "小明");
  await expect(page.locator(".reading-line.search-hit")).toHaveCount(0);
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
  await expect(page.locator(".backstage-actors [aria-live]")).toHaveText("高杉晋助：因为我听说有祭典啊");
  await original.click();
  await page.getByRole("switch", { name: "翻译" }).click();
  await expect(current).toHaveText("祭りがあるって聞いてよ");
  expect(await page.evaluate(() =>
    JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!).userLines,
  )).toEqual([]);
  await page.keyboard.press("Escape");
  const link = current.getByRole("button", { name: "查看原作 · 第 16 集" });
  await link.focus();
  await link.press("Enter");
  const hit = page.locator('.reading-line.search-hit[data-id="6be108de-0273-40df-a651-aab2fec1ffbd"]');
  await expect(hit).toBeInViewport();
  await expect(page.locator(".mini-avatar")).toHaveAttribute("title", "高杉晋助");
  await page.goBack();
  await expect(page.locator(".cast-empty")).toBeVisible();
  await page.goForward();
  await expect(page.locator(".episode-divider")).toContainText("第 1 集");
  await expect(page.locator(".mini-avatar")).toHaveCount(0);
  await expect(page.locator(".reading-line.search-hit")).toHaveCount(0);
  await page.goBack();
  await expect(page.locator(".cast-empty")).toBeVisible();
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
  await expect(actor.locator(".backstage-quote-link")).toHaveCount(0);
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开高杉晋助的角色卡" }).click();
  await page.getByRole("button", { name: "加一句台下台词" }).click();
  await page.getByRole("textbox", { name: "中文翻译" }).fill("刚写的台词");
  await page.getByRole("button", { name: "关上拉门" }).click();
  await body.focus();
  await page.keyboard.press("Enter");
  await expect(actor.locator(".backstage-bubble")).toHaveText("刚写的台词");
  await expect(actor.locator(".backstage-quote-link")).toHaveCount(0);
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
  expect(spoken).toEqual({ bubble: "new", announcement: "高杉晋助：new" });
  await expect(actor).toHaveCount(0);
});
