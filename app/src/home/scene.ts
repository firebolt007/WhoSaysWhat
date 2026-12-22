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
import { element } from "../dom";
import {
  areas,
  figureScale,
  keepInside,
  lean,
  lift,
  placeFigure,
  stepFigure,
  type FigureState,
} from "../figures";
import type { CharacterId } from "../types";

// The backstage scene's canvas (CHARACTER_PAGE_V2.md §3). The home page is
// redrawn whole on every change; this keeps one Pixi scene across redraws
// and is re-mounted into the new page each time. Leaving the home page ends
// the visit: models are released and the visit's random choices forgotten.
// Each figure has two layers (avatar/scene.ts, free placement): the figure
// (position, depth, shadow), moved here every frame by figures.ts, and the
// model inside it, sized to the figure and replaced on a switch. Whole
// bodies roam the floor; half bodies keep behind the obstacle that hides
// their cut (a plain strip until the veranda, step 8a). Over the visit,
// figures switch among their checked models and the heavy slots rotate
// (backstage.ts decides; the card's figure is left alone).

export interface Figure {
  id: CharacterId;
  name: string;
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

/** A figure on the canvas: where it is and how it stands. */
interface Placed {
  state: FigureState;
  framing: Framing;
  scale: number;
  shadow: Graphics;
}

export class BackstageScene {
  readonly host = element("div", "backstage-layer");
  private readonly list = element("ul", "backstage-figures visually-hidden");
  private scene?: AvatarScene;
  private opening?: Promise<AvatarScene>;
  private figures: Figure[] = [];
  /** The model each figure has loaded (or is loading). */
  private loaded = new Map<string, string>();
  private revisions = new Map<string, number>();
  private states = new Map<string, string>();
  private placed = new Map<string, Placed>();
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

  constructor(private library: AvatarLibrary) {
    this.list.setAttribute("aria-label", "后台的角色");
  }

  /** Put the scene into this redraw's page. */
  mount(parent: HTMLElement): void {
    parent.prepend(this.host, this.list);
    this.scene?.resume();
  }

  /** Show these figures: load new looks one at a time, drop the others. */
  update(figures: Figure[], pinned: string | null = null): void {
    this.figures = figures;
    this.pinned = pinned;
    // A heavy look given on entering counts as just having had its turn.
    for (const figure of figures) {
      const look = this.visit.looks.get(figure.id);
      if (look && this.isHeavy(figure.id, look) && !this.visit.turns.has(figure.id))
        this.visit.turns.set(figure.id, performance.now());
    }
    const ids = new Set<string>(figures.map((f) => f.id));
    for (const id of [...this.loaded.keys()])
      if (!ids.has(id)) this.remove(id);
    for (const figure of figures)
      if (this.loaded.get(figure.id) !== figure.model.id) this.load(figure);
    this.drawList();
  }

  /** Leaving the home page: release every model and forget the visit. */
  leave(): void {
    for (const id of [...this.loaded.keys()]) this.remove(id);
    this.figures = [];
    this.visit = { looks: new Map(), turns: new Map() };
    this.due = undefined;
    this.scene?.pause();
    this.host.remove();
    this.list.remove();
  }

  dispose(): void {
    this.disposed = true;
    this.leave();
    this.scene?.ticker.remove(this.tick);
    this.scene?.dispose();
  }

  private remove(id: string): void {
    this.bump(id);
    this.loaded.delete(id);
    this.states.delete(id);
    this.placed.delete(id);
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
    // Width of the drawn figure for its shadow.
    shadow.clear().ellipse(0, 0, (drawing.width * scale) / 2.6, 5).fill({
      color: 0x3a2f4a,
      alpha: framing === "half" ? 0 : 0.16,
    });
    this.placed.set(id, {
      // A switch keeps the place; a change of framing moves to the new area.
      state:
        previous && previous.framing === framing
          ? keepInside(previous.state, area)
          : previous
            ? keepInside({ ...previous.state, to: undefined, activity: "idle" }, area)
            : placeFigure(area, Math.random),
      framing,
      scale,
      shadow,
    });
    this.apply(id);
  }

  private async getScene(): Promise<AvatarScene> {
    return (
      this.scene ??
      (await (this.opening ??= AvatarScene.create(this.host, {
        capacity: BACKSTAGE.capacity,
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
    const zones = areas(stage);
    const still = this.reducedMotion.matches;
    for (const [id, placed] of this.placed) {
      if (!still)
        placed.state = stepFigure(
          placed.state,
          Math.min(ticker.deltaMS, 100),
          placed.framing === "half" ? zones.band : zones.floor,
          Math.random,
        );
      this.apply(id);
    }
    this.report(ticker.lastTime);
    this.schedule(ticker.lastTime);
  };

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
    }
    if (changes.size) this.drawList();
  }

  /** The scene changed size: redraw the obstacle, refit and re-place. */
  private resize(scene: AvatarScene): void {
    this.size = scene.size;
    const zones = areas(this.size);
    this.obstacle ??= scene.stage.addChild(new Graphics());
    this.obstacle
      .clear()
      .rect(0, zones.obstacle.top, this.size.width, zones.obstacle.bottom - zones.obstacle.top)
      .fill(0xd9d2e3);
    // Above the half bodies on its line, below everyone on the floor.
    this.obstacle.zIndex = zones.band.top + 1;
    for (const [id, placed] of this.placed) {
      const drawing = scene.drawing(id);
      if (!drawing) continue;
      placed.scale = figureScale(drawing, this.size);
      scene.fit(id, placed.scale);
      placed.state = keepInside(
        placed.state,
        placed.framing === "half" ? zones.band : zones.floor,
      );
    }
  }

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
  }

  /** A list of who is backstage, for screen readers (and tests). */
  private drawList(): void {
    this.list.replaceChildren(
      ...this.figures.map((figure) => {
        const item = element("li", "backstage-figure", figure.name);
        item.dataset.id = figure.id;
        item.dataset.modelId = figure.model.id;
        item.dataset.modelKind = figure.model.kind;
        item.dataset.renderState = this.states.get(figure.id) ?? "loading";
        return item;
      }),
    );
  }

  /** Where each figure is and what it does, on the list (a few times a second). */
  private reported = 0;
  private report(now: number): void {
    if (now - this.reported < 250) return;
    this.reported = now;
    for (const item of this.list.querySelectorAll<HTMLElement>(".backstage-figure")) {
      const placed = this.placed.get(item.dataset.id!);
      if (!placed) continue;
      item.dataset.x = String(Math.round(placed.state.x));
      item.dataset.y = String(Math.round(placed.state.y));
      item.dataset.activity = placed.state.activity;
      item.dataset.framing = placed.framing;
    }
  }

  private state(id: string, state: string): void {
    this.states.set(id, state);
    const item = this.list.querySelector<HTMLElement>(
      `.backstage-figure[data-id="${CSS.escape(id)}"]`,
    );
    if (item) item.dataset.renderState = state;
  }
}
