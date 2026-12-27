import { Container, type Ticker } from "pixi.js";
import type { FaceName, Pose, Poseable, PoseLayout } from "../avatar/pose";
import type {
  AvatarAdapter,
  AvatarInstance,
} from "untitled-pixi-live2d-engine/avatar";
import type { ModelPackage } from "untitled-pixi-live2d-engine/import";
import { drawChibi, RIG, type ChibiParts } from "./draw";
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
    // The backstage drives faces through Pose, independently of model choices.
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
    return animate(await chibiLookOf(data), ticker);
  },
};

type Drawing = "stand" | "sit" | "lie";

/** Two opposite steps. The parent already rocks and lifts the whole figure.
 * Extend only the weight-bearing leg, leaving the lift from a hop intact. */
function step(parts: ChibiParts, look: ChibiLook, height: number, pose?: Pose) {
  const bird = look.base === "elizabeth";
  const { feet } = RIG[look.base];
  const swing = Math.sin((pose?.gait ?? 0) * Math.PI * 2) * (pose?.flip ?? 1);
  const tilt = (pose?.lean ?? 0) * (pose?.flip ?? 1);
  for (const [i, foot] of parts.legs.entries()) {
    const side = i === 0 ? -1 : 1;
    const raised = Math.max(0, -swing * side);
    const reach = feet.dx + raised * (bird ? 12 : 9);
    const drop = height * (pose?.stepRise ?? 0) - side * reach * Math.sin(tilt);
    foot.x = RIG.width / 2 + side * reach;
    foot.y = feet.y + (raised ? -raised * (bird ? 6 : 2) : drop);
    foot.rotation = raised ? side * raised * 0.26 : -tilt;
    // The trailing sleeve is behind the robe. A smaller arc keeps its cuff visible.
    parts.arms[i].rotation = swing * (raised ? (bird ? 0.56 : 0.21) : 0.05);
  }
}

function animate(look: ChibiLook, ticker: Ticker): AvatarInstance & Poseable {
  // Keep the same view and floor across changes. Only build a drawing on first use.
  const view = new Container();
  function build(name: Drawing) {
    const parts = drawChibi(look, name);
    if (name === "sit") {
      parts.head.pivot.set(parts.frame.width / 2, 112);
      parts.head.position.copyFrom(parts.head.pivot);
    }
    const bounds = parts.view.getLocalBounds();
    const centre = bounds.x + bounds.width / 2;
    const bottom = bounds.y + bounds.height;
    const layout: PoseLayout = {
      width: bounds.width, height: bounds.height,
      headX: name === "lie" ? parts.eyes.x - centre : 0,
    };
    parts.view.pivot.set(centre, bottom);
    view.addChild(parts.view);
    return { parts, layout, centre, bottom };
  }
  const stand = build("stand");
  stand.parts.view.position.copyFrom(stand.parts.view.pivot);
  const drawings: Partial<Record<Drawing, typeof stand>> = { stand };
  let current = stand;
  let pose: Pose | undefined;
  let face: FaceName = "neutral";
  let speaking = false;
  let reduced = false;
  let time = 0;
  let breathPhase = 0;
  let slow = 0;
  let nextBlink = MOTION.blink.min;

  function select() {
    const target = pose?.pose ?? "stand";
    const name = target === "walk" ? "stand" : target;
    const changed = current !== drawings[name];
    if (changed) {
      current.parts.view.visible = false;
      current = drawings[name] ??= build(name);
      current.parts.view.position.set(stand.centre, stand.bottom);
      current.parts.view.visible = true;
    }
    const { parts } = current;
    face = pose?.face ?? "neutral";
    if (name === "lie" && face !== "sleepy") face = "neutral";
    parts.setFace(face);
    if (name === "stand") {
      step(parts, look, stand.layout.height, !reduced && target === "walk" ? pose : undefined);
    }
    // Reset any stale nod or blink when a cached drawing returns between ticks.
    if (changed) breathe(0);
    if (face !== "neutral" || reduced) parts.eyes.scale.y = 1;
  }

  function breathe(dt: number) {
    const { parts } = current;
    const { head, body, eyes, frame } = parts;
    if (reduced) {
      body.scale.set(1);
      head.position.copyFrom(head.pivot);
      head.rotation = 0;
      eyes.scale.y = 1;
      return;
    }
    time += dt;
    // Keep the phase continuous when going to sleep or waking up.
    slow = Math.max(0, Math.min(1, slow + (face === "sleepy" ? dt : -dt) / 1000));
    breathPhase += dt * Math.PI * 2 / (MOTION.breathe.period * (1 + slow));
    const breath = Math.sin(breathPhase) * MOTION.breathe.amount * (1 + 0.45 * slow);
    body.scale.set(1 - breath / 2, 1 + breath);
    const nod = pose?.nod && pose.pose === "sit"
      ? Math.pow(Math.sin(time * Math.PI / 4000), 6) : 0;
    const speech = Math.abs(Math.sin(time * Math.PI / MOTION.speak.period)) * MOTION.speak.lift;
    // Rotate about the chin. In profile the cheek stays on the floor.
    head.rotation = nod * 0.065;
    head.y = parts.back ? 0 : head.pivot.y + nod * 6
      - (speaking ? speech : breath * frame.height * 0.25);
    if (time >= nextBlink + MOTION.blink.length) {
      nextBlink = time + MOTION.blink.min + Math.random() * (MOTION.blink.max - MOTION.blink.min);
    }
    eyes.scale.y = face === "neutral" && time >= nextBlink ? 0.12 : 1;
  }

  const update = (t: Ticker) => breathe(t.deltaMS);
  ticker.add(update);
  return {
    view,
    width: RIG.width,
    height: RIG.height,
    poses: ["stand", "walk", "sit", "lie"],
    views: ["front"],
    faces: ["neutral", "happy", "surprised", "sleepy", "angry", "serious", "touched", "smug"],
    setPose(value) {
      pose = value;
      select();
      return current.layout;
    },
    setSpeaking(value) {
      speaking = value;
    },
    setReducedMotion(value) {
      reduced = value;
      select();
      breathe(0);
    },
    destroy() {
      ticker.remove(update);
      view.destroy({ children: true });
    },
  };
}
