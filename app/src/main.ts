import "./style.css";
import { Archive } from "./data";
import { joinBreaks, plainJapanese, time } from "./text";
import { button, element, highlighted, icon } from "./dom";
import { dragScroll } from "./drag-scroll";
import {
  closeOverlay,
  notify,
  openModal,
  openPopover,
  refreshPopoverAnchor,
} from "./overlay";
import {
  loadData,
  saveData,
  validateData,
} from "./store";
import { FloatingAvatarController } from "./avatar-ui/floating";
import { AvatarLibrary } from "./avatar/library";
import type { AvatarStage } from "./avatar-ui/stage";
import {
  removeModelReferences,
  resolveAppearances,
  resolveAppearance,
  selectLineModel,
  selectLineState,
  selectLineMotion,
} from "./avatar/appearance";
import type { ResolvedAppearance } from "./avatar/appearance";
import { openAvatarPicker } from "./avatar-ui/picker";
import { thumbnail } from "./avatar-ui/thumbnails";
import {
  collectionUnits,
  stageSequence,
  memberIds,
} from "./reading";
import { stopEditing } from "./reader/edit";
import {
  collectionSubtitle,
  collectionTitle,
  modeSwitch,
} from "./reader/header";
import { refreshStageAvatars, renderStage } from "./reader/stage";
import type { Page } from "./reader/context";
import { clearOnEmptyClick, renderSelection } from "./reader/selection";
import { renderText } from "./reader/text";
import {
  addedMembers,
  addToCast,
  castIds,
  inCast,
  pickerCollections,
  selectCollection,
  setMain,
  toggleOther,
} from "./cast";
import { renderHome } from "./home/index";
import { view as homeView } from "./home/context";
import { BackstageScene } from "./home/scene";
import {
  assignLooks,
  backstageModels,
  HEAVY_KINDS,
  whoAppears,
  withinCapacity,
} from "./backstage";
import {
  allCharacters,
  deleteCharacter,
  type LineChoice,
  speakerColor,
  speakerNames,
  speaks,
  visibleCharacters,
} from "./characters";
import { searchEpisodes, searchHits } from "./search";
import {
  type Field,
  moveLine,
  resolveLine,
  sortLines,
} from "./lines";
import {
  decodeShare,
  encodeShare,
  exportCollection,
  mergeImport,
} from "./transfer";
import type {
  Character,
  CharacterId,
  Collection,
  Line,
  ReaderData,
  ReadingUnit,
} from "./types";

const root = document.querySelector<HTMLElement>("#app")!;
const nav = document.querySelector<HTMLElement>("#nav")!;

// Pages and their addresses: home at the site root, the reader in the hash.
const routes: Record<Page, string> = { home: "", read: "#/read" };
const pageFromHash = (): Page =>
  location.hash === routes.read ? "read" : "home";

class ReaderApp {
  archive = new Archive();
  data!: ReaderData;
  page: Page = "home";
  mode: "text" | "stage" = "text";
  episode = 1;
  episodeLines: Line[] = [];
  shown: Line[] = [];
  selected = new Set<string>();
  lastSelected: string | null = null;
  /** The line being edited in place in text mode (reader/edit.ts). */
  editingLine: string | null = null;
  editField: Field | null = null;
  current = 0;
  stageEnded = false;
  visible: number[] = [];
  revealed = new Set<string>();
  request = 0;
  storageWritable = true;
  avatarResolutions = new Map<
    string,
    Map<string, ResolvedAppearance>
  >();
  avatarLibrary?: AvatarLibrary;
  avatarStage?: AvatarStage;
  backstage?: BackstageScene;
  floating?: FloatingAvatarController;
  cancelAvatarDrag?: () => void;
  openingStage?: Promise<AvatarStage>;
  progress: HTMLElement | null = null;
  units: ReadingUnit[] = [];
  stageSteps: Line[] = [];
  trailingAnnotations: Line[] = [];
  contextOpen = new Set<string>();
  contextReveals = new Map<string, () => void>();

  async init() {
    await this.archive.init();
    const saved = loadData(this.archive.characters /* built-ins */);
    this.data = saved.data;
    if (saved.warning) {
      this.storageWritable = false;
      notify(saved.warning);
    }
    this.episode =
      this.character(this.data.settings.main)?.episodes[0] ??
      this.archive.episodes[0].episode;
    try {
      this.avatarLibrary = await AvatarLibrary.open();
      this.avatarLibrary.useCharacters((id) => this.character(id));
      this.floating = new FloatingAvatarController(this.avatarLibrary, () =>
        this.render(),
      );
      this.avatarLibrary.subscribe((change) => {
        this.avatarResolutions.clear();
        // New expressions or motions only matter to the stage's canvas; a
        // full redraw here replaced the stage just after it appeared.
        if (change !== "states") this.refreshAvatarThumbnails();
        else if (this.page === "read" && this.mode === "stage")
          refreshStageAvatars(this);
      });
      // Models stored without a picture get one in the background.
      void this.avatarLibrary.fillPictures();
    } catch (error) {
      notify(`头像库未能打开：${String(error)}。台词仍可阅读。`);
    }
    if (this.storageWritable) this.persist();
    window.addEventListener("pagehide", (event) => {
      this.floating?.close();
      if (!event.persisted) {
        this.floating?.dispose();
        this.avatarStage?.dispose();
        this.backstage?.dispose();
        this.avatarLibrary?.dispose();
      } else this.avatarStage?.hide();
    });
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) this.render();
    });
    await this.readShare();
    if (this.page === "home") this.page = pageFromHash();
    window.addEventListener("popstate", () => {
      this.page = pageFromHash();
      this.selected.clear();
      this.disposeModels();
      void this.refresh();
    });
    await this.refresh();
    // Started: data loaded and saved once. Tests wait for this before
    // editing saved data, so the startup save cannot overwrite their edits.
    document.documentElement.dataset.ready = "true";
    window.addEventListener("scroll", () => this.updateVisible(), {
      passive: true,
    });
    window.addEventListener("resize", () => {
      closeOverlay();
      this.updateVisible();
    });
    document.addEventListener("click", (event) =>
      clearOnEmptyClick(this, event),
    );
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        this.selected.clear();
        renderSelection(this);
      }
    });
    document
      .querySelector<HTMLInputElement>("#import-file")!
      .addEventListener("change", (event) => this.importFile(event));
  }
  // Rebuilt after every save, since characters only change through saved data.
  private characterCache?: { all: Character[]; visible: Character[] };
  private addedCache?: CharacterId[];
  /** An original or self-written line's speakers, without loading its episode. */
  speakersOf = (id: string): readonly CharacterId[] =>
    this.data.userLines.find((line) => line.id === id)?.speakerIds ??
    this.archive.lineSpeakers.get(id) ??
    this.archive.lines.get(id)?.speakers ??
    [];
  /** Members the selected collection adds to the cast (never stored). */
  added(): CharacterId[] {
    return (this.addedCache ??= addedMembers(
      this.data.settings,
      this.collection(this.data.settings.collectionId),
      this.speakersOf,
      new Set(this.characters().map((c) => c.id)),
    ));
  }
  pickable(): Collection[] {
    return pickerCollections(
      this.data.settings,
      this.data.collections,
      this.speakersOf,
    );
  }
  castIds(): CharacterId[] {
    return castIds(this.data.settings, this.added());
  }
  isCast(id: string): boolean {
    return inCast(this.data.settings, id, this.added());
  }
  private characterLists() {
    return (this.characterCache ??= {
      all: allCharacters(this.archive.characters, this.data),
      visible: visibleCharacters(this.archive.characters, this.data),
    });
  }
  /** Characters offered in pickers and lists: hidden built-ins left out. */
  characters(): Character[] {
    return this.characterLists().visible;
  }
  /** Any character by ID, hidden built-ins included: for names and colours. */
  character(id?: string | null): Character | undefined {
    return id
      ? this.characterLists().all.find((c) => c.id === id)
      : undefined;
  }
  collection(
    id = this.data.settings.collectionId,
  ) {
    return (
      this.data.collections.find((c) => c.id === id) ?? this.data.collections[0]
    );
  }
  persist() {
    this.characterCache = undefined;
    this.addedCache = undefined;
    if (!this.storageWritable) {
      notify("本地存储尚未恢复；请导出备份后再刷新。");
      return;
    }
    try {
      saveData(this.data);
    } catch {
      notify("浏览器未能保存，请导出备份以保留修改。");
    }
  }
  line(id: string): Line {
    return resolveLine(this.data, this.archive.lines, id);
  }
  lineOf = (id: string) => this.line(id);
  name(line: Line) {
    return speakerNames(line, (id) => this.character(id));
  }
  color(line: Line) {
    return speakerColor(line, (id) => this.character(id));
  }
  isMain(line: Line) {
    const main = this.data.settings.main;
    return speaks(line, main);
  }
  displayLines(collection = this.collection()) {
    if (collection.type !== "orig")
      return (collection.lines ?? []).map((id) => this.line(id));
    return this.episodeLines.filter((line) => line.kind !== "annotation");
  }
  readingUnits(): ReadingUnit[] {
    if (this.collection().type === "orig")
      return this.archive.reading.get(this.episode) ?? [];
    return collectionUnits(
      this.displayLines(),
      [...this.archive.reading.values()].flat(),
    );
  }
  hasCanonicalSpeaker(line: Line) {
    return line.speakers.some((id) => this.character(id));
  }
  hasSelectedSpeaker(line: Line) {
    return line.speakers.some(
      (id) =>
        this.character(id) && this.isCast(id),
    );
  }
  focused(line: Line) {
    // The line being edited is never folded away.
    return (
      memberIds(line).some(
        (id) => this.revealed.has(id) || id === this.editingLine,
      ) || this.hasSelectedSpeaker(line)
    );
  }
  selectionIds() {
    return this.shown.flatMap(memberIds).filter((id) => this.selected.has(id));
  }
  async refresh(focusId?: string) {
    this.stageEnded = false;
    const request = ++this.request;
    closeOverlay();
    try {
      const collection = this.collection();
      if (this.page === "home") {
        // Nothing to load: the home page shows only saved data.
      } else if (collection.type === "orig")
        this.episodeLines = await this.archive.load(this.episode);
      else
        await this.archive.resolve(collection.lines ?? [], this.data.locations);
      if (request !== this.request) return;
      this.render();
      if (focusId) requestAnimationFrame(() => this.jump(focusId));
    } catch (error) {
      if (request !== this.request) return;
      this.renderNav();
      root.replaceChildren(element("p", "empty error", String(error)));
      root.append(
        button(
          "重试",
          () => {
            void this.refresh();
          },
          "primary",
        ),
      );
    }
  }
  renderNav() {
    nav.replaceChildren();
    // Home draws its own title on the curtain; stage mode's compact row
    // replaces the nav (reader/stage.ts).
    nav.hidden = this.page === "home" || this.mode === "stage";
    // A small curtain with the title and seal (ART_DIRECTION_V2 "Text mode").
    const brand = element("a", "brand");
    const seal = element("b", "seal", "万");
    seal.setAttribute("aria-hidden", "true");
    brand.append(seal, "銀魂台詞");
    brand.href = location.pathname + location.search;
    brand.onclick = (event) => {
      event.preventDefault();
      this.navigate("home");
    };
    nav.append(
      brand,
      button("← 角色后台", () => this.navigate("home"), "nav-link"),
      element("span", "nav-caption", "WHO SAYS WHAT / 銀魂"),
    );
  }
  /** Home's 「导入」 (doc/CHARACTER_PAGE_V2.md): a backup or a collection. */
  importAll() {
    document.querySelector<HTMLInputElement>("#import-file")!.click();
  }
  /** Home's 「导出全部」. */
  exportAll() {
    this.download(this.data, "whosayswhat-backup.json");
  }
  /** Delete a model file and every reference to it (picker and card). */
  async deleteModel(modelId: string) {
    if (!this.avatarLibrary) return;
    await this.avatarLibrary.delete(modelId);
    removeModelReferences(this.data, modelId);
    closeOverlay();
    this.persist();
    this.render();
    notify("已删除模型及其引用");
  }
  /**
   * Delete a user character with its groups (characters.ts), then the
   * model files they owned and any reference left to them.
   */
  async removeCharacter(id: CharacterId, choice: LineChoice) {
    const name = this.character(id)?.name ?? "";
    const library = this.avatarLibrary;
    const owners = deleteCharacter(this.data, id, choice);
    const models = owners.flatMap((owner) =>
      (library?.list(owner) ?? []).filter((m) => m.source === "local"),
    );
    this.persist();
    for (const model of models) {
      await library!.delete(model.id);
      removeModelReferences(this.data, model.id);
    }
    this.persist();
    this.render();
    notify(`已删除${name}`);
  }
  /** Hidden built-ins, for the home roster's 「已隐藏 N」. */
  hiddenCharacters(): Character[] {
    const hidden = new Set<string>(this.data.hiddenBuiltins);
    return this.characterLists().all.filter((c) => hidden.has(c.id));
  }
  /** Redraw without saving: the home page's roster or card. */
  redraw() {
    this.render();
  }
  /** The home page changed saved data. */
  changed() {
    this.persist();
    this.render();
  }
  /**
   * The backstage scene for this redraw (CHARACTER_PAGE_V2 §3): who is on the
   * veranda and which model each shows, decided by backstage.ts; the visit
   * keeps its random choices across redraws.
   */
  showBackstage(host: HTMLElement) {
    const library = this.avatarLibrary;
    if (!library) return;
    const backstage = (this.backstage ??= new BackstageScene(library, {
      // The nameplate opens the roster at the character's row.
      plate: (id) => {
        homeView.card = null;
        homeView.pinned = true;
        homeView.highlight = id;
        this.redraw();
      },
      // 上场: on stage, so off the veranda.
      cast: (id) => {
        addToCast(this.data.settings, id);
        this.changed();
      },
      // The character's 台下台词, from its own off-stage list.
      lines: (id) => {
        const pool = this.data.collections.find(
          (c) => c.type === "pool" && c.owner === id,
        );
        return (pool?.lines ?? []).flatMap((lineId) => {
          const line = this.data.userLines.find((l) => l.id === lineId);
          return line ? [{ ja: line.ja, zh: line.zh }] : [];
        });
      },
    }));
    backstage.mount(host);
    const settings = this.data.settings;
    const appearing = whoAppears(this.characters(), {
      cast: new Set(castIds(settings, this.added())),
      floating: new Set(
        this.characters()
          .filter((c) => this.floating?.isFloating(c.id))
          .map((c) => c.id),
      ),
      showGintama: settings.showGintamaGuests !== false,
    });
    const visit = backstage.visit;
    visit.pick = withinCapacity(
      appearing.map((c) => c.id),
      visit.pick,
      Math.random,
    );
    const picked = appearing.filter((c) => visit.pick!.includes(c.id));
    const isHeavy = (owner: string, modelId: string) =>
      HEAVY_KINDS.has(library.get(modelId, owner)?.kind ?? "");
    visit.looks = assignLooks(
      picked.map((c) => ({ id: c.id, models: backstageModels(c) })),
      visit.looks,
      isHeavy,
      { priority: homeView.card, random: Math.random },
    );
    backstage.update(
      picked.flatMap((c) => {
        const model =
          library.get(visit.looks.get(c.id), c.id) ?? library.get("chibi", c.id);
        return model
          ? [
              {
                id: c.id,
                name: c.name,
                color: c.color,
                model,
                models: backstageModels(c),
              },
            ]
          : [];
      }),
      homeView.card,
      homeView.dropping,
    );
    homeView.dropping = null;
  }
  /** 「开始！」: the selected collection in text mode. */
  start() {
    this.mode = "text";
    this.current = 0;
    this.revealed.clear();
    this.navigate("read");
  }
  navigate(page: Page) {
    this.editingLine = null;
    this.page = page;
    this.selected.clear();
    this.disposeModels();
    window.scrollTo(0, 0);
    void this.refresh();
  }
  render() {
    this.cancelAvatarDrag?.();
    this.avatarResolutions.clear();
    this.disposeModels();
    const route = location.pathname + location.search + routes[this.page];
    if (location.pathname + location.search + location.hash !== route)
      history.pushState(null, "", route);
    this.renderNav();
    // Which view is showing, for page-wide styles (the reader's sky wash).
    document.body.dataset.view = this.page === "home" ? "home" : this.mode;
    root.replaceChildren();
    // The backstage visit ends when the home page is left.
    if (this.page !== "home") this.backstage?.leave();
    if (this.page === "home") {
      root.classList.remove("stage-mode");
      this.shown = [];
      root.append(renderHome(this));
      renderSelection(this);
      return;
    }
    root.classList.toggle(
      "stage-mode",
      this.page === "read" && this.mode === "stage",
    );
    this.units = this.readingUnits();
    // Editing ends when its line is no longer on screen (another collection,
    // episode or page).
    if (
      this.editingLine &&
      (this.page !== "read" ||
        this.mode !== "text" ||
        !this.units.some((unit) =>
          unit.members.some((line) => line.id === this.editingLine),
        ))
    )
      this.editingLine = null;
    // Text mode reads dialogue; stage mode plays steps, which include the
    // annotations kept out of folds (reading.ts, stageSequence).
    this.shown = this.units.flatMap((unit) =>
      unit.kind === "dialogue" ? [unit.line] : [],
    );
    const sequence = stageSequence(this.units, (line) =>
      this.hasSelectedSpeaker(line),
    );
    this.stageSteps = sequence.steps;
    this.trailingAnnotations = sequence.trailing;
    this.renderReader();
    renderSelection(this);
    refreshPopoverAnchor();
    requestAnimationFrame(() => this.updateVisible());
  }
  avatar(line: Line, onClick: (event: MouseEvent) => void) {
    const characterId = line.speakers[0];
    const appearance =
      characterId && this.avatarLibrary
        ? this.resolveAvatar(line.id, characterId)
        : undefined;
    const avatar = button(
      "",
      onClick,
      `avatar ${line.custom || line.speakerSource === "guess" ? "dashed" : ""}`,
      `${this.name(line)}：模型与状态`,
    );
    avatar.style.setProperty("--character", this.color(line));
    avatar.append(
      thumbnail(appearance?.model, this.name(line).slice(0, 1)),
    );
    if (characterId) {
      avatar.classList.toggle(
        "avatar-detached",
        this.floating?.isFloating(characterId) ?? false,
      );
      this.bindAvatarDrag(avatar, characterId, () =>
        this.resolveAvatar(line.id, characterId),
      );
    }
    // Text mode shows no tooltip on the avatar (§3.5).
    avatar.removeAttribute("title");
    return avatar;
  }
  avatarOrder(characterId: string): string[] {
    if (this.collection().type === "orig")
      return (this.archive.characterLines.get(characterId) ?? []).map(
        (line) => line.uuid,
      );
    return this.collection().lines ?? [];
  }
  resolveAvatar(uuid: string, characterId: CharacterId): ResolvedAppearance {
    let resolved = this.avatarResolutions.get(characterId);
    if (!resolved) {
      const ids = this.avatarOrder(characterId);
      resolved = resolveAppearances(
        this.collection(),
        characterId,
        ids,
        this.avatarLibrary!,
      );
      this.avatarResolutions.set(characterId, resolved);
    }
    return (
      resolved.get(uuid) ??
      resolveAppearance(
        this.collection(),
        uuid,
        characterId,
        [],
        this.avatarLibrary!,
      )
    );
  }
  refreshAvatarThumbnails() {
    document
      .querySelectorAll<HTMLElement>(".avatar-thumbnail[data-model-id]")
      .forEach((face) => {
        const model = this.avatarLibrary?.get(face.dataset.modelId);
        if (model?.thumbnail && !face.querySelector("img"))
          face.replaceWith(thumbnail(model, ""));
      });
  }
  openAppearance(
    anchor: HTMLElement,
    ids: string[],
    options: {
      characterId?: CharacterId;
      side?: "left" | "right";
      rings?: boolean;
    } = {},
  ) {
    const library = this.avatarLibrary;
    if (!library) {
      notify("头像库不可用，请检查浏览器存储后重试。");
      return;
    }
    const characters = options.characterId
      ? [options.characterId]
      : [...new Set(ids.flatMap((id) => this.line(id).speakers))];
    if (!characters.length) {
      notify("未标注角色的台词不能设置人物模型。");
      return;
    }
    if (characters.length > 1) {
      const choices = element("div", "avatar-picker");
      choices.append(element("p", "muted", "选择要设置的角色"));
      for (const id of characters)
        choices.append(
          button(
            this.character(id)?.name ?? id,
            () => {
              closeOverlay();
              this.openAppearance(anchor, ids, { ...options, characterId: id });
            },
            "menu-item",
          ),
        );
      openPopover(anchor, choices);
      return;
    }
    const characterId = characters[0],
      collection = this.collection();
    const relevant = ids.filter((id) =>
      speaks(this.line(id), characterId),
    );
    const uuid = relevant[0] ?? ids[0] ?? "";
    const read = () => this.resolveAvatar(uuid, characterId);
    const commit = (operation: () => void) => {
      operation();
      this.persist();
      this.render();
    };
    openAvatarPicker(
      anchor,
      library,
      {
        name: this.character(characterId)?.name ?? characterId,
        characterId,
        side: options.side,
        original: collection.type === "orig",
        read,
        select: (modelId, choice = {}) => {
          const model = library.get(modelId);
          if (modelId && model?.characterId !== characterId)
            throw new Error("模型属于其他角色");
          if (
            model &&
            ((choice.stateId != null &&
              !model.states.some((item) => item.id === choice.stateId)) ||
              (choice.motionId != null &&
                !model.motions.some((item) => item.id === choice.motionId)))
          )
            return;
          commit(() => {
            for (const id of relevant) {
              if (
                !Object.keys(choice).length ||
                this.resolveAvatar(id, characterId).model?.id !== modelId
              )
                selectLineModel(collection, id, characterId, modelId);
              if (model && choice.stateId !== undefined)
                selectLineState(
                  collection,
                  id,
                  characterId,
                  model.id,
                  choice.stateId,
                );
              if (model && choice.motionId !== undefined)
                selectLineMotion(
                  collection,
                  id,
                  characterId,
                  model.id,
                  choice.motionId,
                );
            }
          });
        },
        preview: (modelId, choice) => {
          if (this.mode === "stage")
            void this.avatarStage
              ?.previewAppearance(characterId, modelId, choice)
              .catch((error) => notify(String(error)));
        },
        clearPreview: () => {
          void this.avatarStage?.clearPreview(characterId).catch(() => {});
        },
        bulk: async (scope, modelId) => {
          const model = library.get(modelId);
          if (!model || model.characterId !== characterId) return;
          const episode = this.line(uuid).episode;
          if (scope === "episode" && !episode) {
            notify("自写台词没有所属集数。");
            return;
          }
          const targets =
            collection.type === "orig"
              ? (this.archive.characterLines.get(characterId) ?? [])
                  .filter(
                    (line) => scope !== "episode" || line.episode === episode,
                  )
                  .map((line) => line.uuid)
              : (collection.lines ?? []).filter(
                  (id) =>
                    speaks(this.line(id), characterId) &&
                    (scope !== "episode" || this.line(id).episode === episode),
                );
          const before = this.snapshot();
          for (const id of targets)
            selectLineModel(collection, id, characterId, modelId);
          closeOverlay();
          this.persist();
          this.render();
          notify(`已为 ${targets.length} 句设置「${model.name}」`, () =>
            this.undo(before),
          );
        },
        remove: (modelId) => this.deleteModel(modelId),
      },
      options.rings,
    );
  }
  /** A collection's size as menus show it: the original counts every episode. */
  lineCount(c: Collection): number {
    return c.type === "orig"
      ? this.archive.episodes.reduce((n, e) => n + e.counts.spoken_lines, 0)
      : (c.lines?.length ?? 0);
  }
  renderReader() {
    // Stage mode draws its own compact row and progress (reader/stage.ts).
    if (this.mode === "stage") return renderStage(this);
    const header = element("header", "reader-header");
    const row = element("div", "reader-title-row");
    const titleGroup = element("div", "title-group");
    // Collections are chosen on the home page (doc/CHARACTER_PAGE_V2.md);
    // the title of the user's own collection edits in place (reader/header.ts).
    titleGroup.append(collectionTitle(this));
    const tools = element("div", "reader-tools");
    // Every cast initial in one scrolling row beside a fixed ▾; either
    // opens 「选择人物」 (UI_IMPLEMENTATION_V2 "Toolbar and progress").
    const people = button(
      "",
      () => this.peoplePanel(people),
      "tool people-trigger",
      "角色选择",
    );
    people.dataset.uiKey = "people";
    people.append(icon("down"));
    const active = this.characters().filter((c) =>
      this.isCast(c.id),
    );
    active.sort(
      (a, b) =>
        Number(b.id === this.data.settings.main) -
        Number(a.id === this.data.settings.main),
    );
    const faces = element("div", "people-faces");
    dragScroll(faces, "x");
    faces.addEventListener("click", () => this.peoplePanel(people));
    for (const c of active) {
      const face = element("span", "mini-avatar", c.name[0]);
      face.title = c.name;
      face.style.background = c.color;
      faces.append(face);
    }
    const strip = element("div", "people-strip");
    strip.append(faces, people);
    const search = button("", () => this.openSearch(), "tool search-trigger", "搜索台词");
    search.append(icon("search"));
    const display = button(
      "Aa",
      () => this.displayPanel(display),
      "tool display-trigger",
      "显示设置",
    );
    display.dataset.uiKey = "display";
    tools.append(strip, search, display, element("span", "tool-divider"), modeSwitch(this));
    row.append(titleGroup, tools);
    header.append(row, collectionSubtitle(this));
    this.progress = element("div", "progress");
    header.append(this.progress);
    root.append(header);
    this.renderProgress();
    root.append(renderText(this));
  }
  peoplePanel(anchor: HTMLElement) {
    const update = (group: "main" | "others", characterId: string) => {
      this.revealed.clear();
      this.contextOpen.clear();
      this.persist();
      this.render();
      closeOverlay();
      this.peoplePanel(root.querySelector<HTMLElement>(".people-trigger")!);
      Array.from(
        document.querySelectorAll<HTMLElement>(
          `.people-panel [data-people-group="${group}"] button`,
        ),
      )
        .find((node) => node.dataset.characterId === characterId)
        ?.focus({ preventScroll: true });
    };
    const content = element("div", "people-panel");
    dragScroll(content, "y");
    content.append(
      element("h3", "", "主视角"),
      element("p", "muted", "显示在左边"),
    );
    const main = element("div", "people-options");
    main.dataset.peopleGroup = "main";
    for (const c of this.characters()) {
      const pick = button(
        c.name,
        () => {
          setMain(this.data.settings, c.id);
          update("main", c.id);
        },
        "person",
      );
      pick.dataset.characterId = c.id;
      pick.style.setProperty("--character", c.color);
      pick.setAttribute(
        "aria-pressed",
        String(c.id === this.data.settings.main),
      );
      main.append(pick);
    }
    content.append(
      main,
      element("hr"),
      element("h3", "", "对话角色"),
      element("p", "muted", "展开显示，可多选；其他对话折叠保留"),
    );
    const others = element("div", "people-options");
    others.dataset.peopleGroup = "others";
    for (const c of this.characters().filter(
      (c) => c.id !== this.data.settings.main,
    )) {
      const pick = button(
        c.name,
        () => {
          toggleOther(this.data.settings, c.id, this.added());
          update("others", c.id);
        },
        "person",
      );
      pick.dataset.characterId = c.id;
      pick.style.setProperty("--character", c.color);
      pick.setAttribute(
        "aria-pressed",
        String(this.isCast(c.id)),
      );
      others.append(pick);
    }
    content.append(others);
    openPopover(anchor, content);
  }
  displayPanel(anchor: HTMLElement) {
    const content = element("div", "display-panel");
    const collection = this.collection();
    for (const [key, name] of [
      ["ja", "原文"],
      ["zh", "翻译"],
      ["note", "备注"],
    ] as const) {
      const toggle = button(
        name,
        () => {
          // At least one of 原文 and 翻译 stays on (§3.3).
          const other = key === "ja" ? "zh" : key === "zh" ? "ja" : null;
          if (other && collection.display[key] && !collection.display[other]) {
            notify("至少显示一种语言");
            return;
          }
          collection.display[key] = !collection.display[key];
          toggle.setAttribute("aria-checked", String(collection.display[key]));
          this.persist();
          this.render();
        },
        "toggle-row",
      );
      toggle.setAttribute("role", "switch");
      toggle.setAttribute("aria-checked", String(collection.display[key]));
      toggle.append(element("span", "switch"));
      content.append(toggle);
    }
    openPopover(anchor, content);
  }
  renderProgress() {
    if (!this.progress) return;
    this.progress.replaceChildren();
    const collection = this.collection();
    // The episode distribution only in text mode; stage mode keeps the
    // episode selector in its compact row (§3.4).
    if (collection.type === "orig" && this.mode === "text") {
      const episodeBar = element("div", "episode-bar");
      episodeBar.setAttribute("aria-label", "按集数浏览");
      const activeCharacters = this.characters().filter((c) =>
        this.isCast(c.id),
      );
      const maximum = Math.max(
        1,
        ...this.archive.episodes.map((ep) =>
          activeCharacters.reduce(
            (sum, c) =>
              sum + (this.archive.counts.get(ep.episode)?.[c.id] ?? 0),
            0,
          ),
        ),
      );
      for (const ep of this.archive.episodes) {
        const counts = this.archive.counts.get(ep.episode) ?? {};
        const pick = button(
          "",
          () => {
            void this.setEpisode(ep.episode);
          },
          "episode-tick",
          `第 ${ep.episode} 集`,
        );
        pick.dataset.episode = String(ep.episode);
        pick.style.setProperty(
          "--label-shift",
          ep.episode >
            this.archive.episodes[this.archive.episodes.length - 1].episode *
              0.85
            ? "-100%"
            : "0%",
        );
        pick.setAttribute("aria-current", String(ep.episode === this.episode));
        for (const c of activeCharacters) {
          const part = element("span");
          part.style.height = `${((counts[c.id] ?? 0) / maximum) * 100}%`;
          part.style.background = c.color;
          pick.append(part);
        }
        episodeBar.append(pick);
      }
      let dragging = false;
      episodeBar.addEventListener("pointerdown", () => {
        dragging = true;
      });
      episodeBar.addEventListener("pointerover", (event) => {
        if (!dragging || event.buttons !== 1) return;
        const target = (event.target as HTMLElement).closest<HTMLElement>(
          "[data-episode]",
        );
        if (target) {
          this.episode = Number(target.dataset.episode);
          this.updateEpisodeLabel();
        }
      });
      episodeBar.addEventListener("pointerup", () => {
        if (dragging) {
          dragging = false;
          void this.setEpisode(this.episode);
        }
      });
      this.progress.append(episodeBar);
      const legend = element("div", "progress-legend");
      const previous = button("", () => this.adjacentEpisode(-1), "tool", "上一集");
      previous.append(icon("left"));
      const next = button("", () => this.adjacentEpisode(1), "tool", "下一集");
      next.append(icon("right"));
      const select = element("select", "episode-select");
      select.setAttribute("aria-label", "跳到集数");
      for (const ep of this.archive.episodes) {
        const opt = element(
          "option",
          "",
          `第 ${ep.episode} 集 · ${ep.netflix_episode}`,
        );
        opt.value = String(ep.episode);
        opt.selected = ep.episode === this.episode;
        select.append(opt);
      }
      select.onchange = () => {
        void this.setEpisode(Number(select.value));
      };
      const episodes = element("div", "episode-nav");
      episodes.append(previous, select, next);
      legend.append(
        element("span", "progress-caption", "柱高 = 所选角色的已标注台词量"),
        episodes,
      );
      this.progress.append(legend);
    }
    if (collection.type !== "orig" || this.mode === "stage") {
      // Stage mode: one cell per playback step, a neutral one per annotation.
      const stage = this.mode === "stage";
      const lines = stage ? this.stageSteps : this.shown;
      const lineBar = element("div", "line-bar");
      lineBar.classList.toggle("dense", lines.length > 100);
      for (const [index, line] of lines.entries()) {
        const note = line.kind === "annotation";
        const cell = button(
          "",
          () => this.jump(line.id),
          `line-tick${note ? " annotation-tick" : ""}`,
          `第 ${index + 1} 条${stage ? "" : "对话"}：${note ? "注记" : this.name(line)}`,
        );
        if (!note) cell.style.background = this.color(line);
        cell.dataset.index = String(index);
        cell.dataset.id = line.id;
        lineBar.append(cell);
      }
      this.progress.append(lineBar);
      // Stage mode counts steps in its compact row instead.
      if (!stage)
        this.progress.append(element("div", "line-progress-label muted"));
    }
    this.updateProgress();
  }
  updateEpisodeLabel() {
    document
      .querySelectorAll<HTMLElement>(".episode-tick")
      .forEach((tick) =>
        tick.setAttribute(
          "aria-current",
          String(Number(tick.dataset.episode) === this.episode),
        ),
      );
  }
  updateProgress() {
    this.progress
      ?.querySelectorAll<HTMLElement>(".line-tick")
      .forEach((cell) => {
        const index = Number(cell.dataset.index);
        cell.classList.toggle(
          "current",
          this.mode === "stage"
            ? !this.stageEnded && index === this.current
            : this.visible.includes(index),
        );
        cell.classList.toggle(
          "past",
          this.mode === "stage" && (this.stageEnded || index < this.current),
        );
      });
    const label = this.progress?.querySelector(".line-progress-label");
    if (label)
      label.textContent =
        this.mode === "stage"
          ? `${this.collection().type === "orig" ? `第 ${this.episode} 集 · ` : ""}${this.stageEnded ? `已结束 · 共 ${this.stageSteps.length} 条` : `第 ${this.stageSteps.length ? this.current + 1 : 0} / ${this.stageSteps.length} 条`}`
          : `正在看第 ${this.visible.length ? this.visible[0] + 1 : 0}–${this.visible.length ? this.visible[this.visible.length - 1] + 1 : 0} 条对话 / 共 ${this.shown.length} 条对话`;
  }
  updateVisible() {
    if (this.page !== "read" || this.mode !== "text") return;
    const top =
      document.querySelector(".reader-header")?.getBoundingClientRect()
        .bottom ?? 0;
    this.visible = [
      ...document.querySelectorAll<HTMLElement>(".reading-line"),
    ].flatMap((row) => {
      const rect = row.getBoundingClientRect();
      return rect.top >= top && rect.top < innerHeight && rect.bottom > top
        ? [Number(row.dataset.index)]
        : [];
    });
    this.updateProgress();
  }
  async setEpisode(number: number) {
    this.episode = number;
    this.selected.clear();
    this.current = 0;
    this.revealed.clear();
    if (this.data.settings.collectionId !== "orig") {
      selectCollection(this.data.settings, "orig");
      this.persist();
    }
    this.page = "read";
    await this.refresh();
    window.scrollTo(0, 0);
  }
  adjacentEpisode(delta: number) {
    const index = this.archive.episodes.findIndex(
      (e) => e.episode === this.episode,
    );
    const next = this.archive.episodes[index + delta];
    if (next) void this.setEpisode(next.episode);
  }
  snapshot() {
    return structuredClone(this.data);
  }
  undo(before: ReaderData, selected: string[] = []) {
    this.data = before;
    this.selected = new Set(selected);
    this.persist();
    void this.refresh();
  }
  /**
   * Switch between text and stage mode (FRONTEND_DESIGN_V2 §3.6, "Entering
   * and leaving"). Entering starts at the first selected line, else the line
   * being edited, else the first visible line; a line that is not a step
   * starts at the next step (or the end screen). Leaving returns to the
   * current step (from the end screen, the final one), kept out of folds
   * and centred, without a highlight.
   */
  setMode(mode: "text" | "stage") {
    if (mode === this.mode) return;
    this.updateVisible();
    const steps = this.stageSteps;
    const target =
      mode === "stage"
        ? (this.shown.find((line) =>
            memberIds(line).some((id) => this.selected.has(id)),
          )?.id ??
          this.editingLine ??
          this.shown[this.visible[0] ?? 0]?.id)
        : steps[this.stageEnded ? steps.length - 1 : this.current]?.id;
    stopEditing(this, false);
    this.selected.clear();
    this.stageEnded = false;
    if (mode === "stage") {
      const order = this.units.flatMap((unit) =>
        unit.members.map((line) => line.id),
      );
      const at = target ? order.indexOf(target) : -1;
      const index = steps.findIndex((step) => order.indexOf(step.id) >= at);
      this.current = index < 0 ? Math.max(0, steps.length - 1) : index;
      this.stageEnded = index < 0 && steps.length > 0;
    } else if (target) this.revealed.add(target);
    this.mode = mode;
    this.render();
    if (mode === "text" && target)
      requestAnimationFrame(() => this.showLine(target));
    else window.scrollTo(0, 0);
  }
  /** Centre a line or annotation in text mode, without a highlight. */
  showLine(id: string) {
    const quoted = JSON.stringify(id);
    document
      .querySelector(
        `.reading-line[data-members*='${quoted}'], .annotation-line[data-id=${quoted}], .annotation-box[data-members*='${quoted}']`,
      )
      ?.scrollIntoView({ block: "center", behavior: "instant" });
  }
  jump(id: string) {
    const steps = this.mode === "stage" ? this.stageSteps : this.shown;
    const index = steps.findIndex((line) => memberIds(line).includes(id));
    if (index < 0) return;
    this.stageEnded = false;
    if (this.mode === "stage") {
      this.current = index;
      document.querySelector(".stage")?.remove();
      renderStage(this);
      this.updateProgress();
    } else {
      this.contextReveals.get(id)?.();
      const row = [
        ...document.querySelectorAll<HTMLElement>(".reading-line"),
      ].find((r) => r.dataset.id === this.shown[index].id);
      row?.scrollIntoView({ block: "center", behavior: "instant" });
      row?.classList.add("search-hit");
      setTimeout(() => row?.classList.remove("search-hit"), 1600);
    }
  }
  disposeModels() {
    this.avatarStage?.hide();
  }
  bindAvatarDrag(
    portrait: HTMLElement,
    characterId: string,
    appearance: () => ResolvedAppearance,
  ) {
    const floating = this.floating;
    const character = this.character(characterId);
    if (!floating?.supported || !character) return;
    portrait.classList.add("avatar-draggable");
    portrait.title = "拖出头像区域以悬浮";
    let suppressClick = false;
    portrait.addEventListener("dragstart", (event) => event.preventDefault());
    portrait.addEventListener(
      "click",
      (event) => {
        if (suppressClick) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      },
      true,
    );
    portrait.addEventListener("pointerdown", (event) => {
      if (
        event.pointerType !== "mouse" ||
        event.button !== 0 ||
        floating.isFloating(characterId)
      )
        return;
      suppressClick = false;
      this.cancelAvatarDrag?.();
      const rect = portrait.getBoundingClientRect();
      const controller = new AbortController();
      let preview: HTMLElement | undefined;
      const cleanup = () => {
        controller.abort();
        preview?.remove();
        portrait.classList.remove("avatar-dragging");
        if (portrait.hasPointerCapture(event.pointerId))
          portrait.releasePointerCapture(event.pointerId);
        this.cancelAvatarDrag = undefined;
      };
      this.cancelAvatarDrag = cleanup;
      portrait.setPointerCapture(event.pointerId);
      const options = { signal: controller.signal };
      portrait.addEventListener(
        "pointermove",
        (move) => {
          const distance = Math.hypot(
            move.clientX - event.clientX,
            move.clientY - event.clientY,
          );
          if (!preview && distance < 8) return;
          if (!preview) {
            // Only a real drag closes popovers: a click on the avatar must
            // still toggle its own model picker.
            closeOverlay();
            suppressClick = true;
            portrait.classList.add("avatar-dragging");
            preview = element("div", "avatar-drag-preview");
            preview.append(
              thumbnail(appearance().model, character.name[0] ?? ""),
            );
            document.body.append(preview);
          }
          preview.style.left = `${move.clientX}px`;
          preview.style.top = `${move.clientY}px`;
          const outside =
            move.clientX < rect.left - 20 ||
            move.clientX > rect.right + 20 ||
            move.clientY < rect.top - 20 ||
            move.clientY > rect.bottom + 20;
          if (!outside) return;
          const initial = appearance();
          cleanup();
          void floating
            .open(character, {
              modelId: initial.model?.id ?? null,
              stateId: initial.stateId,
              motionId: initial.motionId,
            })
            .catch((error) => notify(String(error)));
        },
        options,
      );
      portrait.addEventListener("pointerup", cleanup, options);
      portrait.addEventListener("pointercancel", cleanup, options);
      portrait.addEventListener("lostpointercapture", cleanup, options);
      document.addEventListener(
        "keydown",
        (key) => {
          if (key.key === "Escape") {
            key.preventDefault();
            cleanup();
          }
        },
        options,
      );
    });
  }
  moveLine(from: string, before: string, after = false) {
    const collection = this.collection();
    const snapshot = this.snapshot();
    if (!moveLine(collection, from, before, after)) return;
    this.persist();
    this.render();
    notify("已调整顺序", () => this.undo(snapshot));
  }
  sortCollection() {
    const before = this.snapshot();
    if (!sortLines(this.collection(), this.lineOf)) return;
    this.persist();
    this.render();
    notify("已按原作排序", () => this.undo(before));
  }
  confirmDelete(collection: Collection) {
    const panel = element("div", "confirm-panel");
    panel.append(
      element("p", "", `删除「${collection.name}」？可以撤销此操作。`),
    );
    panel.append(
      button(
        "删除台词集",
        () => {
          const before = this.snapshot();
          this.data.collections = this.data.collections.filter(
            (c) => c.id !== collection.id,
          );
          const reading =
            this.page === "read" &&
            this.data.settings.collectionId === collection.id;
          if (this.data.settings.collectionId === collection.id)
            selectCollection(this.data.settings, "orig");
          closeOverlay();
          this.persist();
          // Deleting the collection being read returns to the home page,
          // with 原作台词 selected.
          if (reading) this.navigate("home");
          else void this.refresh();
          notify("已删除台词集", () => this.undo(before));
        },
        "primary danger",
      ),
    );
    openModal("删除台词集", panel);
  }
  exportCollection(collection: Collection): ReaderData {
    return exportCollection(this.data, collection);
  }
  download(value: ReaderData, name: string) {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
    );
    const a = element("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify("已导出台词集");
  }
  shareCollection() {
    const collection = this.collection();
    const url = new URL(location.href);
    url.hash = `collection=${encodeShare(this.exportCollection(collection))}`;
    const panel = element("div", "share-panel");
    panel.append(
      element(
        "p",
        "muted",
        "台词带全文，不含私人备注。模型设置包含在内，本地模型文件需另行导入",
      ),
    );
    const input = element("textarea");
    input.readOnly = true;
    input.value = url.href;
    input.setAttribute("aria-label", "台词集分享链接");
    panel.append(
      input,
      button(
        "复制链接",
        () => {
          void navigator.clipboard.writeText(input.value).then(
            () => notify("已复制分享链接"),
            () => {
              input.focus();
              input.select();
              notify("请手动复制选中的链接");
            },
          );
        },
        "primary",
      ),
    );
    if (url.href.length > 8000)
      panel.append(
        element("p", "muted", "这个台词集较大，建议使用 JSON 导出文件分享。"),
      );
    openModal("分享台词集", panel);
  }
  async readShare() {
    if (!location.hash.startsWith("#collection=")) return;
    try {
      const data = validateData(decodeShare(location.hash.slice(12)));
      const panel = element("div", "confirm-panel");
      panel.append(
        element(
          "p",
          "",
          "此链接包含一个分享的台词集。导入后会保存在这个浏览器里。",
        ),
      );
      panel.append(
        button(
          "导入台词集",
          () => {
            this.mergeImport(data);
            closeOverlay();
            void this.refresh();
          },
          "primary",
        ),
      );
      // Refresh closes menus; show the prompt once the first render completes.
      setTimeout(() => openModal("收到台词集", panel), 300);
    } catch {
      notify("分享链接格式无效");
    }
    history.replaceState(null, "", location.pathname + location.search);
  }
  async importFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024)
        throw new Error("备份文件不能超过 10 MB");
      const data = validateData(JSON.parse(await file.text()));
      const panel = element("div", "confirm-panel");
      panel.append(
        element(
          "p",
          "",
          `导入 ${data.collections.length} 个台词集。原作备注将合并，同名用户台词集以副本导入。`,
        ),
      );
      panel.append(
        button(
          "确认导入",
          () => {
            this.mergeImport(data);
            closeOverlay();
            void this.refresh();
          },
          "primary",
        ),
      );
      openModal("导入备份", panel);
    } catch (error) {
      notify(
        `导入失败：${error instanceof Error ? error.message : String(error)}`,
      );
    }
    input.value = "";
  }
  mergeImport(imported: ReaderData) {
    const before = this.snapshot();
    // Stay on the page; an imported collection becomes the home page's
    // selection, ready for 「开始！」.
    const opened = mergeImport(this.data, imported, this.archive.characters);
    if (opened) selectCollection(this.data.settings, opened);
    this.persist();
    notify("已导入台词集", () => this.undo(before));
  }
  openSearch() {
    const content = element("div", "search-content");
    const input = element("input", "search-input");
    input.type = "search";
    input.placeholder = "输入日文或中文，例如：銀髪、切腹、危险";
    input.setAttribute("aria-label", "搜索台词");
    const scopes = element("div", "search-scopes"),
      status = element("span", "muted");
    let selectedOnly = false,
      generation = 0;
    const all = button(
      "所有角色",
      () => {
        selectedOnly = false;
        all.setAttribute("aria-pressed", "true");
        selected.setAttribute("aria-pressed", "false");
        void search();
      },
      "scope-button",
    );
    const selected = button(
      `只搜 ${this.characters()
        .filter((c) => this.isCast(c.id))
        .map((c) => c.name)
        .join("、")}`,
      () => {
        selectedOnly = true;
        all.setAttribute("aria-pressed", "false");
        selected.setAttribute("aria-pressed", "true");
        void search();
      },
      "scope-button",
    );
    all.setAttribute("aria-pressed", "true");
    selected.setAttribute("aria-pressed", "false");
    scopes.append(all, selected, status);
    const results = element("div", "search-results");
    results.append(
      element("p", "empty muted", "输入关键词后，按需搜索原作各集。"),
    );
    content.append(input, scopes, results);
    openModal("搜索台词", content);
    input.focus();
    let debounce: ReturnType<typeof setTimeout>;
    input.oninput = () => {
      generation++;
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        void search();
      }, 250);
    };
    const search = async () => {
      const token = ++generation,
        query = input.value.trim().toLocaleLowerCase();
      results.replaceChildren();
      if (!query) {
        status.textContent = "";
        results.append(element("p", "empty muted", "输入关键词开始搜索。"));
        return;
      }
      const episodes = searchEpisodes(
        this.archive.episodes,
        this.characters(),
        new Set(this.castIds()),
        selectedOnly,
      );
      let count = 0,
        loaded = 0,
        failed = 0;
      const queue = [...episodes];
      const matches = new Map<number, Line[]>();
      const paint = () => {
        if (token !== generation || !content.isConnected) return;
        status.textContent = `${count} 条 · 已搜索 ${loaded}/${episodes.length} 集${failed ? ` · ${failed} 集加载失败` : ""}`;
        const nodes: HTMLElement[] = [];
        for (const [episode, lines] of [...matches.entries()].sort(
          (a, b) => a[0] - b[0],
        )) {
          nodes.push(element("h3", "search-episode", `第 ${episode} 集`));
          for (const line of lines) {
            const hit = button(
              "",
              () => {
                selectCollection(this.data.settings, "orig");
                this.page = "read";
                this.mode = "text";
                this.episode = episode;
                this.revealed.add(line.id);
                this.selected.clear();
                for (const speaker of line.speakers)
                  addToCast(this.data.settings, speaker);
                this.persist();
                closeOverlay();
                void this.refresh(line.id);
              },
              "search-result",
            );
            hit.append(
              element(
                "strong",
                "",
                `${this.name(line)} · ${line.scene} · ${time(line.start)}`,
              ),
            );
            const ja = element("p", "ja"),
              zh = element("p", "zh");
            ja.append(highlighted(plainJapanese(joinBreaks(line.ja, "ja")), query));
            zh.append(highlighted(joinBreaks(line.zh, "zh"), query));
            hit.append(ja, zh);
            nodes.push(hit);
          }
        }
        results.replaceChildren(...nodes);
        if (!count)
          results.append(
            element(
              "p",
              "empty muted",
              loaded < episodes.length
                ? "正在搜索…"
                : failed
                  ? "部分数据未能加载，可重新搜索重试。"
                  : "没有找到相关台词。",
            ),
          );
      };
      const worker = async () => {
        while (queue.length && token === generation && content.isConnected) {
          const episode = queue.shift()!;
          try {
            const lines = await this.archive.load(episode.episode);
            if (token !== generation || !content.isConnected) return;
            const hits = searchHits(
              lines,
              query,
              new Set(this.castIds()),
              selectedOnly,
            );
            if (hits.length) matches.set(episode.episode, hits);
            count += hits.length;
          } catch {
            failed++;
          }
          loaded++;
          if (loaded % 6 === 0 || !queue.length) paint();
        }
      };
      paint();
      await Promise.all([worker(), worker(), worker()]);
      paint();
    };
  }
}

const app = new ReaderApp();
void app.init().catch((error) => {
  root.replaceChildren(
    element(
      "p",
      "empty error",
      `台词档案加载失败：${error instanceof Error ? error.message : String(error)}`,
    ),
    button("重新加载", () => location.reload(), "primary"),
  );
});
