import { Graphics, RenderLayer, Sprite, Texture, type Container, type Ticker } from "pixi.js";
import type { BottomEdge, Framing } from "../avatar/framing";
import type { AvatarLibrary, AvatarModel } from "../avatar/library";
import { AvatarScene } from "../avatar/scene";
import {
  BACKSTAGE,
  HEAVY_KINDS,
  nextLook,
  type IsHeavy,
} from "../backstage";
import { button, element, tool, iconButton } from "../ui/dom";
import { swallowClick } from "../ui/gestures";
import { lanternRect } from "./scenery";
import {
  MEETING,
  NO_MEETINGS,
  areas,
  avoidAround,
  depthAt,
  bumps,
  canMeet,
  canFocus,
  chooseMeeting,
  enterFigure,
  figureScale,
  imageScale,
  walkArea,
  furniture,
  focusFloor,
  focusKind,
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
  type WalkArea,
  type Avoid,
  type Can,
  type FigureEffect,
  type FigureEvent,
  type FocusActivity,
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
import type { Pose, PoseLayout } from "../avatar/pose";
import { CHIBI_KIND, chibiLookOf } from "../chibi/adapter";
import { Effects } from "./effects";
import { Marshmallow } from "./marshmallow";
import type { ScriptChoice } from "./script-menu";
import { PLAY, asChibi, sideBySide, type ScriptLine } from "./script-play";
import { chooseFocus, focusDrawings, type FocusMinutes } from "../figures/focus";
import { focusOpenings } from "../figures/focus-notes";
import { Pomodoro } from "./pomodoro";
import { joinBreaks, lineLanguages } from "../text";
import type { Quote, ReaderQuote } from "../quotes";
import type { CharacterId, Languages } from "../types";
import { BackgroundView } from "../image/backgrounds";
import { setOf, type BackgroundName, type SymbolName } from "../image/states";
import { SymbolView } from "../image/symbols";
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
// the whole bodies by ground contact. Whole bodies roam the floor. Half
// bodies share the solid tabletop (halfSlots), which hides the cut.
// Figures going about their own life pause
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
  /** Images have a base by default, independently of the backstage checks. */
  noBaseModelIds?: readonly string[];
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
   * Float a character, or a group figure by its group's id, in the window,
   * with this model: called straight from the drop, so the window may open.
   * False when it could not.
   */
  float(id: CharacterId, modelId: string): Promise<boolean>;
  /** The nameplate: open the roster at this character's row. */
  plate(id: CharacterId): void;
  /** 上场: the character joins the cast and leaves the veranda. */
  cast(id: CharacterId): void;
  /** One off-stage line, possibly waiting for its episode to load. */
  drawQuote(id: CharacterId, partner?: CharacterId): Promise<Quote | undefined>;
  openQuote(quote: ReaderQuote): void;
  /** Whether two characters form a group (groups.ts). */
  grouped(a: CharacterId, b: CharacterId): boolean;
  /** The heart: make two characters a group, saved and listed in the roster. */
  makeGroup(a: CharacterId, b: CharacterId): void;
  /**
   * The figure of the group two characters form (guide step 10e): its id is
   * the group's, its model the group's stacked chibi.
   * None when they form no group or there is no model for it.
   */
  groupFigure(a: CharacterId, b: CharacterId): Figure | undefined;
  /** The scripts a group can play (doc/FEAT_SCRIPT.md), in its card's order; none without lines. */
  playable(group: CharacterId): ScriptChoice[];
  /** Choose one of them from a menu (`openScriptMenu`); returns what closes it. */
  chooseScript(
    anchor: HTMLElement,
    scripts: readonly ScriptChoice[],
    choose: (id: string) => void,
    onClose: () => void,
  ): (() => void) | undefined;
  /** The lines of one of them, once every model in it has been read. */
  script(group: CharacterId, script: string): Promise<ScriptLine[]>;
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
  floor: WalkArea;
  shadowX: number;
  shadow: Graphics;
  /** The chibi's body design (its body style); none for other models. */
  body?: Body;
  /** The last pose drawn (for the test hook). */
  pose?: Pose;
  /** Its props on the tabletop layer now. */
  desk?: Container;
}

/** Only pictures need a base to walk. Use the actual base, including after a switch. */
function movementOf({ image }: Placed) {
  const canSpring = !!image?.base;
  return { canWalk: !image || canSpring, canSpring };
}

function stylesOf(id: string, placed: Placed) {
  const body = placed.image?.base ? "marshmallow" : placed.body;
  return styleOf({ body, characterId: id });
}

/** A stride (two steps) is this share of the figure's drawn width. */
const STRIDE = 0.4;

/**
 * Canvas depths: half bodies under everything; then the furniture (at its
 * foot line) and whole bodies (at their feet), in one order; then the two
 * playing a script; a carried figure on top.
 */
const DEPTH = { half: -20000, playing: 80000, pinned: 90000, carried: 100000 } as const;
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
  /** While the menu of 「播放」 is open: the time the meeting has left (ms), which waits. */
  choosing?: { left: number; close: () => void };
  /** The script the two are playing (`perform`); it ends with the meeting. */
  play?: Performance;
}

/** A script being played (doc/FEAT_SCRIPT.md step 3). */
interface Performance {
  lines: readonly ScriptLine[];
  /** The line said now, or next. */
  at: number;
  said: boolean;
  /** When the next line may start, on the ticker's clock (ms). */
  next: number;
  /** Where the group stood, in shares of the scene. */
  spot: { x: number; y: number };
  /** The models the two had, given back at the end. */
  own: Map<string, AvatarModel>;
}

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
  /** The tag's switch button (⇄), shown when its character has two models or more. */
  swap: HTMLButtonElement;
  /** 「播放」 on a group figure's tag, shown when the group has a script to play. */
  play: HTMLButtonElement;
  /** The speech bubble while it says a line (until the voice layer hushes it). */
  bubble?: Bubble;
  /** Only the latest reaction of this actor can open a bubble. */
  pendingQuote?: Promise<Quote | undefined>;
}

export class BackstageScene {
  readonly pomodoro = new Pomodoro(this);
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
  private furnishings: Piece[] = [];
  /** What a figure at the table has on it (PoseLayout.desk). */
  private tabletop = new RenderLayer();
  private pieces = new Map<Piece["kind"], { sprite: Sprite; drawn: string }>();
  /** What the last layout was for: the scene's size and the half bodies. */
  private laidOut = "";
  /** Figures under the pointer or holding keyboard focus: they pause. */
  private held = new Set<string>();
  private companion?: CharacterId;
  private gesture?: { id: string; cancel: () => void };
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

  /**
   * Put the scene into this redraw's page. The scene starts now, not with
   * its first figure: the furniture is drawn on it, even on an empty
   * veranda (everyone on stage, 「属性关闭」, all hidden).
   */
  mount(parent: HTMLElement): void {
    parent.prepend(this.host, this.actorsLayer);
    this.scene?.resume();
    if (!this.scene)
      void this.getScene()
        .then((scene) => {
          // Left home while it started: wait for the next visit (mount resumes it).
          if (!this.host.isConnected) scene.pause();
        })
        .catch(() => {});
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
    // The two playing a script keep its models through a redraw.
    for (const { play } of this.meetings.values())
      for (const figure of play ? figures : []) {
        if (!play!.own.has(figure.id)) continue;
        play!.own.set(figure.id, figure.model);
        figure.model = this.figures.find((f) => f.id === figure.id)?.model ?? figure.model;
      }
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
      else if (figure.model.kind === "image") this.updateBase(figure);
      this.actorFor(figure);
    }
    // Even an empty veranda has opened. Its first later arrival gets a puff.
    this.begun = true;
  }

  /** Leaving the home page: release every model and forget the visit. */
  leave(): void {
    this.pomodoro.leave();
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

  private canReserve(id: CharacterId, activity: FocusActivity): boolean {
    const placed = this.placed.get(id);
    return !!placed?.body && this.loaded.has(id) && !this.groupFigures.has(id) &&
      !this.aside.has(id) && !this.pinned && !this.companion && !this.gesture &&
      (activity !== "swordtraining" || this.scene?.capabilities(id)?.poses.includes("side") === true) &&
      canFocus(placed.state) &&
      this.placesOf(id, placed, activity).some(place => place.kind === focusKind(activity));
  }

  focusAuthor(id: CharacterId) {
    return this.figures.find(figure => figure.id === id);
  }

  /** Give every eligible companion one chance, regardless of how many places they can use. */
  startPomodoro(minutes: FocusMinutes): boolean {
    if (this.pomodoro.state.status !== "idle") return false;
    const candidates = this.figures.map(({ id }) => ({
      id, activities: focusDrawings(id).filter(activity => this.canReserve(id, activity)),
    })).filter(candidate => candidate.activities.length);
    if (!candidates.length) return false;
    const { id, activities } = candidates[Math.floor(Math.random() * candidates.length)];
    const activity = chooseFocus(minutes, activities, Math.random, id);
    return !!activity && this.pomodoro.start(id, activity, minutes * 60);
  }

  /** Claim one loaded solo chibi. A failed reservation leaves the clock idle. */
  startFocus(id: CharacterId, activity: FocusActivity, sessionId: string): boolean {
    if (!this.canReserve(id, activity)) return false;
    const placed = this.placed.get(id)!;
    for (const [key, { pair }] of this.meetings)
      if (pair.includes(id)) this.endMeeting(key);
    const opening = focusOpenings[activity];
    this.dispatch(id, { type: "focusStart", activity, sessionId, opening });
    if (placed.state.focus?.sessionId !== sessionId) return false;
    this.companion = id;
    this.actorsLayer.inert = true;
    this.held.clear();
    const actor = this.actors.get(id);
    if (actor) actor.pendingQuote = undefined;
    const figure = this.focusAuthor(id);
    if (figure) this.showBubble(figure, { ja: "", zh: opening });
    return true;
  }

  endFocus(sessionId: string): void {
    this.finishFocus(sessionId, "focusEnd");
  }

  interruptFocus(sessionId: string): void {
    this.finishFocus(sessionId, "focusInterrupt");
  }

  private finishFocus(sessionId: string, type: "focusEnd" | "focusInterrupt"): void {
    const id = this.companion;
    if (id && this.placed.get(id)?.state.focus?.sessionId === sessionId)
      this.dispatch(id, { type, sessionId });
  }

  private unlockCompanion(): void {
    this.companion = undefined;
    this.actorsLayer.inert = false;
    this.pomodoro.companionLost();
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
      styles: stylesOf(id, placed),
      area: this.areaOf(id, placed),
      random: Math.random,
      still: this.reducedMotion.matches,
      avoid,
      held: this.held.has(id),
      flourishing: this.flourishingBesides(id),
      places: this.placesOf(id, placed, event.type === "focusStart" ? event.activity : placed.state.focus?.activity),
    });
    placed.state = next.body;
    placed.voice = next.voice;
    if (this.companion === id && !next.body.focus) this.unlockCompanion();
    for (const effect of next.effects) this.carryOut(id, effect);
  }
  /**
   * The places a figure may use (guide step 10): the furniture's, without
   * those the other figures hold. A half body, until pictures have their
   * base, only those on the piece it stands behind, along its line (the
   * table's; the screen has none).
   */
  private placesOf(id: string, placed: Placed, focus?: FocusActivity) {
    const held = [...this.placed]
      .filter(([other]) => other !== id)
      .map(([, figure]) => figure.state.place?.id);
    const all = places(this.stage());
    if (focus && focus !== "letterwriting" && placed.framing !== "half")
      all.push(focusFloor(this.stage(), placed.floor, focus, this.furnishings));
    const half = placed.framing === "half";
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
    layout?: PoseLayout,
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
    const { width, height } = layout ?? placed;
    const headX = layout?.headX ?? 0;
    const facing = headX ? Math.sign(headX) : placed.state.facing;
    const size = Math.min(placed.width, placed.height) * 0.21;

    marks.symbol.still = still;
    marks.symbol.set(symbol ?? null);
    marks.symbol.scale.set(size / 100);
    marks.symbol.position.set(
      headX || facing * width * 0.32,
      -height - lift - size * 0.3,
    );

    marks.background.still = still;
    marks.background.set(background ?? null);
    marks.background.size(width, height);
    marks.background.position.set(0, -height / 2);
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
    return i < 0 ? undefined : halfSlots(this.stage(), halves.length, this.furnishings)[i];
  }
  private areaOf(id: string, placed: Placed): WalkArea {
    return placed.framing === "half" ? this.slotOf(id)?.area ?? placed.floor : placed.floor;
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
    if (this.companion === id) this.unlockCompanion();
    if (this.gesture?.id === id) this.gesture.cancel();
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
        const image = model.kind === "image"
          ? { id: model.id, edge: await this.library.bottomEdgeOf(model, data) }
          : undefined;
        const look = model.kind === CHIBI_KIND ? await chibiLookOf(data) : undefined;
        const body = look && "base" in look ? look.base : undefined;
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
    this.layout(scene);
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
          floor: areas(stage).floor,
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
      const spawn = this.spawns.get(id);
      const at = spawn || this.dropping === id || this.arriving.has(id)
        ? placeFigure(area, Math.random)
        : startFigure(area, Math.random, movementOf(placed));
      placed.state = spawn
        ? { ...at, x: spawn.x, y: spawn.y, activity: "together", length: 0 }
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

  /** Fit the model, its optional base and the contact shadow in scene pixels. */
  private fit(scene: AvatarScene, id: string, placed: Placed): void {
    const drawing = scene.drawing(id);
    if (!drawing) return;
    const stage = scene.size;
    const scale = placed.framing === "half"
      ? halfScale(drawing, stage, this.slotOf(id)?.width ?? halfLimit(stage).width)
      : placed.image
        ? imageScale(drawing, stage, !!placed.image.edge?.half)
        : figureScale(drawing, stage);
    const width = drawing.width * scale;
    const height = drawing.height * scale;
    const { image, shadow } = placed;
    const edge = image?.edge;
    const support = edge && image.base?.fit(edge, width, height, shadow);
    placed.width = support?.width ?? width;
    placed.height = support?.height ?? height * (edge?.bottomY ?? 1);
    placed.shadowX = edge ? (edge.centerX - 0.5) * width : 0;
    const { floor } = areas(stage);
    if (image) {
      // A wide picture may extend beyond the usual side margin on phones.
      floor.left = Math.min(stage.width / 2, Math.max(floor.left, placed.width / 2));
      floor.right = stage.width - floor.left;
    }
    // A picture can face either way. Include its offset from the anchor on both sides.
    const span = width * (edge?.width ?? 1);
    const radius = edge
      ? Math.abs(placed.shadowX) + (support?.baseWidth ?? span) / 2
      : width * (placed.body ? 0.3 : 0.5);
    placed.floor = walkArea(floor, this.furnishings, radius);
    scene.fit(id, scale, placed.height, image?.base);
    if (support) return;
    shadow.clear();
    if (placed.framing === "half") return;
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
    this.now = ticker.lastTime;
    const stage = scene.size;
    this.layout(scene);
    // Keep casual stops clear of the card or the working companion.
    const pinned = this.pinned ? this.placed.get(this.pinned) : undefined;
    const companion = this.companion ? this.placed.get(this.companion)?.state : undefined;
    const avoid = pinned?.state.pinned
      ? avoidAround(spotFor(stage, this.areaOf(this.pinned!, pinned)), stage)
      : companion ? avoidAround(companion.waypoints?.at(-1) ?? companion.to ?? companion, stage) : undefined;
    const dt = Math.min(ticker.deltaMS, 100);
    for (const id of [...this.placed.keys()]) {
      const bubble = this.actors.get(id)?.bubble;
      const holdSpeech = bubble?.node.matches(":hover, :focus-within");
      this.dispatch(id, { type: "tick", dt, holdSpeech }, id === this.pinned || id === this.companion ? undefined : avoid);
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
    const previous = this.size;
    this.size = stage;
    this.furnishings = furniture(stage);
    this.furnish(scene, this.furnishings);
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
      if (piece.kind === "table") {
        // Over the table, under whoever stands in front of it (depthAt).
        this.tabletop.zIndex = piece.foot + 0.001;
        if (!this.tabletop.parent) scene.stage.addChild(this.tabletop);
      }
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
    const slot = placed.framing === "half" ? this.slotOf(id) : undefined;
    let y = slot?.area.top ?? state.y;
    const carried = state.activity === "carried";
    figure.visible = !this.aside.has(id);
    const front = !slot && state.pinned && id === this.pinned;
    const playing = this.playOf(id);
    figure.zIndex = carried ? DEPTH.carried
      : front ? DEPTH.pinned
      : playing ? DEPTH.playing + y
      : slot ? DEPTH.half + y
      : depthAt(this.furnishings, state, placed.floor.radius);
    const { canWalk, canSpring } = movementOf(placed);
    const styles = stylesOf(id, placed);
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
    // Paper and hands go over the table. The seat's depth stays the same, but
    // sit the drawing where its hands meet the tabletop at any size of room.
    const desk = layout?.desk;
    if (placed.desk !== desk?.art) {
      if (placed.desk) this.tabletop.detach(placed.desk);
      if (desk) this.tabletop.attach(desk.art);
      placed.desk = desk?.art;
    }
    const table = desk && this.furnishings.find(piece => piece.kind === "table");
    if (table) y = table.top + desk.edge;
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
        back ? "back" : face === "sleepy" ? "sleeping" : face === "surprised" || face === "happy" ? face : "neutral",
      );
    }
    placed.shadow.x = placed.shadowX * pose.flip;
    const up = pose.lift;
    const shadowScale = 1 - up / 60;
    placed.shadow.scale.set(shadowScale * (layout ? w / width : 1), shadowScale);
    const marks = marksOf(pose.face, placed.voice, setOf(id));
    // The model's own expression shows: a picture draws its symbol itself,
    // and its background is drawn here.
    if (!pose.face) marks.background = this.scene!.background(id);
    this.drawMarks(id, figure, marks, up, layout);
    // The actor covers the drawn figure; its tag sits above the head.
    const actor = this.actors.get(id);
    if (!actor) return;
    const root = actor.root;
    root.hidden = !figure.visible;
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
    root.style.zIndex = String(Math.round(slot && !carried ? y / 10 : figure.zIndex));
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
        () => {
          // A reaction would put a face over the line's expression.
          if (this.playOf(figure.id)) return;
          this.dispatch(figure.id, {
            type: "click",
            can: this.canOf(figure.id),
            character: figure.id,
          });
        },
        "backstage-body",
      );
      // One focusable button. Its lower strip gives the small base a larger drag target.
      const handle = element("span", "backstage-base");
      handle.setAttribute("aria-hidden", "true");
      body.append(handle);
      const tag = element("div", "backstage-tag");
      const plate = button("", () => this.actions.plate(figure.id), "backstage-plate");
      const cast = button("上场", () => this.actions.cast(figure.id), "backstage-cast");
      // The switch: an icon alone; its name is in its label.
      const swap = iconButton("switch", "", () => this.switchModel(figure.id), "backstage-switch");
      const play = iconButton("play", "播放", () => this.pressPlay(figure.id), "backstage-play");
      tag.append(plate, cast, swap, play);
      root.append(body, tag);
      // Under the pointer or holding focus, the figure pauses.
      const hold = (on: boolean) => {
        if (on) {
          // Coming onto it (not yet held): the reaction table's hover rows.
          if (!this.held.has(figure.id) && !this.playOf(figure.id))
            this.dispatch(figure.id, {
              type: "hover",
              can: this.canOf(figure.id),
              character: figure.id,
            });
          this.held.add(figure.id);
          // Its scripts may have been edited since it came.
          this.offerPlay(figure.id);
        } else this.held.delete(figure.id);
      };
      body.addEventListener("pointerdown", (event) =>
        this.press(figure.id, body, event, event.target === handle),
      );
      root.addEventListener("pointerenter", () => hold(true));
      root.addEventListener("pointerleave", () => hold(false));
      root.addEventListener("focusin", () => hold(true));
      root.addEventListener("focusout", (event) => {
        if (!root.contains(event.relatedTarget as Node)) hold(false);
      });
      actor = { root, body, plate, cast, swap, play };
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
    swap.hidden = figure.models.length < 2 || !!this.playOf(figure.id);
    swap.setAttribute("aria-label", `给${figure.name}换个模型`);
    swap.title = "换个模型";
    this.offerPlay(figure.id);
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
    // A quick flick can cross another control before the first move. Capture
    // the active pointer now, but keep the threshold for clicks and pulls.
    if (down.isTrusted) body.setPointerCapture(down.pointerId);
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
    const moveFigure = (move: PointerEvent) => {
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
          this.dispatch(id, { type: "grab", can: this.canOf(id as CharacterId), character: id });
          if (placed.state.activity !== "carried") return cancel();
          const from = this.toScene(start);
          offset = { x: placed.state.x - from.x, y: placed.state.y - from.y };
          this.actors.get(id)?.root.setAttribute("data-carried", "");
          // A group figure floats too, in place of its two (see `float`).
          this.showLamp(true);
        }
        dragging = true;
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
    };
    document.addEventListener("pointermove", moveFigure, options);
    document.addEventListener(
      "pointerup",
      (up) => {
        if (!mine(up)) return;
        // A fast release may be the first event past the drag threshold.
        moveFigure(up);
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
  /**
   * Dropped on the lantern: float the character with the look it has now.
   * A group figure floats in place of its two (guide step 10e): it goes
   * without splitting (`split`), they stay set aside until main no longer
   * lists them (floating), then leave at once; when the window closes,
   * each comes back on its own. A refused window brings the two back
   * where the group stood.
   */
  private float(id: string): void {
    const figure = this.figures.find((f) => f.id === id) ?? this.groupFigures.get(id);
    if (!figure) return;
    const members = [...this.meetings.values()].find((m) => m.figure === id)?.pair ?? [];
    const placed = this.placed.get(id);
    const spot = placed && { x: placed.state.x, y: placed.state.y };
    for (const one of [id, ...members]) this.floated.add(one);
    void this.actions.float(figure.id, figure.model.id).then((opened) => {
      if (opened) return;
      for (const one of [id, ...members]) this.floated.delete(one);
      // Still standing: its meeting splits as usual.
      if (this.placed.has(id)) return;
      const apart = sharedWidth(this.stage()) * 0.4;
      members.forEach((member, i) => {
        if (!this.aside.delete(member)) return;
        if (spot)
          this.dispatch(member, {
            type: "appear",
            x: spot.x + (i === 0 ? -apart : apart),
            y: spot.y,
          });
        if (this.placed.has(member)) this.apply(member);
      });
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
    const actor = this.actors.get(id);
    if (!scene || !figure || !actor) return;
    actor.pendingQuote = undefined;
    // For tests: what the click led to.
    actor.root.setAttribute("data-reaction", reactionWords(reaction));
    const pick = <T>(items: readonly T[]) =>
      items[Math.floor(Math.random() * items.length)]!;
    if (reaction.line) {
      const request = this.actions.drawQuote(id, this.partnerOf(id));
      actor.pendingQuote = request;
      void request.then((quote) => {
        if (this.actors.get(id)?.pendingQuote !== request) return;
        actor.pendingQuote = undefined;
        this.say(figure, quote ?? { ja: "……", zh: "" });
      });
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
      if (placed.framing !== "half" && !this.aside.has(id))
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
      const { pair, mark, play } = ongoing;
      const over = this.overPair(pair);
      const met = pair.every((id) => {
        const state = this.placed.get(id)?.state;
        return !!state && inMeeting(state);
      });
      // In group mode its group figure, once it stands there, must stay in
      // the meeting too. While it is carried the meeting waits, its time
      // too; put down, it ends there, and the two come back at that spot.
      const figure = ongoing.figure ? this.placed.get(ongoing.figure)?.state : undefined;
      if (figure?.activity === "carried") {
        ongoing.choosing?.close();
        continue;
      }
      if (ongoing.choosing) ongoing.until = now + ongoing.choosing.left;
      const stays = !figure || inMeeting(figure);
      if (!over || !met || !stays || (ongoing.group && !this.actions.grouped(pair[0], pair[1]))) {
        this.endMeeting(key);
        continue;
      }
      if (now >= ongoing.until) {
        this.endMeeting(key, true);
        continue;
      }
      if (play) this.perform(ongoing, play, now);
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
    ongoing.choosing?.close();
    ongoing.mark?.remove();
    this.split(ongoing);
    this.endPlay(ongoing);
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
    // Into the floating window (`float`): the group goes at once; its two
    // stay set aside until they leave the veranda.
    if (this.floated.delete(id)) {
      this.remove(id);
      return;
    }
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
  /** The script a figure is playing, as one of the two or as the group waiting to come apart. */
  private playOf(id: string): Performance | undefined {
    for (const { pair, figure, play } of this.meetings.values())
      if (play && (figure === id || pair.includes(id as CharacterId))) return play;
    return undefined;
  }
  /**
   * 「播放」 on a group figure's tag, when the group has a script to play;
   * with several it opens a menu of them.
   * Once pressed it says so until the two come apart: reading a PNGTuber or
   * a Live2D for the first time can take seconds.
   */
  private offerPlay(id: CharacterId): void {
    const actor = this.actors.get(id);
    if (!actor) return;
    const { play, root } = actor;
    const waiting = [...this.meetings.values()].some((m) => m.figure === id && m.until === Infinity);
    const scripts = this.groupFigures.has(id) ? this.actions.playable(id) : [];
    const several = scripts.length > 1 && !waiting;
    root.toggleAttribute("data-preparing", waiting);
    play.hidden = !scripts.length && !waiting;
    play.lastChild!.textContent = waiting ? "准备中…" : "播放";
    play.title = waiting ? "准备中…" : several ? "选择台词集播放" : `播放「${scripts[0]?.name}」`;
    play.setAttribute("aria-label", play.title);
    if (several) play.setAttribute("aria-haspopup", "dialog");
    else play.removeAttribute("aria-haspopup");
  }
  /** 「播放」 pressed: the group's one script starts; of several, one is chosen from a menu. */
  private pressPlay(id: CharacterId): void {
    const ongoing = [...this.meetings.values()].find((m) => m.figure === id);
    const anchor = this.actors.get(id)?.play;
    if (!ongoing || ongoing.until === Infinity || !anchor) return;
    const scripts = this.actions.playable(id);
    if (scripts.length < 2) {
      if (scripts[0]) void this.play(id, scripts[0].id);
      return;
    }
    const close = this.actions.chooseScript(
      anchor,
      scripts,
      (script) => void this.play(id, script),
      () => (ongoing.choosing = undefined),
    );
    if (close) ongoing.choosing = { left: ongoing.until - this.now, close };
  }
  /**
   * 「播放」 on a group figure (doc/FEAT_SCRIPT.md step 3): its meeting waits
   * while the script's models are read, then the two put on the models of
   * their first lines behind the group figure; `perform` does the rest.
   */
  private async play(id: CharacterId, script: string): Promise<void> {
    const ongoing = [...this.meetings.values()].find((m) => m.figure === id);
    if (!ongoing || ongoing.until === Infinity) return;
    ongoing.until = Infinity;
    this.offerPlay(id);
    const lines = (await this.actions.script(id, script).catch(() => [])).filter((line) =>
      ongoing.pair.includes(line.speaker),
    );
    // It split meanwhile (carried, deleted, left).
    const at = this.placed.get(id)?.state;
    if (ongoing.figure !== id || !at) return;
    if (!lines.length) {
      ongoing.until = this.now + MEETING.lasts.grouped;
      this.offerPlay(id);
      return;
    }
    const { width, height } = this.stage();
    const two = this.figures.filter((f) => ongoing.pair.includes(f.id));
    ongoing.play = {
      lines,
      at: 0,
      said: false,
      next: 0,
      spot: { x: at.x / width, y: at.y / height },
      own: new Map(two.map((figure) => [figure.id, figure.model])),
    };
    for (const figure of two) {
      const first = lines.find((line) => line.speaker === figure.id);
      if (first) this.wear(first);
      this.actorFor(figure);
      this.actors.get(figure.id)?.root.setAttribute("data-playing", "");
      // No backstage face from here on: the model's own expression shows.
      this.dispatch(figure.id, { type: "express", lasts: Infinity });
    }
  }
  /**
   * The speaker takes this line's model, or its chibi when the veranda has
   * no heavy slot left. Returns the line as it will be said.
   */
  private wear(line: ScriptLine): ScriptLine {
    const figure = this.figures.find((f) => f.id === line.speaker);
    if (!figure) return line;
    const heavy = (f: { model: AvatarModel }) => HEAVY_KINDS.has(f.model.kind);
    const others = this.figures.filter((f) => f !== figure && this.placed.has(f.id) && heavy(f));
    const worn = heavy(line) && others.length >= BACKSTAGE.heavyBudget ? asChibi(line) : line;
    if (figure.model.id !== worn.model.id) {
      figure.model = worn.model;
      this.load(figure);
      this.actorFor(figure);
    }
    return worn;
  }
  /**
   * Each frame of a script: once the first models are there, the group comes
   * apart and the two stand side by side; then line by line, the speaker
   * puts on the line's model and expression and says it. Who listens keeps
   * the look of their own last line. After the last one the meeting has a
   * little longer (`PLAY.rest`) and ends as others do.
   */
  private perform(ongoing: Ongoing, play: Performance, now: number): void {
    const { pair } = ongoing;
    const loading = () =>
      pair.some((id) => this.actors.get(id)?.root.dataset.renderState === "loading");
    if (ongoing.figure) {
      if (loading()) return;
      this.split(ongoing);
      play.next = now + PLAY.pause;
    }
    this.standToPlay(pair, play);
    const line = play.lines[play.at];
    if (!line || loading()) return;
    if (play.said) {
      if ((this.placed.get(line.speaker)?.voice.speaking ?? 0) > 0) return;
      play.said = false;
      play.next = now + PLAY.pause;
      if (++play.at === play.lines.length) ongoing.until = now + PLAY.rest;
      return;
    }
    if (now < play.next) return;
    const { speaker, stateId, ja, zh } = this.wear(line);
    const figure = this.figures.find((f) => f.id === speaker);
    if (!figure || loading()) return;
    void this.scene?.setState(speaker, stateId).catch(() => {});
    this.say(figure, { ja, zh });
    play.said = true;
  }
  /** Side by side as drawn, whatever their models' sizes now (home/script-play.ts). */
  private standToPlay(pair: readonly [CharacterId, CharacterId], play: Performance): void {
    const [one, two] = pair.map((id) => this.placed.get(id));
    if (!one || !two) return;
    const stage = this.stage();
    const spots = sideBySide(stage, this.furnishings, [one.width, two.width], {
      x: play.spot.x * stage.width,
      y: play.spot.y * stage.height,
    });
    // Once in front of the furniture they stay there, even as smaller models.
    play.spot.y = spots[0].y / stage.height;
    pair.forEach((id, i) => {
      const { state } = this.placed.get(id)!;
      const { x, y } = spots[i]!;
      if (Math.abs(state.x - x) < 0.5 && Math.abs(state.y - y) < 0.5 && state.facing === 1) return;
      this.dispatch(id, { type: "appear", x, y, facing: 1 });
      this.apply(id);
    });
  }
  /** The script is over or was interrupted: the two get their own faces and models back. */
  private endPlay(ongoing: Ongoing): void {
    const { pair, play } = ongoing;
    if (!play) return;
    ongoing.play = undefined;
    for (const id of pair) {
      const figure = this.figures.find((f) => f.id === id);
      const root = this.actors.get(id)?.root;
      const own = play.own.get(id);
      if (figure && own) figure.model = own;
      root?.removeAttribute("data-playing");
      const placed = this.placed.get(id);
      if (!placed) continue;
      void this.scene?.setState(id, null).catch(() => {});
      // A drag's own face may have taken over already.
      if (placed.voice.face === Infinity) this.dispatch(id, { type: "express", lasts: 0 });
      if (!figure || root?.hasAttribute("data-leaving")) continue;
      if (this.loaded.get(id) !== figure.model.id) this.load(figure);
      this.actorFor(figure);
    }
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
      one.state.y - one.height - (one.pose?.lift ?? 0),
      two.state.y - two.height - (two.pose?.lift ?? 0),
    );
    const x = (one.state.x + two.state.x) / 2;
    return `translate(${x}px, ${top - MARK.above}px) translate(-50%, -100%)`;
  }

  /** Change a visible bubble in place without drawing another line or restarting speech. */
  setLanguages(languages: Languages): void {
    if (this.languages.ja === languages.ja && this.languages.zh === languages.zh) return;
    this.languages = { ...languages };
    for (const figure of [...this.figures, ...this.groupFigures.values()]) {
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
    const text = this.showBubble(figure, line);
    if (text !== undefined) this.dispatch(figure.id, { type: "say", text });
  }

  /** Focus starts its own speech clock when the reservation succeeds. */
  private showBubble(figure: Figure, line: Bubble["line"]): string | undefined {
    const actor = this.actors.get(figure.id);
    if (!actor) return;
    actor.bubble?.node.remove();
    actor.bubble = { node: element("div", "backstage-bubble"), line };
    this.spoken.dataset.id = figure.id;
    const text = this.writeBubble(figure, actor.bubble);
    actor.root.append(actor.bubble.node);
    this.scene?.speak(figure.id, true);
    return text;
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
      const framing = placed.framing;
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

/** Apply the same preference on first load, model switches and card edits. */
function syncBase(image: NonNullable<Placed["image"]>, figure?: Figure): boolean {
  const enabled = !!image.edge && !figure?.noBaseModelIds?.includes(image.id);
  if (enabled === !!image.base) return false;
  image.base?.destroy();
  image.base = enabled ? new Marshmallow() : undefined;
  return true;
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
