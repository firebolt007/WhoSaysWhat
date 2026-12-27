// The face map (doc/BACKSTAGE_BEHAVIOUR.md §2.8 "Faces"): what each face
// word looks like. A face word borrows a designed state (image/states.ts),
// has its own entry (`sleepy`), or shows nothing (`neutral`). Pure. Read by
// the image adapter (the movement) and by the backstage scene (the symbol
// beside the head and the background patch).

import { STATES, stateIn, type SetName, type State, type StateId } from "../image/states";
import type { FaceName } from "./pose";

/** What a face shows: a state's layers, without its picker label and icon. */
export type Look = Pick<State, "motion" | "effect" | "symbol" | "background">;

/** Per face word: the state it borrows, its own look, or nothing. */
export const FACES: Readonly<Record<FaceName, StateId | Look | null>> = {
  neutral: null,
  happy: "happy",
  surprised: "surprised",
  angry: "angry",
  speechless: "speechless",
  smug: "smug",
  serious: "serious",
  touched: "touched",
  // Its own entry: still, drooping, a Zzz and no background.
  sleepy: { motion: "none", effect: "droop", symbol: "zzz" },
};

/**
 * What a face looks like with a character's set: the owner's version of
 * the state when the set has it, otherwise the designed one; a face's own
 * entry as it is; nothing for `neutral`.
 */
export function faceLook(face: FaceName, set: SetName): Look | undefined {
  const entry = FACES[face];
  if (entry === null) return undefined;
  if (typeof entry !== "string") return entry;
  const state: State = stateIn(set, entry) ?? STATES[entry];
  const { motion, effect, symbol, background } = state;
  return { motion, effect, symbol, background };
}
