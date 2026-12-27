import { Graphics, Sprite, Texture, type Container, type Ticker } from "pixi.js";
import type { Framing } from "../avatar/framing";
import type { AvatarLibrary, AvatarModel } from "../avatar/library";
import { AvatarScene } from "../avatar/scene";
import { BACKSTAGE, HEAVY_KINDS, nextLook, type IsHeavy } from "../backstage";
import { button, element, iconButton } from "../ui/dom";
import { swallowClick } from "../ui/gestures";
import { lanternRect } from "./scenery";
import {
  MEETING,
  NO_MEETINGS,
  areas,
  avoidAround,
  bumps,
  canMeet,
  chooseMeeting,
  cutAt,
  enterFigure,
  figureScale,
  footprints,
  furniture,
  halfLimit,
  halfScale,
  halfSlots,
  inMeeting,
  marksOf,
  poseOf,
  styleOf,
  placeFigure,
  places,
  placesFor,
  placesOnLine,
  sharedWidth,
  startFigure,
  silent,
  spotFor,
  update,
  type Area,
  type Avoid,
  type Can,
  type FigureEffect,
  type FigureEvent,
  type Voice,
  type FigureState,
  type Body,
  type HalfSlot,
  type Meeter,
  type Meeting,
  type MeetingMemory,
  type Picked,
  type Piece,
} from "../figures";
import type { Pose } from "../avatar/pose";
import { CHIBI_KIND, chibiLookOf } from "../chibi/adapter";
import { Effects } from "./effects";
import { BackgroundView } from "../image/backgrounds";
import { setOf, type BackgroundName, type SymbolName } from "../image/states";
import { SymbolView } from "../image/symbols";
import { joinBreaks } from "../text";
import type { CharacterId } from "../types";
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
// A figure shows its chibi until the switch button on its tag changes its
// model (backstage.ts `nextLook`); nothing changes a model on its own.
// Each figure is a state machine (figures/machine.ts `update`): this file
// turns what happens (time, clicks, the card, the cast) into events, and
// carries out the effects `update` returns. It never changes a figure's state itself.
// Over the canvas, each figure has an actor of page elements that follows
// it: an invisible body button (focusable) and a tag above the head with
// the nameplate, 上场 and the switch (⇄), shown on hover or keyboard focus. Figures that
// arrive during the visit appear in a puff where they will stand; figures
// that leave (sent on stage, hidden) disappear in a puff where they are,
// then are removed (home/effects.ts draws the puff; reduced motion: a short
// fade). The open card's character comes into view beside the card and
// stays there (others keep clear); a new character appears in a puff
// there. A click on a figure gets a reaction from the reaction table
// (figures/reactions.ts). Nothing here is saved.

export interface Figure {
  id: CharacterId;
  name: string;
  color: string;
  model: AvatarModel;
  /** Its character's models, as saved, in the card's order: what its switch button goes through. */
  models: string[];
}

/** What a visit remembers across redraws (backstage.ts decides with it). */
export interface Visit {
  /** The capacity pick, when there are more figures than places. */
  pick?: CharacterId[];
  /** Each figure's current look, as a saved model ID (the switch button's choice). */
  looks: Map<string, string>;
  /**
   * The model last clicked on the open card (saved ID): the figure beside
   * the card shows it while the card is open, then its own look again.
   */
  preview?: { id: string; look: string };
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
  /**
   * The character's off-stage lines (台下台词), for its bubble; in a meeting
   * with `partner`, when the two form a group, the group's lines it says
   * first (guide step 10d).
   */
  lines(id: CharacterId, partner?: CharacterId): { ja: string; zh: string }[];
  /** Whether two characters form a group (groups.ts). */
  grouped(a: CharacterId, b: CharacterId): boolean;
  /** The heart: make two characters a group, saved and listed in the roster. */
  makeGroup(a: CharacterId, b: CharacterId): void;
  /**
   * The figure of the group two characters form (guide step 10e): its id is
   * the group's, its model the group's (a placeholder picture for now).
   * None when they form no group or there is no model for it.
   */
  groupFigure(a: CharacterId, b: CharacterId): Figure | undefined;
}

/** A figure on the canvas: where it is and how it stands. */
interface Placed {
  /** The body layer of the figure's state machine. */
  state: FigureState;
  /** The voice and face layer. */
  voice: Voice;
  framing: Framing;
  scale: number;
  shadow: Graphics;
  /** The chibi's body design (its body style); none for other models. */
  body?: Body;
  /** The last pose drawn (for the test hook). */
  pose?: Pose;
}

/** A stride (two steps) is this share of the figure's drawn width. */
const STRIDE = 0.4;

/**
 * Canvas depths: half bodies under everything; then the furniture (at its
 * foot line) and whole bodies (at their feet), in one order; a carried
 * figure on top.
 */
const DEPTH = { half: -20000, pinned: 90000, carried: 100000 } as const;
const DRAWINGS: Record<Piece["kind"], string> = { screen: screenSvg, table: tableSvg };
/** A drag starts past this many pixels; the lantern's ring reaches this far. */
const DRAG = { threshold: 6, ring: 16 } as const;
/**
 * A meeting's mark (guide step 10d), the heart (two who form no group) or
 * the pink ♡ bubble (group mode), floats `above` px over the higher head:
 * clear of the tag (name, 上场, ⇄) that shows on a figure just put down,
 * as high as a line's bubble.
 */
const MARK = { above: 34 } as const;

/** A meeting going on (guide step 10d), kept by the scene, which sees both figures. */
interface Ongoing {
  /** The two, in the roster's order. */
  pair: [CharacterId, CharacterId];
  /** Group mode: the pink ♡ bubble. */
  group: boolean;
  /** When it ends, on the ticker's clock (ms). */
  until: number;
  /** Above the two: the heart (no group yet), the bubble (group mode), or none. */
  mark?: HTMLElement;
  /** In group mode, the group figure standing in for the two (guide step 10e). */
  figure?: string;
}

/** A figure's page elements, over the canvas. */
interface Actor {
  root: HTMLElement;
  body: HTMLButtonElement;
  plate: HTMLButtonElement;
  cast: HTMLButtonElement;
  /** The tag's switch button (⇄), shown when its character has two models or more. */
  swap: HTMLButtonElement;
  /** The speech bubble while it says a line (until the voice layer hushes it). */
  bubble?: HTMLElement;
}

export class BackstageScene {
  readonly host = element("div", "backstage-layer");
  private readonly actorsLayer = element("div", "backstage-actors");
  /** Lines said backstage, announced to screen readers. */
  private readonly spoken = element("p", "visually-hidden");
  private scene?: AvatarScene;
  private opening?: Promise<AvatarScene>;
  private figures: Figure[] = [];
  /** Puffs and other effects beside the figures (home/effects.ts). */
  private effects?: Effects;
  /**
   * Beside each figure's head the symbol, and behind it the background, of
   * its face (design §2.9), once it has had one.
   */
  private marks = new Map<string, { symbol: SymbolView; background: BackgroundView }>();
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
  /**
   * Figures just put down: by hand for their bumps in the next frame
   * (figures/meeting.ts `bumps`), so one put down beside another meets it.
   */
  private dropped = new Set<string>();
  /** Figures dropped on the lantern: they leave at once, not walking. */
  private floated = new Set<string>();
  /** The lantern's dashed ring while a figure is carried. */
  private readonly lamp = element("div", "lamp-target");
  private size = { width: 0, height: 0 };
  private reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  private disposed = false;
  /** The figure whose card is open. */
  private pinned: string | null = null;
  /** The meetings going on, by pair (in the roster's order). */
  private meetings = new Map<string, Ongoing>();
  /** Who touched whom in the last frame, and the pairs cooling down (figures/meeting.ts). */
  private touches: MeetingMemory = NO_MEETINGS;
  /** The ticker's clock at the last frame (ms), for what happens between frames. */
  private now = 0;
  /**
   * Group figures standing in for their two members in group mode (guide
   * step 10e), by the group's id: not in main's list of figures.
   */
  private groupFigures = new Map<string, Figure>();
  /** Members set aside while their group figure stands in for them: hidden, frozen. */
  private aside = new Set<string>();
  /** Where a group figure appears once loaded, and whom it stands in for. */
  private spawns = new Map<string, { x: number; y: number; pair: [CharacterId, CharacterId] }>();
  private isHeavy: IsHeavy = (owner, id) =>
    HEAVY_KINDS.has(this.library.get(id, owner)?.kind ?? "");
  visit: Visit = { looks: new Map() };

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
    // Group figures are the scene's own, not in main's list.
    for (const id of [...this.loaded.keys()])
      if (!ids.has(id) && !this.groupFigures.has(id)) this.leaveScene(id);
    for (const figure of figures) {
      // A figure called back while it was leaving turns round.
      if (this.placed.has(figure.id)) this.dispatch(figure.id, { type: "recall" });
      if (this.begun && !this.loaded.has(figure.id))
        this.arriving.add(figure.id);
      if (this.loaded.get(figure.id) !== figure.model.id) this.load(figure);
      this.actorFor(figure);
    }
    if (figures.length) this.begun = true;
  }

  /** Leaving the home page: release every model and forget the visit. */
  leave(): void {
    for (const id of new Set([...this.loaded.keys(), ...this.placed.keys()]))
      this.remove(id);
    this.figures = [];
    this.visit = { looks: new Map() };
    this.touches = NO_MEETINGS;
    this.dropped.clear();
    for (const key of [...this.meetings.keys()]) this.endMeeting(key);
    this.groupFigures.clear();
    this.aside.clear();
    this.spawns.clear();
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
      area: this.areaOf(id, placed),
      random: Math.random,
      still: this.reducedMotion.matches,
      avoid,
      footprints: this.footprintsOf(id, placed),
      held: this.held.has(id),
      flourishing: this.flourishingBesides(id),
      places: this.placesOf(id, placed),
    });
    placed.state = next.body;
    placed.voice = next.voice;
    for (const effect of next.effects) this.carryOut(id, effect);
  }
  /**
   * The places a figure may use (guide step 10): the furniture's, without
   * those the other figures hold. A half body, until pictures have their
   * base, only those on the piece it stands behind, along its line (the
   * table's; the screen has none).
   */
  private placesOf(id: string, placed: Placed) {
    const held = [...this.placed]
      .filter(([other]) => other !== id)
      .map(([, figure]) => figure.state.place?.id);
    const all = places(this.stage());
    const half = this.framingOf(id, placed) === "half";
    const slot = half ? this.slotOf(id) : undefined;
    if (half && !slot) return [];
    return placesFor(slot ? placesOnLine(all, slot) : all, held, placed.state.place?.id);
  }
  /** How many other figures are playing a flourish now (one at a time in the room). */
  private flourishingBesides(id: string): number {
    let count = 0;
    for (const [other, placed] of this.placed)
      if (other !== id && placed.state.flourish) count++;
    return count;
  }
  private carryOut(id: string, effect: FigureEffect): void {
    if (typeof effect === "object") this.react(id as CharacterId, effect.react);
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
  private drawMarks(
    id: string,
    figure: Container,
    { symbol, background }: { symbol?: SymbolName; background?: BackgroundName },
    lift: number,
  ): void {
    const placed = this.placed.get(id);
    const drawing = this.scene?.drawing(id);
    let marks = this.marks.get(id);
    if (!marks && !symbol && !background) return;
    if (!marks || marks.symbol.destroyed) {
      marks = { symbol: new SymbolView(), background: new BackgroundView() };
      this.marks.set(id, marks);
    }
    if (!placed || !drawing) return;
    const still = this.reducedMotion.matches;
    // The symbol above the model, the background under everything of the
    // figure's (kept so after a model switch); neither flips or squashes.
    if (figure.children.at(-1) !== marks.symbol) figure.addChild(marks.symbol);
    if (figure.children[0] !== marks.background) figure.addChildAt(marks.background, 0);
    const width = drawing.width * placed.scale;
    const height = drawing.height * placed.scale;
    marks.symbol.still = still;
    marks.symbol.set(symbol ?? null);
    marks.symbol.scale.set((Math.min(width, height) * 0.21) / 100);
    marks.symbol.position.set(placed.state.facing * width * 0.32, -height * 0.92 - lift);
    marks.background.still = still;
    marks.background.set(background ?? null);
    marks.background.size(width, height);
    marks.background.position.set(0, -height / 2);
  }
  /** A puff at a figure's feet, as wide as it is drawn. */
  private puffAt(id: string): void {
    const scene = this.scene;
    const placed = this.placed.get(id);
    const drawing = scene?.drawing(id);
    if (!scene || !placed || !drawing) return;
    this.effects ??= new Effects(scene.stage);
    const width = drawing.width * placed.scale;
    this.effects.puff(placed.state.x, placed.state.y, width * 1.1);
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
      .filter(([id, placed]) => this.framingOf(id, placed) === "half")
      .map(([id]) => id)
      .sort((a, b) => order.indexOf(a) - order.indexOf(b));
  }
  private slotOf(id: string): HalfSlot | undefined {
    const halves = this.halves();
    const i = halves.indexOf(id);
    return i < 0 ? undefined : halfSlots(this.stage(), halves.length)[i];
  }
  /** Where the furniture would hide a whole body's feet (a half body: none). */
  private footprintsOf(id: string, placed: Placed): Area[] {
    return this.framingOf(id, placed) === "half" ? [] : footprints(this.stage());
  }
  /**
   * How a figure stands now: its model's framing, except beside the open
   * card, where a half body stands as a whole body so that the card's model
   * shows in front; once the card closes, it goes back behind the furniture.
   */
  private framingOf(id: string, placed: Placed): Framing {
    return id === this.pinned ? "full" : placed.framing;
  }
  /** A whole body's floor (deeper for a short one), or a half body's line. */
  private areaOf(id: string, placed: Placed): Area {
    const stage = this.stage();
    if (this.framingOf(id, placed) === "half")
      return this.slotOf(id)?.area ?? areas(stage).floor;
    const drawing = this.scene?.drawing(id);
    return areas(stage, drawing ? drawing.height * placed.scale : 0).floor;
  }
  private scaleOf(id: string, placed: Placed): number {
    const drawing = this.scene?.drawing(id);
    if (!drawing) return placed.scale;
    const stage = this.stage();
    return this.framingOf(id, placed) === "half"
      ? halfScale(drawing, stage, this.slotOf(id)?.width ?? halfLimit(stage).width)
      : figureScale(drawing, stage);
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
    this.actors.get(id)?.root.setAttribute("data-leaving", "");
  }

  private remove(id: string): void {
    this.hush(id);
    this.bump(id);
    this.loaded.delete(id);
    this.placed.delete(id);
    this.bodies.delete(id);
    const marks = this.marks.get(id);
    for (const view of marks ? [marks.symbol, marks.background] : [])
      if (!view.destroyed) view.destroy({ children: true });
    this.marks.delete(id);
    this.arriving.delete(id);
    this.held.delete(id);
    this.dropped.delete(id);
    this.aside.delete(id);
    this.groupFigures.delete(id);
    this.spawns.delete(id);
    // Its meeting ends; the other stands.
    for (const [key, { pair }] of this.meetings)
      if (pair.includes(id as CharacterId)) this.endMeeting(key);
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
        if (this.revisions.get(id) !== revision) return;
        await scene.setModel(id, data);
        const body =
          model.kind === CHIBI_KIND ? (await chibiLookOf(data)).base : undefined;
        if (this.revisions.get(id) !== revision) return;
        this.bodies.set(id, body);
        // Stored models and the chibi know their framing; a site model's is
        // drawn in the background, and the figure moves if it is a half body.
        this.stand(scene, id, model.framing ?? "full");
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

  /** Size a newly loaded model and give its figure a place (or keep it). */
  private stand(scene: AvatarScene, id: string, framing: Framing): void {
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
    const placed: Placed = previous
      ? { ...previous, framing, shadow, body }
      : {
          body,
          state: placeFigure(areas(stage).floor, Math.random),
          voice: silent(),
          framing,
          scale: 1,
          shadow,
        };
    this.placed.set(id, placed);
    placed.scale = this.scaleOf(id, placed);
    scene.fit(id, placed.scale);
    this.drawShadow(id, placed);
    const area = this.areaOf(id, placed);
    if (previous) {
      // A model switch keeps the figure; a new framing moves it.
      this.dispatch(id, {
        type: this.framingOf(id, previous) !== this.framingOf(id, placed) ? "reframe" : "resize",
      });
    } else {
      // A new figure: a group figure appears in a puff where its two stood
      // (guide step 10e), and they are set aside meanwhile; another in a
      // puff beside its card (just created) or where it will stand (arrived
      // during the visit), or is simply there, already going about its life
      // (on entering the page).
      const spawn = this.spawns.get(id);
      const appearing = !spawn && (this.dropping === id || this.arriving.has(id));
      const at = (appearing ? placeFigure : startFigure)(
        area,
        Math.random,
        this.footprintsOf(id, placed),
      );
      placed.state = spawn
        ? { ...at, x: spawn.x, y: spawn.y, activity: "together", elapsed: 0, length: 0, to: undefined }
        : this.dropping === id
          ? enterFigure({ ...at, ...spotFor(stage, area), pinned: true }, still)
          : this.arriving.has(id)
            ? enterFigure(at, still)
            : at;
      if (spawn) {
        for (const member of spawn.pair) this.aside.add(member);
        this.spawns.delete(id);
        if (!still) this.puffAt(id);
      }
      if (placed.state.activity === "enter" && !still) this.puffAt(id);
    }
    if (this.dropping === id) this.dropping = null;
    this.arriving.delete(id);
    // The open card's character comes into view.
    if (id === this.pinned) this.bringIntoView(id);
    this.apply(id);
  }

  /**
   * A whole body's shadows: a short contact shadow and a softer one set off
   * to the side. A half body has none (its cut is behind the furniture).
   */
  private drawShadow(id: string, placed: Placed): void {
    const drawing = this.scene?.drawing(id);
    if (!drawing) return;
    const width = drawing.width * placed.scale;
    placed.shadow.clear();
    if (this.framingOf(id, placed) === "half") return;
    placed.shadow
      .ellipse(width * 0.08, 2, width / 2.1, 6)
      .fill({ color: 0x385570, alpha: 0.08 })
      .ellipse(0, 0, width / 2.8, 4)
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
    this.now = ticker.lastTime;
    const stage = scene.size;
    this.layout(scene);
    // While a card is open, the others keep clear of its figure's spot.
    const pinned = this.pinned ? this.placed.get(this.pinned) : undefined;
    const avoid = pinned?.state.pinned
      ? avoidAround(spotFor(stage, this.areaOf(this.pinned!, pinned)), stage)
      : undefined;
    const dt = Math.min(ticker.deltaMS, 100);
    for (const id of [...this.placed.keys()]) {
      this.dispatch(id, { type: "tick", dt }, id === this.pinned ? undefined : avoid);
      // A figure that disappeared is gone (removed by the effect).
      if (this.placed.has(id)) this.apply(id);
      const marks = this.marks.get(id);
      marks?.symbol.update(dt);
      marks?.background.update(dt);
    }
    this.meet(ticker.lastTime);
    this.placeMeetings(ticker.lastTime);
    this.effects?.step(dt);
    this.report(ticker.lastTime);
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
    this.size = stage;
    this.furnish(scene, furniture(stage));
    for (const [id, placed] of this.placed) {
      if (!scene.drawing(id)) continue;
      placed.scale = this.scaleOf(id, placed);
      scene.fit(id, placed.scale);
      this.drawShadow(id, placed);
      this.dispatch(id, { type: "resize" });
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
    const { state } = placed;
    const drawing = this.scene!.drawing(id);
    // A half body stands on the cut its piece hides at this x.
    const slot = this.framingOf(id, placed) === "half" ? this.slotOf(id) : undefined;
    const y =
      slot && drawing
        ? cutAt(slot.piece, state.x, drawing.width * placed.scale)
        : state.y;
    figure.position.set(state.x, y);
    // Set aside while its group figure stands in for it: not drawn.
    figure.visible = !this.aside.has(id);
    const carried = state.activity === "carried";
    // Beside the open card a whole body is drawn on top, so it always shows.
    const front = !slot && !!state.pinned && id === this.pinned;
    figure.zIndex = carried ? DEPTH.carried : front ? DEPTH.pinned : slot ? DEPTH.half + y : y;
    const pose = poseOf(
      state,
      placed.voice,
      {
        stride: (drawing?.width ?? 1) * placed.scale * STRIDE,
        height: (drawing?.height ?? 1) * placed.scale,
        caps: this.scene!.capabilities(id),
        styles: styleOf({ body: placed.body, characterId: id }),
      },
      this.reducedMotion.matches,
    );
    placed.pose = pose;
    this.scene!.pose(id, pose);
    const up = pose.lift;
    placed.shadow.scale.set(1 - up / 60);
    this.drawMarks(id, figure, marksOf(pose.face, placed.voice, setOf(id)), up);
    // The actor covers the drawn figure; its tag sits above the head.
    const actor = this.actors.get(id);
    if (!actor || !drawing) return;
    const width = drawing.width * placed.scale;
    const height = drawing.height * placed.scale;
    const root = actor.root;
    root.hidden = this.aside.has(id);
    root.style.width = `${width}px`;
    root.style.height = `${height}px`;
    root.style.transform = `translate(${state.x - width / 2}px, ${y - height - up}px)`;
    root.style.zIndex = String(
      carried ? DEPTH.carried : front ? DEPTH.pinned : Math.round(slot ? y / 10 : y),
    );
  }

  /** A figure's page elements: the body button and the tag above its head. */
  private actorFor(figure: Figure): Actor {
    let actor = this.actors.get(figure.id);
    if (!actor) {
      const root = element("div", "backstage-figure");
      root.hidden = true; // until the figure stands on the canvas
      root.dataset.id = figure.id;
      // The body: a click (or Enter) gets a reaction (the reaction table).
      const body = button(
        "",
        () =>
          this.dispatch(figure.id, {
            type: "click",
            can: this.canOf(figure.id),
            character: figure.id,
          }),
        "backstage-body",
      );
      const tag = element("div", "backstage-tag");
      const plate = button("", () => this.actions.plate(figure.id), "backstage-plate");
      const cast = button("上场", () => this.actions.cast(figure.id), "backstage-cast");
      // The switch: an icon alone; its name is in its label.
      const swap = iconButton("switch", "", () => this.switchModel(figure.id), "backstage-switch");
      tag.append(plate, cast, swap);
      root.append(body, tag);
      // Under the pointer or holding focus, the figure pauses.
      const hold = (on: boolean) => {
        if (on) {
          // Coming onto it (not yet held): the reaction table's hover rows.
          if (!this.held.has(figure.id))
            this.dispatch(figure.id, {
              type: "hover",
              can: this.canOf(figure.id),
              character: figure.id,
            });
          this.held.add(figure.id);
        } else this.held.delete(figure.id);
      };
      body.addEventListener("pointerdown", (event) =>
        this.press(figure.id, body, event),
      );
      root.addEventListener("pointerenter", () => hold(true));
      root.addEventListener("pointerleave", () => hold(false));
      root.addEventListener("focusin", () => hold(true));
      root.addEventListener("focusout", (event) => {
        if (!root.contains(event.relatedTarget as Node)) hold(false);
      });
      actor = { root, body, plate, cast, swap };
      this.actors.set(figure.id, actor);
      this.actorsLayer.append(root);
    }
    const { root, body, plate, cast, swap } = actor;
    root.removeAttribute("data-leaving");
    root.dataset.name = figure.name;
    root.dataset.modelId = figure.model.id;
    root.dataset.modelKind = figure.model.kind;
    root.style.setProperty("--character", figure.color);
    body.setAttribute("aria-label", figure.name);
    plate.textContent = figure.name;
    // A group figure's nameplate opens the group's card; a group is never cast.
    const group = this.groupFigures.has(figure.id);
    plate.setAttribute(
      "aria-label",
      group ? `打开${figure.name}的小组卡` : `在角色列表里找到${figure.name}`,
    );
    cast.hidden = group;
    cast.setAttribute("aria-label", `请${figure.name}上场`);
    swap.hidden = figure.models.length < 2;
    swap.setAttribute("aria-label", `给${figure.name}换个模型`);
    swap.title = "换个模型";
    return actor;
  }

  /**
   * Dragging a figure (CHARACTER_PAGE_V2 §3, UI_IMPLEMENTATION_V2 "Scene
   * targets"): past a few pixels it is picked up and follows the pointer (a
   * half body only along its line); released, it is put down there, inside
   * its area. While it is carried the lantern shows a dashed ring, amber
   * with 「松开以悬浮」 when the pointer is over it; a release there floats
   * the character. Escape or a cancelled pointer puts it back. The click
   * that ends a drag is dropped, so a drag never counts as a body click.
   */
  private press(id: string, body: HTMLElement, down: PointerEvent): void {
    if (down.button !== 0 || !down.isPrimary) return;
    const start = { x: down.clientX, y: down.clientY };
    let carrying = false;
    let cancelled = false;
    let offset = { x: 0, y: 0 };
    const gesture = new AbortController();
    const options = { signal: gesture.signal };
    const mine = (event: PointerEvent) => event.pointerId === down.pointerId;
    // Set down (put, returned or floated). The click that ends the press
    // is swallowed; after Escape the press goes on until the release.
    const setDown = (how: "put" | "return" | "float") => {
      this.showLamp(false);
      if (!carrying) return;
      carrying = false;
      this.actors.get(id)?.root.removeAttribute("data-carried");
      if (how === "float") this.float(id);
      // Put down: the reaction table's put rows (at a place, its activity).
      this.dispatch(
        id,
        how === "put"
          ? { type: "put", can: this.canOf(id as CharacterId), character: id }
          : { type: "return" },
      );
      // Put down: by hand for its bumps in the next frame.
      if (how === "put") this.dropped.add(id);
    };
    const end = (how: "put" | "return" | "float") => {
      gesture.abort();
      if (carrying || cancelled) swallowClick(body);
      setDown(how);
    };
    document.addEventListener(
      "pointermove",
      (move) => {
        if (!mine(move) || cancelled) return;
        const point = this.toScene(move);
        if (!carrying) {
          if (Math.hypot(move.clientX - start.x, move.clientY - start.y) < DRAG.threshold)
            return;
          // Picked up: carried, and the reaction table's grab rows.
          this.dispatch(id, { type: "grab", can: this.canOf(id as CharacterId), character: id });
          const state = this.placed.get(id)?.state;
          // Only a figure going about its own life can be picked up.
          if (state?.activity !== "carried") return gesture.abort();
          carrying = true;
          const from = this.toScene(start);
          offset = { x: state.x - from.x, y: state.y - from.y };
          this.actors.get(id)?.root.setAttribute("data-carried", "");
          // A group figure does not float yet (guide step 10e): no ring, so
          // a drop on the lantern is a drop like any other.
          this.showLamp(!this.groupFigures.has(id));
        }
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
        if (mine(up)) end(carrying && this.overLamp(up) ? "float" : "put");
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
        if (key.key !== "Escape" || !carrying) return;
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
   * What the model shown can do now, for the reaction table: its
   * own expressions (a picture's: its set's states) and motions. A click
   * never switches the model (the tag's ⇄ button does), and every model
   * shows a face word here (its symbol and background beside it).
   */
  private canOf(id: CharacterId): Can {
    const choices = this.scene?.choices(id);
    const kind = this.figures.find((f) => f.id === id)?.model.kind;
    return {
      expressions: choices?.expressions.map((option) => option.id) ?? [],
      picture: kind === "image",
      motions: !!choices?.motions.length,
      switch: false,
      faces: true,
    };
  }

  /**
   * A reaction (to a click, a grab, a put-down, a hover), as it happened
   * (the "react" effect): the scene's
   * parts are carried out here (a line, an expression, a motion, a switch);
   * its face, hop and activity are already the figure's.
   */
  private react(id: CharacterId, reaction: Picked): void {
    const scene = this.scene;
    // A character's figure, or a group figure (its lines: the group's).
    const figure = this.figures.find((f) => f.id === id) ?? this.groupFigures.get(id);
    if (!scene || !figure) return;
    // For tests: what the click led to.
    this.actors.get(id)?.root.setAttribute("data-reaction", reactionWords(reaction));
    const pick = <T>(items: readonly T[]) =>
      items[Math.floor(Math.random() * items.length)]!;
    if (reaction.line) {
      const lines = this.actions.lines(id, this.partnerOf(id)).filter((l) => l.ja || l.zh);
      this.say(figure, lines.length ? pick(lines) : { ja: "……", zh: "" });
    }
    if (reaction.expression?.length) {
      void scene.setState(id, pick(reaction.expression)).catch(() => {});
      // A passing expression: the face layer resets it after a while (a
      // face word in the same reaction has already set that time).
      if (!reaction.face) this.dispatch(id, { type: "express" });
    }
    if (reaction.motion) {
      const motions = scene.choices(id)?.motions ?? [];
      if (motions.length) void scene.playMotion(id, pick(motions).id).catch(() => {});
    }
    if (reaction.switch) this.switchModel(id);
  }

  /**
   * The tag's switch button: the figure takes the next of its models that
   * can show now (`nextLook`); nothing when none can (its other
   * models heavy, and no heavy slot free).
   */
  private switchModel(id: CharacterId): void {
    const figure = this.figures.find((f) => f.id === id);
    if (!figure || !this.scene) return;
    const shown = this.figures.filter((f) => this.placed.has(f.id));
    // Showing the card's preview: it goes on from there, and the preview ends.
    const preview = this.visit.preview?.id === id ? this.visit.preview.look : undefined;
    const looks = preview ? new Map(this.visit.looks).set(id, preview) : this.visit.looks;
    const next = nextLook(figure, shown, looks, this.isHeavy);
    if (preview && next.size) this.visit.preview = undefined;
    this.change(next);
  }

  /**
   * Meetings (BACKSTAGE_BEHAVIOUR §2.11, guide step 10d): whole bodies whose
   * feet just started touching meet. A half body stays on its line behind
   * the furniture and never bumps (until pictures have a base).
   */
  private meet(now: number): void {
    const stage = this.stage();
    const floor = areas(stage).floor;
    const meeters: Meeter[] = [];
    for (const [id, placed] of this.placed)
      if (this.framingOf(id, placed) !== "half" && !this.aside.has(id))
        meeters.push({
          id,
          x: placed.state.x,
          y: placed.state.y,
          free: canMeet(placed.state, placed.voice),
          // Carried: its touches start once it is put down.
          handled: placed.state.activity === "carried",
          // Just put down: it meets one it touches at once.
          byHand: this.dropped.has(id),
          // Under the pointer or focus: no new touch until it is let be.
          held: this.held.has(id),
        });
    const { pairs, memory } = bumps(
      meeters,
      { width: sharedWidth(stage), depth: floor.bottom - floor.top },
      this.touches,
      now,
    );
    this.touches = memory;
    for (const [a, b] of pairs as [CharacterId, CharacterId][]) {
      const grouped = this.actions.grouped(a, b);
      // By hand always; while wandering only by chance: otherwise they pass
      // by (and cool down, so they do not try again at every brush).
      const byHand = this.dropped.has(a) || this.dropped.has(b);
      const meeting = chooseMeeting({ grouped, byHand }, Math.random);
      if (meeting) this.startMeeting(a, b, meeting, grouped, now);
    }
    // A put-down is by hand for one frame only.
    this.dropped.clear();
  }
  /**
   * A meeting starts: both stand side by side (a sitter gets up first), two
   * who form no group `greet`, a group's members `together`, each with its
   * face, for 5 s, a group's 15 s (`MEETING.lasts`); above them the heart
   * (two who form no group) or, in group mode, the pink ♡ bubble.
   */
  private startMeeting(
    a: CharacterId,
    b: CharacterId,
    meeting: Meeting,
    grouped: boolean,
    now: number,
  ): void {
    const pair = this.inOrder(a, b);
    const key = pair.join("|");
    if (this.meetings.has(key)) return;
    const activity = grouped ? "together" : "greet";
    for (const id of pair) this.dispatch(id, { type: "meet", activity });
    // The faces come in the bump's order.
    [a, b].forEach((id, i) => {
      const face = meeting.faces[i];
      if (face) this.dispatch(id, { type: "express", face });
    });
    const ongoing: Ongoing = {
      pair,
      group: meeting.group,
      until: now + (grouped ? MEETING.lasts.grouped : MEETING.lasts.ungrouped),
    };
    this.meetings.set(key, ongoing);
    if (ongoing.group) this.combine(ongoing);
    this.markMeeting(ongoing, grouped);
  }
  /**
   * A meeting's mark, made anew: the heart for two who form no group (its
   * click makes them one: group mode, for a fresh 15 s), the bubble in group
   * mode, none otherwise. The test hook `data-meeting` says which kind.
   */
  private markMeeting(ongoing: Ongoing, grouped: boolean): void {
    ongoing.mark?.remove();
    ongoing.mark = undefined;
    const [a, b] = ongoing.pair;
    const names = `${this.nameOf(a)}和${this.nameOf(b)}`;
    if (!grouped)
      ongoing.mark = button(
        "♡",
        () => {
          if (this.meetings.get(ongoing.pair.join("|")) !== ongoing) return;
          this.actions.makeGroup(a, b);
          // A group now: from greeting to standing together.
          for (const id of ongoing.pair) this.dispatch(id, { type: "meet", activity: "together" });
          ongoing.group = true;
          ongoing.until = this.now + MEETING.lasts.grouped;
          this.combine(ongoing);
          this.markMeeting(ongoing, true);
        },
        "backstage-heart",
        `让${names}结成小组`,
      );
    // The bubble only without a group figure (no model for it).
    else if (ongoing.group && !ongoing.figure) {
      ongoing.mark = element("div", "backstage-together", "♡");
      ongoing.mark.setAttribute("role", "img");
      ongoing.mark.setAttribute("aria-label", `${names}在一起`);
    }
    if (ongoing.mark) {
      ongoing.mark.style.transform = this.overPair(ongoing.pair) ?? "";
      this.actorsLayer.append(ongoing.mark);
    }
    for (const id of ongoing.pair)
      this.actors.get(id)?.root.setAttribute("data-meeting", ongoing.group ? "group" : "meeting");
  }
  /** The other member of the meeting a figure is in, if it is in one. */
  private partnerOf(id: string): CharacterId | undefined {
    for (const { pair } of this.meetings.values())
      if (pair.includes(id as CharacterId)) return pair[0] === id ? pair[1] : pair[0];
    return undefined;
  }
  /** Two characters in the roster's order (the figures'), as their group is named. */
  private inOrder(a: CharacterId, b: CharacterId): [CharacterId, CharacterId] {
    const order = this.figures.map((figure) => figure.id as string);
    return [a, b].sort((x, y) => order.indexOf(x) - order.indexOf(y)) as [CharacterId, CharacterId];
  }
  private nameOf(id: string): string {
    return this.figures.find((figure) => figure.id === id)?.name ?? "";
  }
  /**
   * Each frame: a meeting ends for both when either member left `together`
   * (carried, pinned beside its card, sent on stage, a click's activity) or
   * is gone, and in group mode when the two no longer form a group (deleted
   * on its card); after its time, one walks away. Meanwhile its mark floats
   * above the two, the bubble hidden while either speaks (the line's bubble
   * takes the spot).
   */
  private placeMeetings(now: number): void {
    for (const [key, ongoing] of this.meetings) {
      const { pair, mark } = ongoing;
      const over = this.overPair(pair);
      const met = pair.every((id) => {
        const state = this.placed.get(id)?.state;
        return !!state && inMeeting(state);
      });
      // In group mode its group figure, once it stands there, must stay in
      // the meeting too. While it is carried the meeting waits, its time
      // too; put down, it ends there, and the two come back at that spot.
      const figure = ongoing.figure ? this.placed.get(ongoing.figure)?.state : undefined;
      if (figure?.activity === "carried") continue;
      const stays = !figure || inMeeting(figure);
      if (!over || !met || !stays || (ongoing.group && !this.actions.grouped(pair[0], pair[1]))) {
        this.endMeeting(key);
        continue;
      }
      if (now >= ongoing.until) {
        this.endMeeting(key, true);
        continue;
      }
      if (!mark) continue;
      mark.style.transform = over;
      if (ongoing.group) {
        const speaking = pair.some((id) => (this.placed.get(id)?.voice.speaking ?? 0) > 0);
        mark.style.visibility = speaking ? "hidden" : "";
      }
    }
  }
  /**
   * A meeting ends: its mark goes, and a group figure splits back into the
   * two. On time, one of the two, at random, walks away, keeping clear of
   * the other's spot, and the other stands (with reduced motion both
   * stand); otherwise each still in it stands.
   */
  private endMeeting(key: string, onTime = false): void {
    const ongoing = this.meetings.get(key);
    if (!ongoing) return;
    this.meetings.delete(key);
    ongoing.mark?.remove();
    this.split(ongoing);
    const { pair } = ongoing;
    const walker =
      onTime && !this.reducedMotion.matches ? pair[Math.random() < 0.5 ? 0 : 1] : undefined;
    for (const id of pair) {
      this.actors.get(id)?.root.removeAttribute("data-meeting");
      const state = this.placed.get(id)?.state;
      if (!state || !inMeeting(state)) continue;
      const other = this.placed.get(pair[0] === id ? pair[1] : pair[0]);
      if (id === walker && other)
        this.dispatch(id, { type: "start", activity: "walk" }, avoidAround(other.state, this.stage()));
      else this.dispatch(id, { type: "start", activity: "idle" });
    }
  }
  /**
   * Group mode with a group figure (guide step 10e): the group's figure is
   * loaded to stand in for the two at their midpoint; once it stands there
   * (`stand`), they are set aside, with a puff. Without a figure for the
   * group (no model), the two stay, under the pink bubble.
   */
  private combine(ongoing: Ongoing): void {
    if (ongoing.figure) return;
    const [a, b] = ongoing.pair;
    const figure = this.actions.groupFigure(a, b);
    const one = this.placed.get(a);
    const two = this.placed.get(b);
    if (!figure || !one || !two || this.placed.has(figure.id) || this.loaded.has(figure.id)) return;
    ongoing.figure = figure.id;
    this.groupFigures.set(figure.id, figure);
    this.spawns.set(figure.id, {
      x: (one.state.x + two.state.x) / 2,
      y: (one.state.y + two.state.y) / 2,
      pair: ongoing.pair,
    });
    this.load(figure);
    this.actorFor(figure);
  }
  /**
   * A group figure goes (in a puff), and its two members come back side by
   * side where it stood (guide step 10e). One still loading is dropped.
   */
  private split(ongoing: Ongoing): void {
    const id = ongoing.figure;
    if (!id) return;
    ongoing.figure = undefined;
    const placed = this.placed.get(id);
    if (placed) {
      const apart = sharedWidth(this.stage()) * 0.4;
      ongoing.pair.forEach((member, i) => {
        const x = placed.state.x + (i === 0 ? -apart : apart);
        this.dispatch(member, { type: "appear", x, y: placed.state.y });
      });
      if (!this.reducedMotion.matches) this.puffAt(id);
    }
    for (const member of ongoing.pair) {
      this.aside.delete(member);
      if (this.placed.has(member)) this.apply(member);
    }
    this.remove(id);
  }
  /**
   * Where a meeting's mark goes: between the two, `MARK.above` px over the
   * higher head with its hop, where its tag would sit. None while either
   * is not drawn.
   */
  private overPair(pair: readonly string[]): string | undefined {
    const [one, two] = pair.map((id) => this.placed.get(id));
    const drawn = pair.map((id) => this.scene?.drawing(id));
    if (!one || !two || !drawn[0] || !drawn[1]) return undefined;
    const top = Math.min(
      one.state.y - drawn[0].height * one.scale - (one.pose?.lift ?? 0),
      two.state.y - drawn[1].height * two.scale - (two.pose?.lift ?? 0),
    );
    const x = (one.state.x + two.state.x) / 2;
    return `translate(${x}px, ${top - MARK.above}px) translate(-50%, -100%)`;
  }

  /** A speech bubble above the figure, until the voice layer hushes it. */
  private say(figure: Figure, line: { ja: string; zh: string }): void {
    const actor = this.actors.get(figure.id);
    if (!actor) return;
    actor.bubble?.remove();
    const bubble = element("div", "backstage-bubble");
    bubble.append(
      element(
        "span",
        "backstage-bubble-ja",
        line.ja ? joinBreaks(line.ja, "ja") : joinBreaks(line.zh, "zh"),
      ),
    );
    if (line.ja && line.zh) bubble.append(element("small", "", joinBreaks(line.zh, "zh")));
    actor.root.append(bubble);
    this.scene?.speak(figure.id, true);
    this.spoken.textContent = `${figure.name}：${line.ja || line.zh}`;
    actor.bubble = bubble;
    this.dispatch(figure.id, { type: "say", text: line.ja || line.zh });
  }
  /** The "hush" effect (or removal): the bubble goes, the avatar stops speaking. */
  private hush(id: string): void {
    const actor = this.actors.get(id);
    if (!actor?.bubble) return;
    actor.bubble.remove();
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
      if (placed.state.place) actor.root.dataset.place = placed.state.place.id;
      else delete actor.root.dataset.place;
      const marks = this.marks.get(id);
      const symbol = marks?.symbol.shown;
      if (symbol) actor.root.dataset.mark = symbol;
      else delete actor.root.dataset.mark;
      const background = marks?.background.shown;
      if (background) actor.root.dataset.background = background;
      else delete actor.root.dataset.background;
      // For tests: the outer layer's squash and lift this frame.
      if (placed.pose) {
        actor.root.dataset.squash = placed.pose.squash.toFixed(3);
        actor.root.dataset.lift = placed.pose.lift.toFixed(1);
        actor.root.dataset.lean = placed.pose.lean.toFixed(3);
      }
      // How it stands now (beside the open card, a half body stands as a whole).
      const framing = this.framingOf(id, placed);
      actor.root.dataset.framing = framing;
      const piece = framing === "half" ? this.slotOf(id)?.piece.kind : undefined;
      if (piece) actor.root.dataset.piece = piece;
      else delete actor.root.dataset.piece;
    }
  }

  private state(id: string, state: string): void {
    const actor = this.actors.get(id);
    if (actor) actor.root.dataset.renderState = state;
  }

  /** New looks: remembered for the visit and loaded through the queue. */
  private change(changes: Map<CharacterId, string>): void {
    for (const [id, look] of changes) {
      this.visit.looks.set(id, look);
      const figure = this.figures.find((f) => f.id === id);
      const model = this.library.get(look, id) ?? this.library.get("chibi", id);
      if (!figure || !model) continue;
      figure.model = model;
      this.load(figure);
      this.actorFor(figure);
    }
  }
}

/**
 * A reaction in words, for the test hook `data-reaction`: its parts
 * in a fixed order, for example "line hop" or "activity:idle face:surprised".
 */
function reactionWords(reaction: Picked): string {
  return [
    reaction.line && "line",
    reaction.expression && "expression",
    reaction.motion && "motion",
    reaction.switch && "switch",
    reaction.face && `face:${reaction.face}`,
    reaction.flourish,
    reaction.activity && `activity:${reaction.activity}`,
  ]
    .filter(Boolean)
    .join(" ");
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
