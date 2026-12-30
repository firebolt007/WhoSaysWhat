import { Container, type Ticker } from "pixi.js";
import type { DrawingName, FaceName, Pose, Poseable, PoseLayout } from "../avatar/pose";
import type {
  AvatarAdapter,
  AvatarInstance,
} from "untitled-pixi-live2d-engine/avatar";
import type { ModelPackage } from "untitled-pixi-live2d-engine/import";
import { STATES, type StateId } from "../image/states";
import { drawStack, RIG } from "./draw";
import { DRAWINGS } from "./drawings";
import type { ChibiDesign, ChibiLook } from "./id";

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

/** The faces a chibi draws: a single figure, and a stack (only asleep or not). */
const FIGURE_FACES: readonly FaceName[] = ["neutral", "happy", "surprised", "sleepy", "angry", "serious", "touched", "smug"];
const STACK_FACES: readonly FaceName[] = ["neutral", "sleepy"];
const facesOf = (look: ChibiDesign) => ("members" in look ? STACK_FACES : FIGURE_FACES);

/** `sleepy` is no picture state, so the chibi names it itself. */
const SLEEPY = { label: "犯困", emoji: "😪" };

/**
 * A chibi's 表情 in the pickers: the face words it draws (BACKSTAGE_BEHAVIOUR
 * §2.8 "Faces"), named and ordered like the picture states of the same id
 * (image/states.ts), then `sleepy`. `neutral` is 默认, so it is not listed.
 */
export function chibiExpressions(look: ChibiDesign): { id: string; label: string; emoji: string }[] {
  const faces = facesOf(look);
  const states = (Object.keys(STATES) as StateId[])
    .filter((id) => faces.includes(id as FaceName))
    .map((id) => ({ id, label: STATES[id].label, emoji: STATES[id].icon }));
  return faces.includes("sleepy") ? [...states, { id: "sleepy", ...SLEEPY }] : states;
}

export function chibiPackage(look: ChibiDesign): ModelPackage {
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
    emotions: chibiExpressions(look),
    motions: [],
    warnings: [],
  };
}

/** The look a chibi package draws (its body design, outfit, colour). */
export async function chibiLookOf(data: ModelPackage): Promise<ChibiDesign> {
  const file = data.files.find((f) => f.path === data.entry);
  if (!file) throw new Error("Q版数据缺失");
  return JSON.parse(await file.blob.text()) as ChibiDesign;
}

export const chibiAdapter: AvatarAdapter = {
  format: CHIBI_KIND,
  extensions: [],
  choices: async (data) => ({
    expressions: chibiExpressions(await chibiLookOf(data)),
    motions: [],
  }),
  async create(data, { ticker }): Promise<AvatarInstance> {
    const look = await chibiLookOf(data);
    return "members" in look ? stack(look.members, ticker) : animate(look, ticker);
  },
};

/** A chosen expression as a face the chibi draws; none (默认) for null. */
function expressionOf(id: string | null, faces: readonly FaceName[]): FaceName | undefined {
  if (id === null) return undefined;
  if (id === "neutral" || !faces.includes(id as FaceName)) throw new Error("Unknown chibi expression");
  return id as FaceName;
}

function animate(look: ChibiLook, ticker: Ticker): AvatarInstance & Poseable {
  // Keep the same view and floor across changes. Only build a drawing on first use.
  const view = new Container();
  function build(name: DrawingName) {
    const drawing = DRAWINGS[name](look);
    const { parts } = drawing;
    const bounds = drawing.bounds ?? parts.view.getLocalBounds();
    const centre = bounds.x + bounds.width / 2;
    const bottom = bounds.y + bounds.height;
    const layout: PoseLayout = {
      width: bounds.width, height: bounds.height,
      headX: parts.back ? parts.eyes.x - centre : 0,
      ...(drawing.desk && { desk: { art: drawing.desk.art, edge: bottom - drawing.desk.edge } }),
    };
    parts.view.pivot.set(centre, bottom);
    view.addChild(parts.view);
    return { ...drawing, layout, centre, bottom };
  }
  const stand = build("stand");
  stand.parts.view.position.copyFrom(stand.parts.view.pivot);
  const drawings: Partial<Record<DrawingName, typeof stand>> = { stand };
  let current = stand;
  let pose: Pose | undefined;
  /** The expression chosen (a line's 表情, a click); none: 默认. */
  let expression: FaceName | undefined;
  let face: FaceName = "neutral";
  let speaking = false;
  let reduced = false;
  let time = 0;
  let breathPhase = 0;
  let slow = 0;
  let nextBlink = MOTION.blink.min;

  function select() {
    const target = pose?.pose ?? "stand";
    const name = pose?.drawing ?? (target === "walk" || target === "side" ? "stand" : target);
    const changed = current !== drawings[name];
    if (changed) {
      current.parts.view.visible = false;
      current = drawings[name] ??= build(name);
      current.parts.view.position.set(stand.centre, stand.bottom);
      current.parts.view.visible = true;
    }
    const { parts } = current;
    // The pose's face wins (the backstage); without one, the expression.
    face = pose?.face ?? expression ?? "neutral";
    if (parts.back && face !== "sleepy") face = "neutral";
    parts.setFace(face);
    current.animate?.(reduced ? undefined : pose, current.layout.height);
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
    poses: look.base === "elizabeth" && (look.outfit === "katsura" || look.outfit === "takasugi")
      ? ["stand", "walk", "sit", "lie", "side"]
      : ["stand", "walk", "sit", "lie"],
    views: ["front"],
    faces: FIGURE_FACES,
    setPose(value) {
      pose = value;
      select();
      return current.layout;
    },
    setExpression(id) {
      expression = expressionOf(id, FIGURE_FACES);
      select();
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

/** A single figure with a fixed prone pose. Each back carries all the weight above it. */
function stack(members: ChibiLook[], ticker: Ticker): AvatarInstance & Poseable {
  if (members.length < 2 || members.length > 3) throw new Error("叠叠乐需要两到三位成员");
  const { view, layers } = drawStack(members);
  const bounds = view.getLocalBounds();
  const { width, height } = bounds;
  const top = layers[layers.length - 1]!;
  const eye = view.toLocal(top.eyes.position, top.head);
  const layout = { width, height, headX: eye.x - bounds.x - width / 2 };
  const contact = layers.map(({ view, body, back, head }) => ({
    y: view.y,
    rise: body.pivot.y - back!.y,
    headY: head.y,
  }));
  let time = 0;
  let reduced = false;
  let speaking = false;
  let asleep = false;
  /** The pose's face (the backstage) and the expression chosen; the pose's wins. */
  let poseFace: FaceName | undefined;
  let expression: FaceName | undefined;
  function show() {
    const sleep = (poseFace ?? expression) === "sleepy";
    if (sleep === asleep) return;
    asleep = sleep;
    for (const layer of layers) layer.setFace(asleep ? "sleepy" : "neutral");
  }
  function breathe(dt: number) {
    time += dt;
    const motion = asleep ? MOTION.sleepy : MOTION.breathe;
    const speech = speaking && !reduced
      ? Math.abs(Math.sin(time * Math.PI / MOTION.speak.period)) * MOTION.speak.lift
      : 0;
    let lift = 0;
    for (const [i, parts] of layers.entries()) {
      const breath = reduced ? 0 : motion.amount * Math.sin(time * 2 * Math.PI / motion.period - i);
      parts.head.y = contact[i]!.headY - speech;
      parts.view.y = contact[i]!.y - lift;
      parts.body.scale.set(1 - breath / 2, 1 + breath);
      lift += contact[i]!.rise * breath;
      parts.eyes.scale.y = !reduced && !asleep && (time + (i + 1) * 1200) % MOTION.blink.max < MOTION.blink.length
        ? 0.12 : 1;
    }
  }
  const update = (t: Ticker) => breathe(t.deltaMS);
  ticker.add(update);
  return {
    view, width, height,
    poses: ["stand"],
    views: ["front"],
    faces: STACK_FACES,
    setPose(pose) {
      poseFace = pose.face;
      show();
      return layout;
    },
    setExpression(id) {
      expression = expressionOf(id, STACK_FACES);
      show();
    },
    setSpeaking(value) {
      speaking = value;
    },
    setReducedMotion(value) {
      reduced = value;
      breathe(0);
    },
    destroy() {
      ticker.remove(update);
      view.destroy({ children: true });
    },
  };
}
