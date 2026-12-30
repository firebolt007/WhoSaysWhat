import type { AvatarLibrary, AvatarModel } from "../avatar/library";
import { areas, type Piece, type Point, type Stage } from "../figures";
import { scriptLooks } from "../groups";
import type { CharacterId, Collection, ReaderData } from "../types";

// Playing a group's script on the veranda (doc/FEAT_SCRIPT.md step 3): the
// script as the scene plays it, and where the two stand. The scene
// (home/scene.ts `perform`) knows nothing of collections or looks.

/** The times of a performance (ms). */
export const PLAY = {
  /** Between one line and the next. */
  pause: 350,
  /** After the last line, before one of the two walks away. */
  rest: 3000,
} as const;

/** One line as it is played. */
export interface ScriptLine {
  speaker: CharacterId;
  ja: string;
  zh: string;
  /** The model its speaker wears, and that model's expression (null: 默认). */
  model: AvatarModel;
  stateId: string | null;
  /** The speaker's chibi, for when there is no room for the model. */
  chibi: AvatarModel;
}

/** The same line said by the speaker's chibi, with the expression if it has it. */
export function asChibi(line: ScriptLine): ScriptLine {
  const { chibi, stateId } = line;
  return {
    ...line,
    model: chibi,
    stateId: chibi.states.some((state) => state.id === stateId) ? stateId : null,
  };
}

/**
 * A script's lines, ready to play; empty ones are left out. Every model is
 * read first: a picture's expressions are known only then. One that cannot
 * be read, or a half body, which can only stand behind the furniture, gives
 * way to the chibi.
 */
export async function scriptLines(
  data: Pick<ReaderData, "userLines">,
  script: Collection,
  library: Pick<AvatarLibrary, "get" | "defaultFor" | "package" | "framingOf">,
): Promise<ScriptLine[]> {
  const unfit = new Set<string>();
  const used = [...scriptLooks(data, script, library).values()].map((look) => look.model?.id);
  for (const id of new Set(used)) {
    if (!id) continue;
    try {
      await library.package(id);
      if ((await library.framingOf(id)) !== "full") unfit.add(id);
    } catch {
      unfit.add(id);
    }
  }
  const looks = scriptLooks(data, script, library);
  return (script.lines ?? []).flatMap((id) => {
    const line = data.userLines.find((item) => item.id === id);
    const speaker = line?.speakerIds[0];
    const chibi = speaker && library.get("chibi", speaker);
    if (!chibi || (!line.ja.trim() && !line.zh.trim())) return [];
    const look = looks.get(id);
    const played: ScriptLine = {
      speaker,
      ja: line.ja,
      zh: line.zh,
      model: look?.model ?? chibi,
      stateId: look?.stateId ?? null,
      chibi,
    };
    return [unfit.has(played.model.id) ? asChibi(played) : played];
  });
}

/**
 * Where the two stand to play, around `at`: side by side by their drawn
 * widths, inside the scene (overlapping a little when it is too narrow for
 * both), beside the prop the furniture keeps clear (the book, drawn over
 * everyone) when there is room, and in front of any furniture they would
 * otherwise be behind.
 */
export function sideBySide(
  stage: Stage,
  pieces: readonly Pick<Piece, "left" | "width" | "foot" | "reserve">[],
  [one, two]: readonly [number, number],
  at: Point,
): [Point, Point] {
  const gap = Math.min(((one + two) / 2) * 1.02, stage.width * 0.52);
  let [from, to] = [0, stage.width];
  for (const { reserve } of pieces) {
    if (!reserve) continue;
    const left = (reserve.left + reserve.right) / 2 < stage.width / 2;
    const [a, b] = left ? [Math.max(from, reserve.right), to] : [from, Math.min(to, reserve.left)];
    if (b - a >= gap + (one + two) / 2) [from, to] = [a, b];
  }
  const least = from + (gap + one) / 2;
  const most = to - (gap + two) / 2;
  const x = least > most ? stage.width / 2 : Math.max(least, Math.min(most, at.x));
  const ends = [x - (gap + one) / 2, x + (gap + two) / 2] as const;
  const front = Math.max(
    at.y,
    ...pieces.filter((p) => p.left < ends[1] && p.left + p.width > ends[0]).map((p) => p.foot + 8),
  );
  const y = Math.min(front, areas(stage).floor.bottom);
  return [
    { x: x - gap / 2, y },
    { x: x + gap / 2, y },
  ];
}
