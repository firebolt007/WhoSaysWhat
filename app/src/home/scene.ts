import type { AvatarLibrary, AvatarModel } from "../avatar/library";
import { AvatarScene } from "../avatar/scene";
import { BACKSTAGE } from "../backstage";
import { element } from "../dom";
import type { CharacterId } from "../types";

// The backstage scene's canvas (CHARACTER_PAGE_V2.md §3). The home page is
// redrawn whole on every change; this keeps one Pixi scene across redraws
// and is re-mounted into the new page each time. Leaving the home page ends
// the visit: models are released and the visit's random choices forgotten.
// Step 8c: figures stand still in a row; movement comes in 8d.

export interface Figure {
  id: CharacterId;
  name: string;
  model: AvatarModel;
}

/** What a visit remembers across redraws (backstage.ts decides with it). */
export interface Visit {
  /** The capacity pick, when there are more figures than places. */
  pick?: CharacterId[];
  /** Each figure's current look, as a saved model ID. */
  looks: Map<string, string>;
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
  private queue: Promise<void> = Promise.resolve();
  private observer = new ResizeObserver(() => this.layout());
  private disposed = false;
  visit: Visit = { looks: new Map() };

  constructor(private library: AvatarLibrary) {
    this.list.setAttribute("aria-label", "后台的角色");
    this.observer.observe(this.host);
  }

  /** Put the scene into this redraw's page. */
  mount(parent: HTMLElement): void {
    parent.prepend(this.host, this.list);
    this.scene?.resume();
  }

  /** Show these figures: load new looks one at a time, drop the others. */
  update(figures: Figure[]): void {
    this.figures = figures;
    const ids = new Set<string>(figures.map((f) => f.id));
    for (const id of [...this.loaded.keys()])
      if (!ids.has(id)) {
        this.bump(id);
        this.loaded.delete(id);
        this.scene?.removeAvatar(id);
      }
    for (const figure of figures)
      if (this.loaded.get(figure.id) !== figure.model.id) this.load(figure);
    this.drawList();
    // The redrawn page is attached after this call: lay out on the next frame.
    requestAnimationFrame(() => this.layout());
  }

  /** Leaving the home page: release every model and forget the visit. */
  leave(): void {
    for (const id of this.loaded.keys()) {
      this.bump(id);
      this.scene?.removeAvatar(id);
    }
    this.loaded.clear();
    this.states.clear();
    this.figures = [];
    this.visit = { looks: new Map() };
    this.scene?.pause();
    this.host.remove();
    this.list.remove();
  }

  dispose(): void {
    this.disposed = true;
    this.leave();
    this.observer.disconnect();
    this.scene?.dispose();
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
        this.state(id, "ready");
        this.layout();
      } catch (error) {
        if (this.revisions.get(id) !== revision) return;
        this.loaded.delete(id);
        this.state(id, "error");
        console.warn(`后台模型未能加载：${String(error)}`);
      }
    });
  }

  private async getScene(): Promise<AvatarScene> {
    return (
      this.scene ??
      (await (this.opening ??= AvatarScene.create(this.host, {
        capacity: BACKSTAGE.capacity,
        dimListeners: false,
      }).then((scene) => {
        if (this.disposed) {
          scene.dispose();
          throw new Error("Backstage disposed");
        }
        this.scene = scene;
        return scene;
      })))
    );
  }

  /** Figures stand in a row on the floor, each in its own slot. */
  private layout(): void {
    if (!this.scene || !this.host.isConnected) return;
    const { width, height } = this.host.getBoundingClientRect();
    const count = Math.max(1, this.figures.length);
    const tall = Math.min(height * 0.42, 220);
    const wide = Math.min(tall * 0.9, width / (count + 1));
    const floor = height * 0.9;
    this.figures.forEach((figure, index) => {
      if (!this.scene?.has(figure.id)) return;
      const centre = (width * (index + 1)) / (count + 1);
      this.scene.setSlot(figure.id, {
        x: centre - wide / 2,
        y: floor - tall,
        width: wide,
        height: tall,
        speaking: false,
      });
    });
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

  private states = new Map<string, string>();
  private state(id: string, state: string): void {
    this.states.set(id, state);
    const item = this.list.querySelector<HTMLElement>(
      `.backstage-figure[data-id="${CSS.escape(id)}"]`,
    );
    if (item) item.dataset.renderState = state;
  }
}
