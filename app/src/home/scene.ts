import { Graphics, type Container, type Ticker } from "pixi.js";
import type { Framing } from "../avatar/framing";
import type { AvatarLibrary, AvatarModel } from "../avatar/library";
import { AvatarScene } from "../avatar/scene";
import {
  BACKSTAGE,
  HEAVY_KINDS,
  rotatePool,
  switchLook,
  type IsHeavy,
} from "../backstage";
import { button, element } from "../dom";
import {
  areas,
  avoidAround,
  clearOf,
  dropFigure,
  enterFigure,
  figureScale,
  keepInside,
  lean,
  leaveFigure,
  lift,
  pickReaction,
  pinFigure,
  placeFigure,
  spotFor,
  stepFigure,
  unpinFigure,
  type Area,
  type FigureState,
} from "../figures";
import type { CharacterId } from "../types";

// The backstage scene (CHARACTER_PAGE_V2.md §3). The home page is redrawn
// whole on every change; this keeps one Pixi scene across redraws and is
// re-mounted into the new page each time. Leaving the home page ends the
// visit: models are released and the visit's random choices forgotten.
// Each figure has two layers on the canvas (avatar/scene.ts, free
// placement): the figure (position, depth, shadow), moved here every frame
// by figures.ts, and the model inside it, sized to the figure and replaced
// on a switch. Whole bodies roam the floor; half bodies keep behind the
// obstacle that hides their cut (a plain strip until the veranda, step 8a).
// Over the visit, figures switch among their checked models and the heavy
// slots rotate (backstage.ts; the card's figure is left alone).
// Over the canvas, each figure has an actor of page elements that follows
// it: an invisible body button (focusable) and a tag above the head with
// the nameplate and 上场, shown on hover or keyboard focus. Figures that
// arrive during the visit walk in from a side; figures that leave (sent on
// stage, unchecked) walk off before they are removed.
// The open card's character comes into view beside the card and stays
// there (others keep clear); a new character drops in. A click on a figure
// gets a reaction: an off-stage line in a bubble, an expression or motion,
// or another checked model. Nothing here is saved.

export interface Figure {
  id: CharacterId;
  name: string;
  color: string;
  model: AvatarModel;
  /** Its checked models, as saved: what it may switch to. */
  models: string[];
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
  /** The nameplate: open the roster at this character's row. */
  plate(id: CharacterId): void;
  /** 上场: the character joins the cast and leaves the veranda. */
  cast(id: CharacterId): void;
  /** The character's off-stage lines (台下台词), for its bubble. */
  lines(id: CharacterId): { ja: string; zh: string }[];
}

/** A figure on the canvas: where it is and how it stands. */
interface Placed {
  state: FigureState;
  framing: Framing;
  scale: number;
  shadow: Graphics;
}

/** A figure's page elements, over the canvas. */
interface Actor {
  root: HTMLElement;
  body: HTMLButtonElement;
  plate: HTMLButtonElement;
  cast: HTMLButtonElement;
  /** The speech bubble while it says a line. */
  bubble?: { element: HTMLElement; timer: number };
}

export class BackstageScene {
  readonly host = element("div", "backstage-layer");
  private readonly actorsLayer = element("div", "backstage-actors");
  /** Lines said backstage, announced to screen readers. */
  private readonly spoken = element("p", "visually-hidden");
  private scene?: AvatarScene;
  private opening?: Promise<AvatarScene>;
  private figures: Figure[] = [];
  /** The model each figure has loaded (or is loading). */
  private loaded = new Map<string, string>();
  private revisions = new Map<string, number>();
  private placed = new Map<string, Placed>();
  private actors = new Map<string, Actor>();
  /** Figures that arrived after the visit began: they walk in. */
  private arriving = new Set<string>();
  private begun = false;
  private queue: Promise<void> = Promise.resolve();
  private obstacle?: Graphics;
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
    this.actorsLayer.append(this.spoken);
  }

  /** Put the scene into this redraw's page. */
  mount(parent: HTMLElement): void {
    parent.prepend(this.host, this.actorsLayer);
    this.scene?.resume();
  }

  /**
   * Show these figures: load new looks one at a time; a figure no longer
   * listed walks off and is then removed.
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
      const placed = this.placed.get(figure.id);
      if (placed?.state.activity === "leave")
        placed.state = {
          ...placed.state,
          activity: "idle",
          elapsed: 0,
          length: 0,
          to: undefined,
        };
      if (this.begun && !this.loaded.has(figure.id))
        this.arriving.add(figure.id);
      if (this.loaded.get(figure.id) !== figure.model.id) this.load(figure);
      this.actorFor(figure);
    }
    if (figures.length) this.begun = true;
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

  /** A new character, dropping in when it first stands. */
  private dropping: string | null = null;

  /** The open card changed: release the old figure, bring the new one over. */
  private repin(pinned: string | null): void {
    const old = this.pinned && this.placed.get(this.pinned);
    if (old && old.state.pinned) old.state = unpinFigure(old.state);
    this.pinned = pinned;
    if (pinned) this.bringIntoView(pinned);
  }
  /** The pinned figure walks to the spot beside the card; others clear it. */
  private bringIntoView(id: string): void {
    const placed = this.placed.get(id);
    if (!placed || ["leave", "gone"].includes(placed.state.activity)) return;
    const stage = this.stage();
    const area = this.areaOf(placed);
    const spot = spotFor(stage, area);
    if (this.reducedMotion.matches)
      // No walking: it is simply there.
      placed.state = {
        ...placed.state,
        ...spot,
        pinned: true,
        activity: "stay",
        to: undefined,
      };
    else if (placed.state.activity !== "drop")
      placed.state = pinFigure(placed.state, spot);
    const avoid = avoidAround(spot, stage);
    for (const [other, figure] of this.placed)
      if (other !== id)
        figure.state = clearOf(figure.state, avoid, this.areaOf(figure), Math.random);
  }
  /** The scene's current size (before the first frame, too). */
  private stage(): { width: number; height: number } {
    return this.scene?.size ?? this.size;
  }
  private areaOf(placed: Placed): Area {
    const zones = areas(this.stage());
    return placed.framing === "half" ? zones.band : zones.floor;
  }

  /** A figure no longer listed: walk off, or go at once if not standing. */
  private leaveScene(id: string): void {
    const placed = this.placed.get(id);
    if (!placed || this.reducedMotion.matches) {
      this.remove(id);
      return;
    }
    // It can no longer be loaded or switched; it only walks off.
    this.loaded.delete(id);
    if (placed.state.activity !== "leave" && placed.state.activity !== "gone")
      placed.state = leaveFigure(placed.state, this.stage());
    this.actors.get(id)?.root.setAttribute("data-leaving", "");
  }

  private remove(id: string): void {
    this.hush(id);
    this.bump(id);
    this.loaded.delete(id);
    this.placed.delete(id);
    this.arriving.delete(id);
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
        if (this.revisions.get(id) !== revision) return;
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
    const scale = figureScale(drawing, stage);
    scene.fit(id, scale);
    const area = framing === "half" ? areas(stage).band : areas(stage).floor;
    const previous = this.placed.get(id);
    let shadow = previous?.shadow;
    if (!shadow || shadow.destroyed) {
      shadow = new Graphics();
      figure.addChildAt(shadow, 0);
    }
    shadow.clear().ellipse(0, 0, (drawing.width * scale) / 2.6, 5).fill({
      color: 0x3a2f4a,
      alpha: framing === "half" ? 0 : 0.16,
    });
    const still = this.reducedMotion.matches;
    let state: FigureState;
    if (previous && previous.framing === framing)
      state = keepInside(previous.state, area);
    else if (previous)
      // A change of framing moves the figure to the other area.
      state = keepInside(
        { ...previous.state, to: undefined, activity: "idle" },
        area,
      );
    else if (this.dropping === id && !still)
      state = dropFigure(spotFor(stage, area), stage);
    else if (this.arriving.has(id) && !still)
      state = enterFigure(area, stage, Math.random);
    else state = placeFigure(area, Math.random);
    if (this.dropping === id) this.dropping = null;
    this.arriving.delete(id);
    this.placed.set(id, { state, framing, scale, shadow });
    // The open card's character comes into view.
    if (id === this.pinned) this.bringIntoView(id);
    this.apply(id);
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
    if (stage.width !== this.size.width || stage.height !== this.size.height)
      this.resize(scene);
    const still = this.reducedMotion.matches;
    // While a card is open, the others keep clear of its figure's spot.
    const pinned = this.pinned ? this.placed.get(this.pinned) : undefined;
    const avoid = pinned?.state.pinned
      ? avoidAround(spotFor(stage, this.areaOf(pinned)), stage)
      : undefined;
    for (const [id, placed] of this.placed) {
      if (!still)
        placed.state = stepFigure(
          placed.state,
          Math.min(ticker.deltaMS, 100),
          this.areaOf(placed),
          Math.random,
          id === this.pinned ? undefined : avoid,
        );
      if (placed.state.activity === "gone") {
        this.remove(id);
        continue;
      }
      this.apply(id);
    }
    this.report(ticker.lastTime);
    this.schedule(ticker.lastTime);
  };

  /** The scene changed size: redraw the obstacle, refit and re-place. */
  private resize(scene: AvatarScene): void {
    this.size = scene.size;
    const zones = areas(this.size);
    this.obstacle ??= scene.stage.addChild(new Graphics());
    this.obstacle
      .clear()
      .rect(
        0,
        zones.obstacle.top,
        this.size.width,
        zones.obstacle.bottom - zones.obstacle.top,
      )
      .fill(0xd9d2e3);
    // Above the half bodies on its line, below everyone on the floor.
    this.obstacle.zIndex = zones.band.top + 1;
    for (const [id, placed] of this.placed) {
      const drawing = scene.drawing(id);
      if (!drawing) continue;
      placed.scale = figureScale(drawing, this.size);
      scene.fit(id, placed.scale);
      // Figures walking in or off may be outside the area for now.
      if (!["walk", "leave", "gone", "drop"].includes(placed.state.activity))
        placed.state = keepInside(
          placed.state,
          placed.framing === "half" ? zones.band : zones.floor,
        );
    }
    // The spot beside the card moved with the scene.
    if (this.pinned && this.placed.get(this.pinned)?.state.pinned)
      this.bringIntoView(this.pinned);
  }

  /** Draw a figure where its state says: canvas layers, then its actor. */
  private apply(id: string): void {
    const placed = this.placed.get(id);
    const figure: Container | undefined = this.scene?.figure(id);
    if (!placed || !figure) return;
    const { state } = placed;
    figure.position.set(state.x, state.y);
    figure.zIndex = state.y;
    const up = lift(state);
    this.scene!.pose(id, { lift: up, facing: state.facing, lean: lean(state) });
    placed.shadow.scale.set(1 - up / 60);
    // The actor covers the drawn figure; its tag sits above the head.
    const actor = this.actors.get(id);
    const drawing = this.scene!.drawing(id);
    if (!actor || !drawing) return;
    const width = drawing.width * placed.scale;
    const height = drawing.height * placed.scale;
    const root = actor.root;
    root.hidden = false;
    root.style.width = `${width}px`;
    root.style.height = `${height}px`;
    root.style.transform = `translate(${state.x - width / 2}px, ${state.y - height - up}px)`;
    root.style.zIndex = String(Math.round(state.y));
  }

  /** A figure's page elements: the body button and the tag above its head. */
  private actorFor(figure: Figure): Actor {
    let actor = this.actors.get(figure.id);
    if (!actor) {
      const root = element("div", "backstage-figure");
      root.hidden = true; // until the figure stands on the canvas
      root.dataset.id = figure.id;
      // The body: a click (or Enter) gets a reaction.
      const body = button("", () => this.react(figure.id), "backstage-body");
      const tag = element("div", "backstage-tag");
      const plate = button("", () => this.actions.plate(figure.id), "backstage-plate");
      const cast = button("上场", () => this.actions.cast(figure.id), "backstage-cast");
      tag.append(plate, cast);
      root.append(body, tag);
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
   * A click on a figure: an off-stage line, an expression or motion its
   * model offers, or another checked model (within the heavy budget).
   */
  private react(id: CharacterId): void {
    const scene = this.scene;
    const placed = this.placed.get(id);
    const figure = this.figures.find((f) => f.id === id);
    if (!scene || !placed || !figure || placed.state.activity === "leave") return;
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
    this.actors.get(id)?.root.setAttribute("data-reaction", reaction);
    const pick = <T>(items: readonly T[]) =>
      items[Math.floor(Math.random() * items.length)]!;
    if (reaction === "line") {
      const lines = this.actions.lines(id).filter((l) => l.ja || l.zh);
      this.say(figure, lines.length ? pick(lines) : { ja: "……", zh: "" });
    } else if (reaction === "expression") {
      const revision = this.revisions.get(id);
      void scene.setState(id, pick(choices!.expressions).id).catch(() => {});
      // A passing expression: back to the default after a moment.
      setTimeout(() => {
        if (this.revisions.get(id) === revision)
          void scene.setState(id, null).catch(() => {});
      }, 3000);
    } else if (reaction === "motion")
      void scene.playMotion(id, pick(choices!.motions).id).catch(() => {});
    else this.change(change, this.scene!.ticker.lastTime);
  }

  /** A speech bubble above the figure, for a while; read out once. */
  private say(figure: Figure, line: { ja: string; zh: string }): void {
    const actor = this.actors.get(figure.id);
    if (!actor) return;
    this.hush(figure.id);
    const bubble = element("div", "backstage-bubble");
    bubble.append(element("span", "backstage-bubble-ja", line.ja || line.zh));
    if (line.ja && line.zh) bubble.append(element("small", "", line.zh));
    actor.root.append(bubble);
    this.scene?.speak(figure.id, true);
    this.spoken.textContent = `${figure.name}：${line.ja || line.zh}`;
    const length = (line.ja || line.zh).length;
    actor.bubble = {
      element: bubble,
      timer: window.setTimeout(
        () => this.hush(figure.id),
        Math.min(8000, 2500 + length * 120),
      ),
    };
  }
  private hush(id: string): void {
    const actor = this.actors.get(id);
    if (!actor?.bubble) return;
    clearTimeout(actor.bubble.timer);
    actor.bubble.element.remove();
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
      actor.root.dataset.framing = placed.framing;
    }
  }

  private state(id: string, state: string): void {
    const actor = this.actors.get(id);
    if (actor) actor.root.dataset.renderState = state;
  }

  /** Rotate the heavy slots and switch a look when they are due. */
  private schedule(now: number): void {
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
