import type { Ticker } from "pixi.js";
import type {
  AvatarAdapter,
  AvatarInstance,
} from "untitled-pixi-live2d-engine/avatar";
import type { ModelPackage } from "untitled-pixi-live2d-engine/import";
import { drawChibi, RIG } from "./draw";
import type { ChibiLook } from "./id";

// The chibi as an avatar format (READER_DATA_V2.md, "Chibi"): registered in
// avatar/formats.ts like image, PNGTuber and Live2D, so every canvas shows it
// the same way. Its package carries only the look; nothing is stored.

export const CHIBI_KIND = "chibi";
const ENTRY = "chibi.json";

const MOTION = {
  breathe: { period: 3200, amount: 0.018 },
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
    return animate(drawChibi(await chibiLookOf(data)), ticker);
  },
};

function animate(
  parts: ReturnType<typeof drawChibi>,
  ticker: Ticker,
): AvatarInstance {
  let speaking = false;
  let reduced = false;
  let time = 0;
  let nextBlink = MOTION.blink.min;
  const update = (t: Ticker) => {
    time += t.deltaMS;
    if (reduced) {
      parts.body.scale.set(1);
      parts.head.y = 0;
      parts.eyes.scale.y = 1;
      return;
    }
    const breath =
      Math.sin((time / MOTION.breathe.period) * Math.PI * 2) *
      MOTION.breathe.amount;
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
    parts.eyes.scale.y = time >= nextBlink ? 0.12 : 1;
  };
  ticker.add(update);
  return {
    view: parts.view,
    width: RIG.width,
    height: RIG.height,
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
