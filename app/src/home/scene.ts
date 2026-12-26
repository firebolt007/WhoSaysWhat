import { Graphics, Sprite, Texture, type Container, type Ticker } from "pixi.js";
import type { BottomEdge, Framing } from "../avatar/framing";
import type { AvatarLibrary, AvatarModel } from "../avatar/library";
import { AvatarScene } from "../avatar/scene";
import {
  BACKSTAGE,
  HEAVY_KINDS,
  rotatePool,
  switchLook,
  type IsHeavy,
} from "../backstage";
import { button, element, tool } from "../ui/dom";
import { swallowClick } from "../ui/gestures";
import { lanternRect } from "./scenery";
import {
  areas,
  avoidAround,
  cutAt,
  enterFigure,
  figureScale,
  footprints,
  furniture,
  halfLimit,
  halfScale,
  halfSlots,
  markOf,
  poseOf,
  styleOf,
  pickReaction,
  placeFigure,
  silent,
  spotFor,
  update,
  type Area,
  type Avoid,
  type FigureEffect,
  type FigureEvent,
  type Voice,
  type FigureState,
  type Body,
  type HalfSlot,
  type Piece,
} from "../figures";
import type { Pose, PoseLayout } from "../avatar/pose";
import { CHIBI_KIND, chibiLookOf } from "../chibi/adapter";
import { Effects, MarkView } from "./effects";
import { Marshmallow } from "./marshmallow";
import { joinBreaks, lineLanguages } from "../text";
import type { Quote, ReaderQuote } from "../quotes";
import type { CharacterId, Languages } from "../types";
import screenSvg from "./scenery/byobu.svg?raw";
import tableSvg from "./scenery/zataku.svg?raw";

// The backstage scene (CHARACTER_PAGE_V2.md §3). The home page is redrawn
// whole on every change; this keeps one Pixi scene across redraws and is
// re-mounted into the new page each time. Leaving the home page ends the
// visit: models are released and the visit's random choices forgotten.
// Each figure has two layers on the canvas (avatar/scene.ts, free
// placement): the figure (position, depth, shadow), moved here every frame
// by figures/, and the model inside it, sized to the figure and replaced
// on a switch. The furniture (figures/room.ts `PIECES`: the folding screen
// and the low table) is always in the room, drawn in one depth order with
// the whole bodies by foot line; a free walk never ends where a piece
// would hide the feet. Whole bodies roam the floor; half bodies stand
// behind the screen and the table (`halfSlots`), drawn under everything so
// the furniture hides the cut. Figures going about their own life pause
// while hovered, focused or speaking.
// Over the visit, figures switch among their checked models and the heavy
// slots rotate (backstage.ts; the card's figure is left alone).
// Each figure is a state machine (figures/machine.ts `update`): this file
// turns what happens (time, clicks, the card, the cast) into events, and
// carries out the effects `update` returns. It never changes a figure's state itself.
// Over the canvas, each figure has an actor of page elements that follows
// it: an invisible body button (focusable) and a tag above the head with
// the nameplate and 上场, shown on hover or keyboard focus. Figures that
// arrive during the visit appear in a puff where they will stand; figures
// that leave (sent on stage, unchecked) disappear in a puff where they are,
// then are removed (home/effects.ts draws the puff; reduced motion: a short
// fade). The open card's character comes into view beside the card and
// stays there (others keep clear); a new character appears in a puff
// there. A click on a figure
// gets a reaction: an off-stage line in a bubble, an expression or motion,
// or another checked model. Nothing here is saved.

export interface Figure {
  id: CharacterId;
  name: string;
  color: string;
  model: AvatarModel;
  /** Its checked models, as saved: what it may switch to. */
  models: string[];
  /** Images have a base by default, independently of the backstage checks. */
  noBaseModelIds?: readonly string[];
}

/** What a visit remembers across redraws (backstage.ts decides with it). */
export interface Visit {
  /** The capacity pick, when there are more figures than places. */
  pick?: CharacterId[];
  /** Each figure's current look, as a saved model ID. */
  looks: Map<string, string>;
  /** When each figure last got a heavy slot (the scene's clock). */
  turns: Map<string, number>;
}

/** What the figures' controls do (main.ts). */
export interface Actions {
  /** Whether this browser can float a character (the lantern takes drops). */
  canFloat(): boolean;
  /**
   * Float a character in the window, with this model: called straight from
   * the drop, so the window may open. False when it could not.
   */
  float(id: CharacterId, modelId: string): Promise<boolean>;
  /** The nameplate: open the roster at this character's row. */
  plate(id: CharacterId): void;
  /** 上场: the character joins the cast and leaves the veranda. */
  cast(id: CharacterId): void;
  /** One off-stage line, possibly waiting for its episode to load. */
  drawQuote(id: CharacterId): Promise<Quote | undefined>;
  openQuote(quote: ReaderQuote): void;
}

/** A figure on the canvas: where it is and how it stands. */
interface Placed {
  /** The body layer of the figure's state machine. */
  state: FigureState;
  /** The voice and face layer. */
  voice: Voice;
  framing: Framing;
  /** Fitted size including the base, from the top of the frame to the floor. */
  width: number;
  height: number;
  image?: { id: string; edge: BottomEdge | null; base?: Marshmallow };
  shadowX: number;
  shadow: Graphics;
  /** The chibi's body design (its body style); none for other models. */
  body?: Body;
  /** The last pose drawn (for the test hook). */
  pose?: Pose;
}

/** Only pictures need a base to walk. Use the actual base, including after a switch. */
function movementOf({ image }: Placed) {
  const canSpring = !!image?.base;
  return { canWalk: !image || canSpring, canSpring };
}

/** A stride (two steps) is this share of the figure's drawn width. */
const STRIDE = 0.4;

/**
 * Canvas depths: half bodies under everything; then the furniture (at its
 * foot line) and whole bodies (at their feet), in one order; a carried
 * figure on top.
 */
const DEPTH = { half: -20000, carried: 100000 } as const;
const DRAWINGS: Record<Piece["kind"], string> = { screen: screenSvg, table: tableSvg };
/** A drag starts past this many pixels; the lantern's ring reaches this far. */
const DRAG = { threshold: 6, ring: 16 } as const;

interface Bubble {
  node: HTMLElement;
  line: Quote | { ja: string; zh: string; source?: undefined };
}

/** A figure's page elements, over the canvas. */
interface Actor {
  root: HTMLElement;
  body: HTMLButtonElement;
  plate: HTMLButtonElement;
  cast: HTMLButtonElement;
  /** The speech bubble while it says a line (until the voice layer hushes it). */
  bubble?: Bubble;
  /** Only the latest reaction of this actor can open a bubble. */
  pendingQuote?: Promise<Quote | undefined>;
}

export class BackstageScene {
  readonly host = element("div", "backstage-layer");
  private readonly actorsLayer = element("div", "backstage-actors");
  /** Lines said backstage, announced to screen readers. */
  private readonly spoken = element("p", "visually-hidden");
  private languages: Languages = { ja: true, zh: true };
  private scene?: AvatarScene;
  private opening?: Promise<AvatarScene>;
  private figures: Figure[] = [];
  /** Puffs and other effects beside the figures (home/effects.ts). */
  private effects?: Effects;
  /** The mark beside each figure's head, while it has one. */
  private marks = new Map<string, MarkView>();
  /** Each figure's chibi body design, read when its model loads. */
  private bodies = new Map<string, Body | undefined>();
  /** The model each figure has loaded (or is loading). */
  private loaded = new Map<string, string>();
  private revisions = new Map<string, number>();
  private placed = new Map<string, Placed>();
  private actors = new Map<string, Actor>();
  /** Figures that arrived after the visit began: they appear in a puff. */
  private arriving = new Set<string>();
  private begun = false;
  private queue: Promise<void> = Promise.resolve();
  /** The furniture drawn, with the size it was drawn at. */
  private pieces = new Map<Piece["kind"], { sprite: Sprite; drawn: string }>();
  /** What the last layout was for: the scene's size and the half bodies. */
  private laidOut = "";
  /** Figures under the pointer or holding keyboard focus: they pause. */
  private held = new Set<string>();
  private gesture?: { id: string; cancel: () => void };
  /** Figures dropped on the lantern: they leave at once, not walking. */
  private floated = new Set<string>();
  /** The lantern's dashed ring while a figure is carried. */
  private readonly lamp = element("div", "lamp-target");
  private size = { width: 0, height: 0 };
  private reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  private disposed = false;
  /** The figure whose card is open: not switched or rotated. */
  private pinned: string | null = null;
  /** When the next rotation and the next switch are due (the scene's clock). */
  private due?: { rotation: number; switching: number };
  private isHeavy: IsHeavy = (owner, id) =>
    HEAVY_KINDS.has(this.library.get(id, owner)?.kind ?? "");
  visit: Visit = { looks: new Map(), turns: new Map() };

  constructor(
    private library: AvatarLibrary,
    private actions: Actions,
  ) {
    this.actorsLayer.setAttribute("role", "group");
    this.actorsLayer.setAttribute("aria-label", "后台的角色");
    this.spoken.setAttribute("aria-live", "polite");
    this.lamp.hidden = true;
    this.lamp.append(element("span", "", "松开以悬浮"));
    this.actorsLayer.append(this.spoken, this.lamp);
  }

  /** Put the scene into this redraw's page. */
  mount(parent: HTMLElement): void {
    parent.prepend(this.host, this.actorsLayer);
    this.scene?.resume();
  }

  /**
   * Show these figures: load new looks one at a time; a figure no longer
   * listed disappears in a puff and is then removed.
   */
  update(
    figures: Figure[],
    pinned: string | null = null,
    dropping: string | null = null,
  ): void {
    this.figures = figures;
    if (dropping) this.dropping = dropping;
    if (pinned !== this.pinned) this.repin(pinned);
    const ids = new Set<string>(figures.map((f) => f.id));
    for (const id of [...this.loaded.keys()])
      if (!ids.has(id)) this.leaveScene(id);
    for (const figure of figures) {
      // A figure called back while it was leaving turns round.
      if (this.placed.has(figure.id)) this.dispatch(figure.id, { type: "recall" });
      if (this.begun && !this.loaded.has(figure.id))
        this.arriving.add(figure.id);
      if (this.loaded.get(figure.id) !== figure.model.id) this.load(figure);
      else if (figure.model.kind === "image") this.updateBase(figure);
      this.actorFor(figure);
    }
    // Even an empty veranda has opened. Its first later arrival gets a puff.
    this.begun = true;
    // A heavy look given on entering counts as just having had its turn.
    for (const figure of figures) {
      const look = this.visit.looks.get(figure.id);
      if (
        look &&
        this.isHeavy(figure.id, look) &&
        !this.visit.turns.has(figure.id)
      )
        this.visit.turns.set(figure.id, performance.now());
    }
  }

  /** Leaving the home page: release every model and forget the visit. */
  leave(): void {
    for (const id of new Set([...this.loaded.keys(), ...this.placed.keys()]))
      this.remove(id);
    this.figures = [];
    this.visit = { looks: new Map(), turns: new Map() };
    this.due = undefined;
    this.begun = false;
    this.arriving.clear();
    this.effects?.clear();
    delete this.host.dataset.puffs;
    this.scene?.pause();
    this.host.remove();
    this.actorsLayer.remove();
  }

  dispose(): void {
    this.disposed = true;
    this.leave();
    this.scene?.ticker.remove(this.tick);
    this.scene?.dispose();
  }

  /** A new character, appearing beside its card when it first stands. */
  private dropping: string | null = null;

  /** The open card changed: release the old figure, bring the new one over. */
  private repin(pinned: string | null): void {
    if (this.pinned && this.placed.has(this.pinned))
      this.dispatch(this.pinned, { type: "unpin" });
    this.pinned = pinned;
    if (pinned) this.bringIntoView(pinned);
  }
  /** The pinned figure comes to the spot beside the card; others clear it. */
  private bringIntoView(id: string): void {
    const placed = this.placed.get(id);
    if (!placed) return;
    const stage = this.stage();
    const spot = spotFor(stage, this.areaOf(id, placed));
    this.dispatch(id, { type: "pin", spot });
    if (!this.placed.get(id)?.state.pinned) return;
    const avoid = avoidAround(spot, stage);
    for (const other of [...this.placed.keys()])
      if (other !== id) this.dispatch(other, { type: "clear", avoid });
  }

  /**
   * Pass an event to a figure's state machine, keep the new state and carry
   * out its effects. The only place a figure's state changes.
   */
  private dispatch(id: string, event: FigureEvent, avoid?: Avoid): void {
    const placed = this.placed.get(id);
    if (!placed) return;
    const next = update({ body: placed.state, voice: placed.voice }, event, {
      ...movementOf(placed),
      area: this.areaOf(id, placed),
      random: Math.random,
      still: this.reducedMotion.matches,
      avoid,
      footprints: this.footprintsOf(placed),
      held: this.held.has(id),
    });
    placed.state = next.body;
    placed.voice = next.voice;
    for (const effect of next.effects) this.carryOut(id, effect);
  }
  private carryOut(id: string, effect: FigureEffect): void {
    if (effect === "react") this.react(id as CharacterId);
    else if (effect === "hush") this.hush(id);
    else if (effect === "resetFace")
      void this.scene?.setState(id, null).catch(() => {});
    else if (effect === "poof") this.puffAt(id);
    else if (effect === "gone") this.remove(id);
  }
  /**
   * The mark beside a figure's head (design §2.9): beside the model in its
   * figure's container, at the top of the drawing on the side it faces;
   * kept above the model when the model is replaced.
   */
  private drawMark(
    id: string, figure: Container, name: "zzz" | undefined, lift: number, layout?: PoseLayout,
  ): void {
    let mark = this.marks.get(id);
    if (mark && mark.name !== name) {
      mark.destroy();
      this.marks.delete(id);
      mark = undefined;
    }
    const placed = this.placed.get(id);
    if (!name || !placed) return;
    if (!mark || mark.view.destroyed) {
      mark = new MarkView(name);
      this.marks.set(id, mark);
    }
    if (figure.children.at(-1) !== mark.view) figure.addChild(mark.view);
    const { width, height } = layout ?? placed;
    const headX = layout?.headX ?? 0;
    const facing = headX ? Math.sign(headX) : placed.state.facing;
    const size = Math.max(8, placed.width * 0.12);
    mark.view.position.set(headX || facing * width * 0.32, -height - lift - size * 0.3);
    mark.draw(performance.now(), size, facing, this.reducedMotion.matches);
  }
  /** A puff at a figure's feet, as wide as it is drawn. */
  private puffAt(id: string): void {
    const scene = this.scene;
    const placed = this.placed.get(id);
    if (!scene || !placed) return;
    this.effects ??= new Effects(scene.stage);
    this.effects.puff(placed.state.x, placed.state.y, placed.width * 1.1);
    // For tests: how many puffs this visit.
    this.host.dataset.puffs = String(Number(this.host.dataset.puffs ?? 0) + 1);
  }
  /** The scene's current size (before the first frame, too). */
  private stage(): { width: number; height: number } {
    return this.scene?.size ?? this.size;
  }
  /** Half bodies in the visit's order: the first behind the screen, and so on. */
  private halves(): string[] {
    const order = this.figures.map((f) => f.id as string);
    return [...this.placed]
      .filter(([, placed]) => placed.framing === "half")
      .map(([id]) => id)
      .sort((a, b) => order.indexOf(a) - order.indexOf(b));
  }
  private slotOf(id: string): HalfSlot | undefined {
    const halves = this.halves();
    const i = halves.indexOf(id);
    return i < 0 ? undefined : halfSlots(this.stage(), halves.length)[i];
  }
  /** Where the furniture would hide a whole body's feet (a half body: none). */
  private footprintsOf(placed: Placed): Area[] {
    return placed.framing === "half" ? [] : footprints(this.stage());
  }
  /** A whole body's floor (deeper for a short one), or a half body's line. */
  private areaOf(id: string, placed: Placed): Area {
    const stage = this.stage();
    if (placed.framing === "half")
      return this.slotOf(id)?.area ?? areas(stage).floor;
    const floor = areas(stage, placed.height).floor;
    if (!placed.image) return floor;
    // On phones a picture can extend beyond the room's usual side margin.
    const side = Math.min(stage.width / 2, Math.max(floor.left, placed.width / 2));
    return { ...floor, left: side, right: stage.width - side };
  }

  /** A figure no longer listed: disappear in a puff, or go at once if not standing. */
  private leaveScene(id: string): void {
    if (!this.placed.has(id) || this.floated.delete(id)) {
      this.remove(id);
      return;
    }
    // It can no longer be loaded or switched; it only disappears.
    this.loaded.delete(id);
    this.dispatch(id, { type: "exit" });
    const actor = this.actors.get(id);
    if (actor) {
      actor.pendingQuote = undefined;
      actor.root.setAttribute("data-leaving", "");
    }
  }

  private remove(id: string): void {
    if (this.gesture?.id === id) this.gesture.cancel();
    this.hush(id);
    this.bump(id);
    this.loaded.delete(id);
    this.placed.delete(id);
    this.bodies.delete(id);
    this.marks.get(id)?.destroy();
    this.marks.delete(id);
    this.arriving.delete(id);
    this.held.delete(id);
    this.actors.get(id)?.root.remove();
    this.actors.delete(id);
    this.scene?.removeAvatar(id);
  }

  private bump(id: string): number {
    const revision = (this.revisions.get(id) ?? 0) + 1;
    this.revisions.set(id, revision);
    return revision;
  }

  /** Queue a load: one model at a time; the old look stays until it is ready. */
  private load(figure: Figure): void {
    const { id, model } = figure;
    const revision = this.bump(id);
    this.loaded.set(id, model.id);
    this.state(id, "loading");
    this.queue = this.queue.then(async () => {
      if (this.disposed || this.revisions.get(id) !== revision) return;
      try {
        const scene = await this.getScene();
        const data = await this.library.package(model.id);
        const image = model.kind === "image"
          ? { id: model.id, edge: await this.library.bottomEdgeOf(model, data) }
          : undefined;
        const body =
          model.kind === CHIBI_KIND ? (await chibiLookOf(data)).base : undefined;
        if (this.revisions.get(id) !== revision) return;
        await scene.setModel(id, data);
        if (this.revisions.get(id) !== revision) return;
        this.bodies.set(id, body);
        // Only a site's Live2D or PNGTuber might still need to move behind furniture.
        this.stand(scene, id, model.framing ?? "full", image);
        this.state(id, "ready");
        if (!model.framing)
          void this.library.framingOf(model.id).then((framing) => {
            if (framing !== "full" && this.revisions.get(id) === revision)
              this.stand(scene, id, framing);
          });
      } catch (error) {
        if (this.revisions.get(id) !== revision) return;
        this.loaded.delete(id);
        this.state(id, "error");
        console.warn(`后台模型未能加载：${String(error)}`);
      }
    });
  }

  /** A change of base keeps the loaded picture, its expression and its place. */
  private updateBase(figure: Figure): void {
    const { id, model } = figure;
    const placed = this.placed.get(id);
    const image = placed?.image;
    if (!this.scene || !placed || !image?.edge || image.id !== model.id) return;
    if (!syncBase(image, figure)) return;
    this.fit(this.scene, id, placed);
    this.dispatch(id, { type: "resize" });
    this.apply(id);
  }

  /** Size a newly loaded model and give its figure a place (or keep it). */
  private stand(scene: AvatarScene, id: string, framing: Framing, image?: Placed["image"]): void {
    const drawing = scene.drawing(id);
    const figure = scene.figure(id);
    if (!drawing || !figure) return;
    const stage = scene.size;
    const previous = this.placed.get(id);
    let shadow = previous?.shadow;
    if (!shadow || shadow.destroyed) {
      shadow = new Graphics();
      figure.addChildAt(shadow, 0);
    }
    const still = this.reducedMotion.matches;
    const body = this.bodies.get(id);
    // The setting might have changed while the model was loading.
    if (image) syncBase(image, this.figures.find((f) => f.id === id));
    const placed: Placed = previous
      ? { ...previous, framing, shadow, body, image }
      : {
          body,
          image,
          state: placeFigure(areas(stage).floor, Math.random),
          voice: silent(),
          framing,
          width: drawing.width,
          height: drawing.height,
          shadow,
          shadowX: 0,
        };
    this.placed.set(id, placed);
    this.fit(scene, id, placed);
    const area = this.areaOf(id, placed);
    if (previous) {
      // A model switch keeps the figure; a new framing moves it.
      this.dispatch(id, previous.framing !== framing
        ? { type: "reframe" }
        : { type: "resize", modelChanged: true });
    } else {
      // A new figure: it appears in a puff beside its card (just created)
      // or where it will stand (arrived during the visit), or is simply
      // there (on entering the page).
      const at = placeFigure(area, Math.random, this.footprintsOf(placed));
      placed.state =
        this.dropping === id
          ? enterFigure({ ...at, ...spotFor(stage, area), pinned: true }, still)
          : this.arriving.has(id)
            ? enterFigure(at, still)
            : at;
      if (placed.state.activity === "enter" && !still) this.puffAt(id);
    }
    if (this.dropping === id) this.dropping = null;
    this.arriving.delete(id);
    // The open card's character comes into view.
    if (id === this.pinned) this.bringIntoView(id);
    this.apply(id);
  }

  /** Fit the model, its optional base and the contact shadow in scene pixels. */
  private fit(scene: AvatarScene, id: string, placed: Placed): void {
    const drawing = scene.drawing(id);
    if (!drawing) return;
    const stage = scene.size;
    const scale = placed.framing === "half"
      ? halfScale(drawing, stage, this.slotOf(id)?.width ?? halfLimit(stage).width)
      : figureScale(drawing, stage);
    const width = drawing.width * scale;
    const height = drawing.height * scale;
    const { image, shadow } = placed;
    const edge = image?.edge;
    const support = edge && image.base?.fit(edge, width, height, shadow);
    placed.width = support?.width ?? width;
    placed.height = support?.height ?? height * (edge?.bottomY ?? 1);
    placed.shadowX = edge ? (edge.centerX - 0.5) * width : 0;
    scene.fit(id, scale, placed.height, image?.base);
    if (support) return;
    shadow.clear();
    if (placed.framing === "half") return;
    const span = width * (edge?.width ?? 1);
    shadow
      .ellipse(span * 0.08, 2, span / 2.1, 6)
      .fill({ color: 0x385570, alpha: 0.08 })
      .ellipse(0, 0, span / 2.8, 4)
      .fill({ color: 0x3a2f4a, alpha: 0.16 });
  }

  private async getScene(): Promise<AvatarScene> {
    return (
      this.scene ??
      (await (this.opening ??= AvatarScene.create(this.host, {
        // Room for figures still walking off while others arrive.
        capacity: BACKSTAGE.capacity + 4,
        dimListeners: false,
        placement: "free",
      }).then((scene) => {
        if (this.disposed) {
          scene.dispose();
          throw new Error("Backstage disposed");
        }
        this.scene = scene;
        scene.ticker.add(this.tick);
        return scene;
      })))
    );
  }

  /** Every frame: move the figures (unless motion is reduced) and draw them. */
  private tick = (ticker: Ticker): void => {
    const scene = this.scene;
    if (!scene || !this.host.isConnected) return;
    const stage = scene.size;
    this.layout(scene);
    // While a card is open, the others keep clear of its figure's spot.
    const pinned = this.pinned ? this.placed.get(this.pinned) : undefined;
    const avoid = pinned?.state.pinned
      ? avoidAround(spotFor(stage, this.areaOf(this.pinned!, pinned)), stage)
      : undefined;
    const dt = Math.min(ticker.deltaMS, 100);
    for (const id of [...this.placed.keys()]) {
      const bubble = this.actors.get(id)?.bubble;
      const holdSpeech = bubble?.node.matches(":hover, :focus-within");
      this.dispatch(id, { type: "tick", dt, holdSpeech }, id === this.pinned ? undefined : avoid);
      // A figure that disappeared is gone (removed by the effect).
      if (this.placed.has(id)) this.apply(id);
    }
    this.effects?.step(dt);
    this.report(ticker.lastTime);
    this.schedule(ticker.lastTime);
  };

  /**
   * The scene changed size, or half bodies came or went (their slots
   * depend on how many): draw the furniture at its size, then refit and
   * re-place every figure in its area.
   */
  private layout(scene: AvatarScene): void {
    const stage = scene.size;
    const halves = this.halves();
    const key = `${stage.width}x${stage.height}:${halves.join(",")}`;
    if (key === this.laidOut) return;
    this.laidOut = key;
    const previous = this.size;
    this.size = stage;
    this.furnish(scene, furniture(stage));
    for (const [id, placed] of this.placed) {
      if (!scene.drawing(id)) continue;
      this.fit(scene, id, placed);
      const scale = placed.image && previous.width && previous.height
        ? { x: stage.width / previous.width, y: stage.height / previous.height }
        : undefined;
      this.dispatch(id, { type: "resize", scale });
    }
    // The spot beside the card moved with the scene.
    if (this.pinned && this.placed.get(this.pinned)?.state.pinned)
      this.bringIntoView(this.pinned);
  }

  /**
   * Every piece of furniture, drawn from its SVG at its size on screen, at
   * the depth of its foot line: a whole body behind it is under it, one in
   * front over it.
   */
  private furnish(scene: AvatarScene, pieces: Piece[]): void {
    // For tests: each piece's footprint (left top right foot) and depth.
    const round = (n: number) => Math.round(n);
    this.host.dataset.furniture = pieces
      .map((p) =>
        [p.kind, ...[p.left, p.top, p.left + p.width, p.foot, p.foot].map(round)].join(" "),
      )
      .join(";");
    for (const piece of pieces) {
      let drawn = this.pieces.get(piece.kind);
      if (!drawn) {
        const sprite = new Sprite();
        sprite.eventMode = "none";
        scene.stage.addChild(sprite);
        drawn = { sprite, drawn: "" };
        this.pieces.set(piece.kind, drawn);
      }
      const { sprite } = drawn;
      sprite.zIndex = piece.foot;
      sprite.position.set(piece.left, piece.top);
      const size = `${Math.round(piece.width)}x${Math.round(piece.height)}`;
      if (drawn.drawn === size) {
        sprite.width = piece.width;
        sprite.height = piece.height;
        continue;
      }
      drawn.drawn = size;
      const target = drawn;
      void rasterize(DRAWINGS[piece.kind], piece.width, piece.height).then(
        (canvas) => {
          if (target.drawn !== size || sprite.destroyed) return;
          const old = sprite.texture;
          sprite.texture = Texture.from(canvas);
          if (old !== Texture.EMPTY) old.destroy(true);
          sprite.width = piece.width;
          sprite.height = piece.height;
        },
      );
    }
  }

  /** Draw a figure where its state says: canvas layers, then its actor. */
  private apply(id: string): void {
    const placed = this.placed.get(id);
    const figure: Container | undefined = this.scene?.figure(id);
    if (!placed || !figure) return;
    const { state, width, height, image } = placed;
    // A half body stands on the cut its piece hides at this x.
    const slot = placed.framing === "half" ? this.slotOf(id) : undefined;
    const y = slot ? cutAt(slot.piece, state.x, width) : state.y;
    const carried = state.activity === "carried";
    figure.zIndex = carried ? DEPTH.carried : slot ? DEPTH.half + y : y;
    const { canWalk, canSpring } = movementOf(placed);
    const styles = styleOf({ body: canSpring ? "marshmallow" : placed.body, characterId: id });
    const pose = poseOf(
      state,
      placed.voice,
      {
        stride: width * STRIDE,
        height,
        caps: this.scene!.capabilities(id),
        canWalk,
        styles,
      },
      this.reducedMotion.matches,
    );
    placed.pose = pose;
    const back = pose.view === "back";
    const color = back ? this.figures.find(f => f.id === id)?.color : undefined;
    const layout = this.scene!.pose(id, pose, color);
    // Keep room placement and stride tied to the standing size. A long prone
    // drawing can extend past a phone's edge, so shift only its displayed centre.
    const w = layout?.width ?? width;
    const h = layout?.height ?? height;
    const x = layout?.headX
      ? Math.max(w / 2, Math.min(this.stage().width - w / 2, state.x))
      : state.x;
    figure.position.set(x, y);
    if (image?.base) {
      image.base.setSpring(pose.spring, pose.flip);
      image.base.setGait(pose.gait, state.flourish ? 0 : pose.lift);
      const face = pose.face;
      image.base.setFace(
        back ? "back" : face === "closed" ? "sleeping" : face === "surprised" || face === "happy" ? face : "neutral",
      );
    }
    placed.shadow.x = placed.shadowX * pose.flip;
    const up = pose.lift;
    const shadowScale = 1 - up / 60;
    placed.shadow.scale.set(shadowScale * (layout ? w / width : 1), shadowScale);
    this.drawMark(id, figure, markOf(state, placed.voice, { styles }), up, layout);
    // The actor covers the drawn figure; its tag sits above the head.
    const actor = this.actors.get(id);
    if (!actor) return;
    const root = actor.root;
    root.hidden = false;
    const pullable = canSpring && !this.reducedMotion.matches;
    if (root.hasAttribute("data-pullable") !== pullable) {
      root.toggleAttribute("data-pullable", pullable);
      if (pullable) actor.body.setAttribute("aria-description", "拖动立绘可拉伸，拖动棉花糖可移动角色");
      else actor.body.removeAttribute("aria-description");
    }
    root.toggleAttribute("data-pulling", !!state.pullFrom);
    root.style.width = `${w}px`;
    root.style.height = `${h}px`;
    root.style.transform = `translate(${x - w / 2}px, ${y - h - up}px)`;
    const headX = layout?.headX ?? 0;
    root.style.setProperty("--head-offset", `${headX}px`);
    root.style.setProperty("--head-x", `${x + headX}px`);
    root.style.zIndex = String(carried ? DEPTH.carried : Math.round(slot ? y / 10 : y));
  }

  /** A figure's page elements: the body button and the tag above its head. */
  private actorFor(figure: Figure): Actor {
    let actor = this.actors.get(figure.id);
    if (!actor) {
      const root = element("div", "backstage-figure");
      root.hidden = true; // until the figure stands on the canvas
      root.dataset.id = figure.id;
      // The body: a click (or Enter) gets a reaction.
      const body = button(
        "",
        () => this.dispatch(figure.id, { type: "click" }),
        "backstage-body",
      );
      // One focusable button. Its lower strip gives the small base a larger drag target.
      const handle = element("span", "backstage-base");
      handle.setAttribute("aria-hidden", "true");
      body.append(handle);
      const tag = element("div", "backstage-tag");
      const plate = button("", () => this.actions.plate(figure.id), "backstage-plate");
      const cast = button("上场", () => this.actions.cast(figure.id), "backstage-cast");
      tag.append(plate, cast);
      root.append(body, tag);
      // Under the pointer or holding focus, the figure pauses.
      const hold = (on: boolean) =>
        on ? this.held.add(figure.id) : this.held.delete(figure.id);
      body.addEventListener("pointerdown", (event) =>
        this.press(figure.id, body, event, event.target === handle),
      );
      root.addEventListener("pointerenter", () => hold(true));
      root.addEventListener("pointerleave", () => hold(false));
      root.addEventListener("focusin", () => hold(true));
      root.addEventListener("focusout", (event) => {
        if (!root.contains(event.relatedTarget as Node)) hold(false);
      });
      actor = { root, body, plate, cast };
      this.actors.set(figure.id, actor);
      this.actorsLayer.append(root);
    }
    const { root, body, plate, cast } = actor;
    root.removeAttribute("data-leaving");
    root.dataset.name = figure.name;
    root.dataset.modelId = figure.model.id;
    root.dataset.modelKind = figure.model.kind;
    root.style.setProperty("--character", figure.color);
    body.setAttribute("aria-label", figure.name);
    plate.textContent = figure.name;
    plate.setAttribute("aria-label", `在角色列表里找到${figure.name}`);
    cast.setAttribute("aria-label", `请${figure.name}上场`);
    return actor;
  }

  /**
   * Dragging a figure (CHARACTER_PAGE_V2 §3, UI_IMPLEMENTATION_V2 "Scene
   * targets"): the press location selects pulling a picture or carrying
   * the whole figure. Past a few pixels a carried figure follows the pointer (a
   * half body only along its line); released, it is put down there, inside
   * its area. While it is carried the lantern shows a dashed ring, amber
   * with 「松开以悬浮」 when the pointer is over it; a release there floats
   * the character. Escape or a cancelled pointer puts it back. The click
   * that ends a drag is dropped, so a drag never counts as a body click.
   */
  private press(id: string, body: HTMLElement, down: PointerEvent, onBase: boolean): void {
    const placed = this.placed.get(id);
    if (!placed || this.gesture || down.button !== 0 || !down.isPrimary) return;
    const base = !onBase && !this.reducedMotion.matches ? placed.image?.base : undefined;
    const height = placed.height + (base?.imageY ?? 0);
    const start = { x: down.clientX, y: down.clientY };
    let dragging = false;
    let cancelled = false;
    let offset = { x: 0, y: 0 };
    const gesture = new AbortController();
    const options = { signal: gesture.signal };
    const mine = (event: PointerEvent) => event.pointerId === down.pointerId;
    const pull = (event: PointerEvent) => {
      if (this.placed.get(id) !== placed || placed.image?.base !== base) return;
      this.dispatch(id, {
        type: "pull",
        dx: event.clientX - start.x,
        dy: event.clientY - start.y,
        height,
      });
    };
    // Set down (put, returned or floated). The click that ends the press
    // is swallowed; after Escape the press goes on until the release.
    const setDown = (how: "put" | "return" | "float") => {
      if (!dragging) return;
      dragging = false;
      if (base) {
        this.dispatch(id, { type: "release", cancelled: how === "return" });
        return;
      }
      this.showLamp(false);
      this.actors.get(id)?.root.removeAttribute("data-carried");
      if (how === "float") this.float(id);
      this.dispatch(id, { type: how === "put" ? "put" : "return" });
    };
    const end = (how: "put" | "return" | "float") => {
      gesture.abort();
      this.gesture = undefined;
      if (dragging || cancelled) swallowClick(body);
      setDown(how);
    };
    const cancel = () => end("return");
    this.gesture = { id, cancel };
    window.addEventListener("blur", cancel, options);
    body.addEventListener("lostpointercapture", (event) => {
      if (event.target === body && mine(event)) cancel();
    }, options);
    document.addEventListener(
      "pointermove",
      (move) => {
        if (!mine(move) || cancelled) return;
        if (!dragging) {
          if (Math.hypot(move.clientX - start.x, move.clientY - start.y) < DRAG.threshold)
            return;
          if (this.placed.get(id) !== placed || (base && placed.image?.base !== base))
            return cancel();
          if (base) {
            pull(move);
            if (!placed.state.pullFrom) return cancel();
          } else {
            this.dispatch(id, { type: "grab" });
            if (placed.state.activity !== "carried") return cancel();
            const from = this.toScene(start);
            offset = { x: placed.state.x - from.x, y: placed.state.y - from.y };
            this.actors.get(id)?.root.setAttribute("data-carried", "");
            this.showLamp(true);
          }
          dragging = true;
          if (!body.hasPointerCapture(down.pointerId)) body.setPointerCapture(down.pointerId);
        } else if (base && placed.state.pullFrom) {
          pull(move);
        }
        if (base) return;
        const point = this.toScene(move);
        this.dispatch(id, {
          type: "carry",
          x: point.x + offset.x,
          y: point.y + offset.y,
        });
        this.lamp.classList.toggle("ready", this.overLamp(move));
      },
      options,
    );
    document.addEventListener(
      "pointerup",
      (up) => {
        if (!mine(up)) return;
        if (dragging && base && placed.state.pullFrom) pull(up);
        end(dragging && !base && this.overLamp(up) ? "float" : "put");
      },
      options,
    );
    document.addEventListener(
      "pointercancel",
      (cancel) => mine(cancel) && end("return"),
      options,
    );
    document.addEventListener(
      "keydown",
      (key) => {
        if (key.key !== "Escape" || !dragging) return;
        key.preventDefault();
        key.stopImmediatePropagation();
        cancelled = true;
        setDown("return");
      },
      { ...options, capture: true },
    );
  }
  /** A point on screen in the scene's coordinates. */
  private toScene(point: { clientX: number; clientY: number } | { x: number; y: number }) {
    const box = this.host.getBoundingClientRect();
    const x = "clientX" in point ? point.clientX : point.x;
    const y = "clientY" in point ? point.clientY : point.y;
    return { x: x - box.left, y: y - box.top };
  }
  /** The lantern's ring: around the lantern, while a figure is carried. */
  private showLamp(on: boolean): void {
    const rect = on && this.actions.canFloat() ? lanternRect() : undefined;
    this.lamp.hidden = !rect;
    this.lamp.classList.remove("ready");
    if (!rect) return;
    const box = this.host.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) + DRAG.ring * 2;
    Object.assign(this.lamp.style, {
      left: `${rect.left - box.left + rect.width / 2 - size / 2}px`,
      top: `${rect.top - box.top + rect.height / 2 - size / 2}px`,
      width: `${size}px`,
      height: `${size}px`,
    });
  }
  private overLamp(event: PointerEvent): boolean {
    if (this.lamp.hidden) return false;
    const ring = this.lamp.getBoundingClientRect();
    const r = ring.width / 2;
    return (
      Math.hypot(
        event.clientX - (ring.left + r),
        event.clientY - (ring.top + r),
      ) <= r
    );
  }
  /** Dropped on the lantern: float the character with the look it has now. */
  private float(id: string): void {
    const figure = this.figures.find((f) => f.id === id);
    if (!figure) return;
    this.floated.add(id);
    void this.actions.float(figure.id, figure.model.id).then((opened) => {
      if (!opened) this.floated.delete(id);
    });
  }

  /**
   * The "react" effect: what it looks like on the model shown now (a line,
   * an expression or motion it offers, another checked model). Whether a
   * click gets a reaction at all is the state machine's rule.
   */
  private react(id: CharacterId): void {
    const scene = this.scene;
    const figure = this.figures.find((f) => f.id === id);
    const actor = this.actors.get(id);
    if (!scene || !figure || !actor) return;
    actor.pendingQuote = undefined;
    const choices = scene.choices(id);
    const change = switchLook([figure], this.visit.looks, this.isHeavy, {
      random: Math.random,
    });
    const reaction = pickReaction(
      {
        expression: !!choices?.expressions.length,
        motion: !!choices?.motions.length,
        switch: change.size > 0,
      },
      Math.random,
    );
    actor.root.setAttribute("data-reaction", reaction);
    const pick = <T>(items: readonly T[]) =>
      items[Math.floor(Math.random() * items.length)]!;
    if (reaction === "line") {
      const request = this.actions.drawQuote(id);
      actor.pendingQuote = request;
      void request.then((quote) => {
        if (this.actors.get(id)?.pendingQuote !== request) return;
        actor.pendingQuote = undefined;
        this.say(figure, quote ?? { ja: "……", zh: "" });
      });
    } else if (reaction === "expression") {
      void scene.setState(id, pick(choices!.expressions).id).catch(() => {});
      // A passing expression: the face layer resets it after a while.
      this.dispatch(id, { type: "express" });
    } else if (reaction === "motion")
      void scene.playMotion(id, pick(choices!.motions).id).catch(() => {});
    else this.change(change, this.scene!.ticker.lastTime);
  }

  /** Change a visible bubble in place without drawing another line or restarting speech. */
  setLanguages(languages: Languages): void {
    if (this.languages.ja === languages.ja && this.languages.zh === languages.zh) return;
    this.languages = { ...languages };
    for (const figure of this.figures) {
      const bubble = this.actors.get(figure.id)?.bubble;
      if (bubble) this.writeBubble(figure, bubble);
    }
  }

  private writeBubble(figure: Figure, { node, line }: Bubble): string {
    const visible = lineLanguages(line, this.languages);
    const primary = visible.ja && line.ja.trim() ? "ja" : "zh";
    const text = joinBreaks(line[primary], primary);
    const main = element("span", `backstage-bubble-${primary}`, text);
    main.lang = primary === "ja" ? "ja" : "zh-Hans";
    node.replaceChildren(main);
    if (primary === "ja" && visible.zh && line.zh.trim()) {
      const translation = element("small", "backstage-bubble-zh", joinBreaks(line.zh, "zh"));
      translation.lang = "zh-Hans";
      node.append(translation);
    }
    if (line.source === "original" || line.source === "collection") {
      node.append(tool("open", () => this.actions.openQuote(line), "backstage-quote-link",
        line.source === "original" ? `查看原作 · 第 ${line.episode} 集` : "在台词集中查看原句",
      ));
    }
    if (this.spoken.dataset.id === figure.id) this.spoken.textContent = `${figure.name}：${text}`;
    return text;
  }

  /** A speech bubble above the figure, until the voice layer hushes it. */
  private say(figure: Figure, line: Bubble["line"]): void {
    const actor = this.actors.get(figure.id);
    if (!actor) return;
    actor.bubble?.node.remove();
    actor.bubble = { node: element("div", "backstage-bubble"), line };
    this.spoken.dataset.id = figure.id;
    const text = this.writeBubble(figure, actor.bubble);
    actor.root.append(actor.bubble.node);
    this.scene?.speak(figure.id, true);
    this.dispatch(figure.id, { type: "say", text });
  }
  /** The "hush" effect (or removal): the bubble goes, the avatar stops speaking. */
  private hush(id: string): void {
    const actor = this.actors.get(id);
    if (!actor?.bubble) return;
    actor.bubble.node.remove();
    actor.bubble = undefined;
    this.scene?.speak(id, false);
  }

  /** Where each figure is and what it does, on its actor (a few times a second). */
  private reported = 0;
  private report(now: number): void {
    if (now - this.reported < 250) return;
    this.reported = now;
    for (const [id, actor] of this.actors) {
      const placed = this.placed.get(id);
      if (!placed) continue;
      actor.root.dataset.x = String(Math.round(placed.state.x));
      actor.root.dataset.y = String(Math.round(placed.state.y));
      actor.root.dataset.activity = placed.state.activity;
      const mark = this.marks.get(id);
      if (mark) actor.root.dataset.mark = mark.name;
      else delete actor.root.dataset.mark;
      // For tests: the outer layer's squash and lift this frame.
      if (placed.pose) {
        actor.root.dataset.squash = placed.pose.squash.toFixed(3);
        actor.root.dataset.lift = placed.pose.lift.toFixed(1);
        actor.root.dataset.lean = placed.pose.lean.toFixed(3);
      }
      actor.root.dataset.framing = placed.framing;
      const piece = placed.framing === "half" ? this.slotOf(id)?.piece.kind : undefined;
      if (piece) actor.root.dataset.piece = piece;
      else delete actor.root.dataset.piece;
    }
  }

  private state(id: string, state: string): void {
    const actor = this.actors.get(id);
    if (actor) actor.root.dataset.renderState = state;
  }

  /** Rotate the heavy slots and switch a look when they are due. */
  private schedule(now: number): void {
    if (this.gesture) return;
    const between = ([low, high]: readonly [number, number]) =>
      now + low + Math.random() * (high - low);
    this.due ??= {
      rotation: between(BACKSTAGE.rotation),
      switching: between(BACKSTAGE.switching),
    };
    const options = { pinned: this.pinned, random: Math.random };
    const shown = this.figures.filter((f) => this.placed.has(f.id));
    if (now >= this.due.rotation) {
      this.due.rotation = between(BACKSTAGE.rotation);
      this.change(
        rotatePool(shown, this.visit.looks, this.visit.turns, this.isHeavy, options),
        now,
      );
    }
    if (now >= this.due.switching) {
      this.due.switching = between(BACKSTAGE.switching);
      this.change(switchLook(shown, this.visit.looks, this.isHeavy, options), now);
    }
  }

  /** New looks: remembered for the visit and loaded through the queue. */
  private change(changes: Map<CharacterId, string>, now: number): void {
    for (const [id, look] of changes) {
      const before = this.visit.looks.get(id);
      this.visit.looks.set(id, look);
      if (this.isHeavy(id, look) && !(before && this.isHeavy(id, before)))
        this.visit.turns.set(id, now);
      const figure = this.figures.find((f) => f.id === id);
      const model = this.library.get(look, id) ?? this.library.get("chibi", id);
      if (!figure || !model) continue;
      figure.model = model;
      this.load(figure);
      this.actorFor(figure);
    }
  }
}

/** Apply the same preference on first load, automatic model switches and card edits. */
function syncBase(image: NonNullable<Placed["image"]>, figure?: Figure): boolean {
  const enabled = !!image.edge && !figure?.noBaseModelIds?.includes(image.id);
  if (enabled === !!image.base) return false;
  image.base?.destroy();
  image.base = enabled ? new Marshmallow() : undefined;
  return true;
}

/** An SVG drawn at this size (its own aspect stretched), for a texture. */
async function rasterize(
  svg: string,
  width: number,
  height: number,
): Promise<HTMLCanvasElement> {
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(width * ratio));
  const h = Math.max(1, Math.round(height * ratio));
  const sized = svg.replace("<svg ", `<svg width="${w}" height="${h}" `);
  const url = URL.createObjectURL(new Blob([sized], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.drawImage(image, 0, 0, w, h);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}
