import type { Ticker } from "pixi.js";
import type {
  AvatarAdapter,
  AvatarInstance,
} from "untitled-pixi-live2d-engine/avatar";
import type { ModelPackage } from "untitled-pixi-live2d-engine/import";
import { FACE_NAMES, type FaceName, type Pose, type Poseable } from "../avatar/pose";
import { drawChibi, RIG } from "./draw";
import { BLINKING, emoticonFaces } from "./faces";
import type { ChibiLook } from "./id";

// The chibi as an avatar format (READER_DATA_V2.md, "Chibi"): registered in
// avatar/formats.ts like image, PNGTuber and Live2D, so every canvas shows it
// the same way. Its package carries only the look; nothing is stored.

export const CHIBI_KIND = "chibi";
const ENTRY = "chibi.json";

const MOTION = {
  breathe: { period: 3200, amount: 0.018 },
  /** Sleepy: slower, deeper breathing, eased in and out over `ease` ms. */
  sleepy: { period: 5200, amount: 0.028, ease: 1000 },
  blink: { min: 2600, max: 5200, length: 140 },
  speak: { period: 300, lift: 5 },
};

export function chibiPackage(look: ChibiLook): ModelPackage {
  return {
    version: 1,
    kind: CHIBI_KIND,
    entry: ENTRY,
    files: [
      {
        path: ENTRY,
        blob: new Blob([JSON.stringify(look)], { type: "application/json" }),
      },
    ],
    // Expressions and motions are fixed by code; the placeholder has none yet.
    emotions: [],
    motions: [],
    warnings: [],
  };
}

/** The look a chibi package draws (its body design, outfit, colour). */
export async function chibiLookOf(data: ModelPackage): Promise<ChibiLook> {
  const file = data.files.find((f) => f.path === data.entry);
  if (!file) throw new Error("Q版数据缺失");
  return JSON.parse(await file.blob.text()) as ChibiLook;
}

export const chibiAdapter: AvatarAdapter = {
  format: CHIBI_KIND,
  extensions: [],
  choices: () => ({ expressions: [], motions: [] }),
  async create(data, { ticker }): Promise<AvatarInstance> {
    const look = await chibiLookOf(data);
    return animate(drawChibi(look), ticker, look.base);
  },
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * The chibi's self-timed animation (breathing, blinking, the speaking bounce)
 * and its inner layer (`Poseable`): the face for now; the walk comes with
 * the chibi's design (guide step 6). The user-made chibi shows every face
 * word (./faces.ts); Elizabeth only closes her eyes when sleepy.
 */
export function animate(
  parts: ReturnType<typeof drawChibi>,
  ticker: Pick<Ticker, "add" | "remove">,
  base: ChibiLook["base"] = "stick",
): AvatarInstance & Poseable {
  let speaking = false;
  let reduced = false;
  let time = 0;
  let nextBlink = MOTION.blink.min;
  let face: FaceName = "neutral";
  const show = base === "elizabeth" ? undefined : emoticonFaces(parts);
  // Breathing advances a phase, so a longer period never jumps; `calm`
  // eases from awake (0) to sleepy (1) and back.
  let phase = 0;
  let calm = 0;
  const closed = () => base === "elizabeth" && face === "sleepy";
  const update = (t: Ticker) => {
    time += t.deltaMS;
    const target = face === "sleepy" ? 1 : 0;
    calm += Math.sign(target - calm) * Math.min(Math.abs(target - calm), t.deltaMS / MOTION.sleepy.ease);
    if (reduced) {
      parts.body.scale.set(1);
      parts.head.y = 0;
      parts.eyes.scale.y = closed() ? 0.12 : 1;
      return;
    }
    phase += t.deltaMS / mix(MOTION.breathe.period, MOTION.sleepy.period, calm);
    const breath =
      Math.sin(phase * Math.PI * 2) * mix(MOTION.breathe.amount, MOTION.sleepy.amount, calm);
    parts.body.scale.set(1 - breath / 2, 1 + breath);
    parts.head.y = speaking
      ? -Math.abs(Math.sin((time / MOTION.speak.period) * Math.PI)) *
        MOTION.speak.lift
      : -breath * RIG.height * 0.25;
    if (time >= nextBlink + MOTION.blink.length)
      nextBlink =
        time +
        MOTION.blink.min +
        Math.random() * (MOTION.blink.max - MOTION.blink.min);
    // Only open eyes blink.
    const blinking = BLINKING.includes(face) && time >= nextBlink;
    parts.eyes.scale.y = closed() || blinking ? 0.12 : 1;
  };
  ticker.add(update);
  return {
    view: parts.view,
    width: RIG.width,
    height: RIG.height,
    // As without an inner layer: it stands and walks only as a whole.
    poses: ["stand", "walk"],
    views: ["front"],
    faces: show ? FACE_NAMES : ["neutral", "sleepy"],
    setPose(pose: Pose) {
      // No face in the pose: the face it shows stays.
      if (pose.face === undefined || pose.face === face) return;
      face = pose.face;
      show?.(face);
    },
    setSpeaking(value) {
      speaking = value;
    },
    setReducedMotion(value) {
      reduced = value;
    },
    destroy() {
      ticker.remove(update);
      parts.view.destroy({ children: true });
    },
  };
}
