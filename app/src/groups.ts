import { removeLines } from "./lines";
import { newId, newPool } from "./store";
import type { CharacterId, Collection, Group, GroupId, ReaderData } from "./types";

// Groups (doc/BACKSTAGE_IMPLEMENTATION.md step 10c; CHARACTER_PAGE_V2.md
// "Character groups"): two characters who bumped into each other and were
// made a group with the heart. Saved in `ReaderData.groups`, each with its
// own off-stage list (台下台词); named by its members' names joined with
// "x". Two members for now; trios later. Pure.
//
// A group can also have scripts (小组台词集, doc/FEAT_SCRIPT.md): pools of its
// own marked `script`, whose lines are said in order. The reader never lists
// them, and the off-stage bubbles never say them.

/** The group two characters form, in either order; none if they form none. */
export function groupOf(groups: readonly Group[], a: string, b: string): Group | undefined {
  if (a === b) return undefined;
  return groups.find(
    (group) =>
      group.memberIds.length === 2 &&
      group.memberIds.some((id) => id === a) &&
      group.memberIds.some((id) => id === b),
  );
}

/**
 * A group's name: its members' names joined with "x", in the order it keeps
 * them (the roster's), for example 「桂x高杉」. Never stored, so it follows a
 * renamed member; an unknown member shows as "？".
 */
export function groupName(
  group: Pick<Group, "memberIds">,
  name: (id: string) => string | undefined,
): string {
  return group.memberIds.map((id) => name(id) ?? "？").join(" x ");
}

/**
 * Make two characters a group (the heart after a bump), saved with its own
 * empty off-stage list. Its members keep the roster's order (`order`: the
 * characters' IDs as the roster lists them). There is at most one group per
 * pair: an existing one comes back unchanged.
 */
export function createGroup(
  data: Pick<ReaderData, "groups" | "collections">,
  pair: readonly [CharacterId, CharacterId],
  order: readonly string[],
  name: (id: string) => string | undefined,
): Group {
  const [a, b] = pair;
  if (a === b) throw new Error("A group needs two different characters");
  const existing = groupOf(data.groups, a, b);
  if (existing) return existing;
  const rank = (id: string) => {
    const index = order.indexOf(id);
    return index < 0 ? order.length : index;
  };
  const group: Group = {
    id: newId("group") as GroupId, // the code that creates groups brands
    memberIds: [a, b].sort((x, y) => rank(x) - rank(y)),
    defaultModelId: "chibi",
  };
  data.groups.push(group);
  data.collections.push(newPool({ id: group.id, name: groupName(group, name) }));
  return group;
}

/** A group's scripts, in the order they were made. */
export function scriptsOf(
  data: Pick<ReaderData, "collections">,
  group: GroupId,
): Collection[] {
  return data.collections.filter((c) => c.type === "pool" && c.script && c.owner === group);
}

/** Add an empty script to a group, named with the first free 「台词集 N」. */
export function createScript(data: Pick<ReaderData, "collections">, group: GroupId): Collection {
  const names = new Set(scriptsOf(data, group).map((script) => script.name));
  let n = 1;
  while (names.has(`台词集 ${n}`)) n++;
  const script: Collection = {
    ...newPool({ id: group, name: "" }),
    name: `台词集 ${n}`,
    script: true,
  };
  data.collections.push(script);
  return script;
}

/** Delete a script and its lines (they exist only there); nothing for another collection. */
export function deleteScript(data: ReaderData, id: string): void {
  const script = data.collections.find((c) => c.id === id && c.script);
  if (!script) return;
  data.collections = data.collections.filter((c) => c !== script);
  removeLines(data, script, [...(script.lines ?? [])]);
}

/**
 * Delete a group: it, its off-stage list, its scripts and the lines in them
 * (a group's lines exist only there). Its members and their own lines stay.
 */
export function deleteGroup(data: ReaderData, id: string): void {
  for (const pool of data.collections.filter((c) => c.type === "pool" && c.owner === id)) {
    data.collections = data.collections.filter((c) => c !== pool);
    removeLines(data, pool, [...(pool.lines ?? [])]);
  }
  data.groups = data.groups.filter((group) => group.id !== id);
}
