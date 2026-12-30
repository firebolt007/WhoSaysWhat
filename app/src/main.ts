import "./style.css";
import { Archive } from "./data";
import { QuoteLibrary, type ReaderQuote } from "./quotes";
import { brandMark } from "./ui/brand";
import { button, element } from "./ui/dom";
import { closeOnResize, closeOverlay, notify, refreshPopoverAnchor } from "./ui/overlay";
import { backstageLanguages, loadData, saveData } from "./store";
import { FloatingAvatarController } from "./avatar-ui/floating";
import { AvatarLibrary } from "./avatar/library";
import type { AvatarStage } from "./avatar-ui/stage";
import {
  removeModelReferences,
  resolveAppearances,
  resolveAppearance,
} from "./avatar/appearance";
import type { ResolvedAppearance } from "./avatar/appearance";
import { thumbnail } from "./avatar-ui/thumbnails";
import {
  collectionUnits,
  stageSequence,
  memberIds,
} from "./reading";
import { stopEditing } from "./reader/edit";
import { refreshStageAvatars, renderStage } from "./reader/stage";
import type { Page } from "./reader/context";
import { clearOnEmptyClick, renderSelection } from "./reader/selection";
import { renderText } from "./reader/text";
import { bindAvatarDrag } from "./reader/avatar-drag";
import { confirmDelete, download, importFile, readShare } from "./reader/collections";
import { renderHeader } from "./reader/header";
import { renderProgress, updateProgress, updateVisible } from "./reader/progress";
import {
  chooseCollection,
  addToCast,
  expandedCast,
  gintamaShown,
  inCast,
  pickerCollections,
  selectCollection,
  shownCast,
  shownCollectionId,
} from "./cast";
import { storedModelId } from "./chibi/id";
import { createGroup, groupName, groupOf, playableScripts } from "./groups";
import { renderHome } from "./home/index";
import { siteInfoButtons } from "./shell/site-info";
import { liftCurtain, lifting, lowerCurtain, settleLift } from "./home/lift";
import { view as homeView } from "./home/context";
import { pomodoroButton } from "./home/pomodoro-ui";
import { BackstageScene } from "./home/scene";
import { scriptLines } from "./home/script-play";
import { openScriptMenu } from "./home/script-menu";
import {
  assignLooks,
  HEAVY_KINDS,
  whoAppears,
  withinCapacity,
} from "./backstage";
import {
  allCharacters,
  deleteCharacter,
  isGroupId,
  type LineChoice,
  speakerColor,
  speakerNames,
  speaks,
  visibleCharacters,
} from "./characters";
import {
  type Field,
  moveLine,
  resolveLine,
  sortLines,
} from "./lines";
import type {
  CastSettings,
  Character,
  CharacterId,
  Collection,
  Group,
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
  readonly quotes = new QuoteLibrary(this.archive, () => this.data);
  private quoteVisit?: { settings: CastSettings; episode: number };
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
    const saved = loadData(this.archive.characters, this.archive.lineSpeakers);
    this.data = saved.data;
    if (saved.warning) {
      this.storageWritable = false;
      notify(saved.warning);
    }
    this.episode =
      this.character(this.cast().main)?.episodes[0] ??
      this.archive.episodes[0].episode;
    try {
      this.avatarLibrary = await AvatarLibrary.open();
      this.avatarLibrary.useCharacters(
        (id) => this.character(id),
        (id) => this.data.groups.find((group) => group.id === id)?.memberIds,
      );
      this.floating = new FloatingAvatarController(
        this.avatarLibrary,
        {
          // The backstage's off-stage lines, in its languages.
          drawQuote: (id) => this.quotes.draw(id, "both"),
          languages: () => backstageLanguages(this.data.settings),
        },
        () => this.render(),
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
    await readShare(this);
    if (this.page === "home") this.page = pageFromHash();
    window.addEventListener("popstate", () => {
      if (this.backstage && this.backstage.pomodoro.state.status !== "idle") {
        history.replaceState(null, "", location.pathname + location.search);
        return;
      }
      settleLift();
      this.page = pageFromHash();
      this.selected.clear();
      this.disposeModels();
      void this.refresh();
    });
    await this.refresh();
    // Started: data loaded and saved once. Tests wait for this before
    // editing saved data, so the startup save cannot overwrite their edits.
    document.documentElement.dataset.ready = "true";
    window.addEventListener("scroll", () => updateVisible(this), {
      passive: true,
    });
    window.addEventListener("resize", () => {
      closeOnResize();
      updateVisible(this);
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
      .addEventListener("change", (event) => importFile(this, event));
  }
  // Rebuilt after every save, since characters only change through saved data.
  private characterCache?: {
    all: Character[];
    shown: Character[];
    ids: Set<string>;
  };
  /** An original or self-written line's speakers, without loading its episode. */
  speakersOf = (id: string): readonly CharacterId[] =>
    this.data.userLines.find((line) => line.id === id)?.speakerIds ??
    this.archive.lineSpeakers.get(id) ??
    this.archive.lines.get(id)?.speakers ??
    [];
  chooseCollection(collection: Collection) {
    chooseCollection(this.data.settings, collection, this.speakersOf, this.characterLists().ids);
  }
  confirmDeleteCollection(collection: Collection) {
    confirmDelete(this, collection);
  }
  pickable(): Collection[] {
    return pickerCollections(this.data.settings, this.data.collections);
  }
  /** The cast as shown (cast.ts shownCast); change `data.settings`. */
  cast(): CastSettings {
    return shownCast(this.data.settings, this.characterLists().ids);
  }
  castIds(): CharacterId[] {
    return this.cast().cast;
  }
  expandedIds(): CharacterId[] {
    return expandedCast(this.cast());
  }
  isCast(id: string): boolean {
    return inCast(this.cast(), id);
  }
  private characterLists() {
    if (this.characterCache) return this.characterCache;
    const visible = visibleCharacters(this.archive.characters, this.data);
    // 「属性关闭」: no built-in is offered anywhere (CHARACTER_PAGE_V2.md §1).
    const shown = gintamaShown(this.data.settings)
      ? visible
      : visible.filter((c) => c.origin !== "builtin");
    return (this.characterCache = {
      all: allCharacters(this.archive.characters, this.data),
      shown,
      ids: new Set(shown.map((c) => c.id)),
    });
  }
  /**
   * Characters offered in pickers and lists: hidden built-ins left out, and
   * every built-in while 「属性关闭」.
   */
  characters(): Character[] {
    return this.characterLists().shown;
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
    this.quotes.invalidateCollections();
    // A character no longer offered (a built-in while 「属性关闭」, a hidden
    // or deleted one), or a group whose members changed, leaves the
    // floating window.
    const floating = this.floating?.getState();
    if (
      floating &&
      "characterId" in floating &&
      !this.mayFloat(floating.characterId)
    )
      this.floating?.close();
    if (!this.storageWritable) {
      notify("本地存储尚未恢复；请导出备份后再刷新。");
      return;
    }
    try {
      saveData(this.savedData());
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
    const main = this.cast().main;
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
    const expanded = this.expandedIds();
    return line.speakers.some((id) => expanded.includes(id));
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
    // 「属性关闭」: the original is not shown; its reader (a reload, the
    // browser's back button) returns home.
    if (this.page !== "home" && shownCollectionId(this.data.settings) === null)
      this.page = "home";
    if (this.page === "home" && this.quoteVisit) {
      this.data.settings = this.savedData().settings;
      this.episode = this.quoteVisit.episode;
      this.quoteVisit = undefined;
      this.revealed.clear();
    }
    try {
      const collection = this.collection();
      if (this.page === "home") {
        // Backstage prepares its lines separately without blocking the page.
      } else if (collection.type === "orig")
        this.episodeLines = await this.archive.load(this.episode);
      else
        await this.archive.resolve(collection.lines ?? [], this.data.locations);
      if (request !== this.request) return;
      this.render();
      if (focusId) requestAnimationFrame(() => {
        if (request === this.request) this.jump(focusId);
      });
    } catch (error) {
      if (request !== this.request) return;
      this.renderNav();
      root.replaceChildren(element("p", "empty error", String(error)));
      root.append(
        button(
          "重试",
          () => {
            void this.refresh(focusId);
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
    brand.append(brandMark());
    brand.href = location.pathname + location.search;
    brand.onclick = (event) => {
      event.preventDefault();
      this.goHome();
    };
    nav.append(
      brand,
      button("← 角色后台", () => this.goHome(), "nav-link"),
      //element("span", "nav-caption", "WHO SAYS WHAT / 銀魂"),
      siteInfoButtons("nav-info"),
    );
  }
  /** Home's 「导入」 (doc/CHARACTER_PAGE_V2.md): a backup or a collection. */
  importAll() {
    document.querySelector<HTMLInputElement>("#import-file")!.click();
  }
  /** Home's 「导出全部」. */
  exportAll() {
    download(this.data, "whosayswhat-backup.json");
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
  /** In the floating window now, itself or with its group (the roster marks it 「浮窗中」). */
  isFloating(id: CharacterId): boolean {
    return this.floatingIds().has(id);
  }
  /**
   * Who is in the floating window: its character, or a group with its
   * members (they leave the veranda with it and come back when it closes).
   */
  floatingIds(): Set<string> {
    const state = this.floating?.getState();
    if (state?.status !== "open") return new Set();
    const group = this.data.groups.find((g) => g.id === state.characterId);
    return new Set([state.characterId, ...(group?.memberIds ?? [])]);
  }
  /**
   * Whether this one may stay in the floating window: a character the lists
   * offer, or a group still there whose members are all offered and none
   * on stage (otherwise the backstage would split it too).
   */
  private mayFloat(id: string): boolean {
    const ids = this.characterLists().ids;
    if (!isGroupId(id as CharacterId)) return ids.has(id as CharacterId);
    const group = this.data.groups.find((g) => g.id === id);
    const cast = new Set<string>(this.castIds());
    return !!group && group.memberIds.every((m) => ids.has(m) && !cast.has(m));
  }
  /** A group as one figure: its id, its name, its members' colours mixed. */
  groupLook(group: Group): { id: CharacterId; name: string; color: string } {
    const [one, two] = group.memberIds.map((id) => this.character(id));
    return {
      id: group.id as string as CharacterId,
      name: groupName(group, (id) => this.character(id)?.name),
      color:
        one && two
          ? `color-mix(in oklab, ${one.color}, ${two.color})`
          : (one ?? two)?.color ?? "#888888",
    };
  }
  /** Hidden built-ins, for the home roster's 「已隐藏 N」. */
  hiddenCharacters(): Character[] {
    // 「属性关闭」: hidden built-ins are out of sight like the rest.
    if (!gintamaShown(this.data.settings)) return [];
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
   * keeps its choices (the capacity pick, the switch button's looks) across
   * redraws.
   */
  showBackstage(host: HTMLElement) {
    const library = this.avatarLibrary;
    if (!library) return;
    const backstage = (this.backstage ??= new BackstageScene(library, {
      // The lantern (CHARACTER_PAGE_V2 §3 "Floating window").
      canFloat: () => this.floating?.supported ?? false,
      // A group figure floats by its group's id (guide step 10e).
      float: (id, modelId) => {
        const group = isGroupId(id)
          ? this.data.groups.find((g) => g.id === id)
          : undefined;
        const character = group ? this.groupLook(group) : this.character(id);
        if (!this.floating || !character) return Promise.resolve(false);
        return this.floating
          .open(character, { modelId, stateId: null, motionId: null })
          .then(
            () => true,
            (error) => {
              notify(error instanceof Error ? error.message : String(error));
              return false;
            },
          );
      },
      // The nameplate opens the roster at the character's row; a group
      // figure's opens the group's card (guide step 10e).
      plate: (id) => {
        if (isGroupId(id)) {
          homeView.card = id;
          homeView.pinned = false;
          homeView.highlight = null;
        } else {
          homeView.card = null;
          homeView.pinned = true;
          homeView.highlight = id;
        }
        this.redraw();
      },
      // 上场: on stage, so off the veranda.
      cast: (id) => {
        addToCast(this.data.settings, id);
        this.changed();
      },
      drawQuote: (id, partner) => {
        const group = partner ? groupOf(this.data.groups, id, partner) : undefined;
        return this.quotes.draw(id, "both", group?.id);
      },
      openQuote: (quote) => this.openQuote(quote),
      // Groups (guide step 10c): the heart after a bump makes one.
      grouped: (a, b) => !!groupOf(this.data.groups, a, b),
      // 「播放」 on the group figure: the group's scripts (doc/FEAT_SCRIPT.md).
      playable: (id) =>
        (isGroupId(id) ? playableScripts(this.data, id) : []).map((script) => ({
          id: script.id,
          name: script.name,
          lines: script.lines?.length ?? 0,
        })),
      chooseScript: openScriptMenu,
      script: async (id, chosen) => {
        const scripts = isGroupId(id) ? playableScripts(this.data, id) : [];
        const script = scripts.find((s) => s.id === chosen);
        return script ? scriptLines(this.data, script, library) : [];
      },
      // Build the stack from the group's own member order, whichever way they met.
      groupFigure: (a, b) => {
        const group = groupOf(this.data.groups, a, b);
        if (!group) return undefined;
        const model = library.defaultFor(group.id);
        if (!model) return undefined;
        return {
          ...this.groupLook(group),
          model,
          models: [model.id],
        };
      },
      makeGroup: (a, b) => {
        createGroup(
          this.data,
          [a, b],
          this.characters().map((c) => c.id),
          (id) => this.character(id)?.name,
        );
        this.changed();
      },
    }));
    backstage.mount(host);
    host.append(pomodoroButton(backstage));
    const settings = this.data.settings;
    backstage.setLanguages(backstageLanguages(settings));
    const appearing = whoAppears(this.characters(), {
      cast: new Set(this.castIds()),
      floating: this.floatingIds(),
      showGintama: gintamaShown(settings),
    });
    const visit = backstage.visit;
    visit.pick = withinCapacity(
      appearing.map((c) => c.id),
      visit.pick,
      Math.random,
    );
    const picked = appearing.filter((c) => visit.pick!.includes(c.id));
    this.quotes.prepare(picked.map((c) => c.id));
    const isHeavy = (owner: string, modelId: string) =>
      HEAVY_KINDS.has(library.get(modelId, owner)?.kind ?? "");
    // Each character's models in the card's order (the chibi first), as
    // saved: what its switch button goes through.
    const modelsOf = (id: CharacterId) => {
      const all = library.list(id);
      return [
        ...all.filter((m) => m.source === "chibi"),
        ...all.filter((m) => m.source !== "chibi"),
      ].map((m) => storedModelId(m.id));
    };
    const figures = picked.map((c) => ({ id: c.id, models: modelsOf(c.id) }));
    // The open card's character, if a character's card is open (a group's
    // card has no figure beside it).
    const card = homeView.card && !isGroupId(homeView.card) ? homeView.card : null;
    // Each figure's own look; the open card's character claims a heavy slot first.
    visit.looks = assignLooks(figures, visit.looks, isHeavy, {
      priority: card,
    });
    // The figure beside the open card shows the model last clicked on the
    // card (its heavy slot first, another figure's chibi standing in if
    // need be); once the card closes, its own look again.
    if (visit.preview && visit.preview.id !== card) visit.preview = undefined;
    const preview = visit.preview;
    const shown = preview
      ? assignLooks(figures, new Map(visit.looks).set(preview.id, preview.look), isHeavy, {
          priority: card,
        })
      : visit.looks;
    backstage.update(
      picked.flatMap((c) => {
        const model =
          library.get(shown.get(c.id), c.id) ?? library.get("chibi", c.id);
        return model
          ? [
              {
                id: c.id,
                name: c.name,
                color: c.color,
                model,
                models: figures.find((f) => f.id === c.id)!.models,
                noBaseModelIds: c.noBaseModelIds,
              },
            ]
          : [];
      }),
      card,
      homeView.dropping,
    );
    homeView.dropping = null;
  }
  /** Follow a quote with the reader's usual automatic collection members. */
  openQuote(quote: ReaderQuote) {
    if (this.page !== "home") return;
    const target = this.quotes.readerTarget(quote);
    if (!target || !this.characterLists().ids.has(quote.speaker)) {
      notify("这句台词已不可用");
      return;
    }
    this.quoteVisit = { settings: this.data.settings, episode: this.episode };
    this.data.settings = {
      ...this.data.settings,
      cast: [],
      main: null,
    };
    this.chooseCollection(this.collection(target.collectionId));
    addToCast(this.data.settings, quote.speaker);
    this.data.settings.main = quote.speaker;
    if ("episode" in target) this.episode = target.episode;
    this.start(target.lineId);
  }
  /** Keep edits made in the reader, but save the backstage selection. */
  private savedData(): ReaderData {
    if (!this.quoteVisit) return this.data;
    const { settings } = this.quoteVisit;
    if (this.data.collections.some((c) => c.id === settings.collectionId))
      return { ...this.data, settings };
    // The collection selected backstage may have been deleted in the reader.
    return { ...this.data, settings: { ...settings, collectionId: "orig" } };
  }
  /** A model clicked on the open card: the figure beside the card shows it (showBackstage). */
  previewModel(id: CharacterId, modelId: string) {
    if (this.backstage) this.backstage.visit.preview = { id, look: storedModelId(modelId) };
  }
  /**
   * 「开始」: the selected collection in text mode. From home the curtain
   * lifts while its lines load (home/lift.ts); a click while it moves waits.
   */
  start(focusId?: string) {
    if (lifting() || (this.backstage && this.backstage.pomodoro.state.status !== "idle")) return;
    const go = () => {
      if (this.data.settings.foldedSpeakers?.length) {
        delete this.data.settings.foldedSpeakers;
        this.persist();
      }
      this.mode = "text";
      this.current = 0;
      this.revealed.clear();
      if (focusId) this.revealed.add(focusId);
      return this.navigate("read", focusId);
    };
    if (this.page === "home")
      void liftCurtain({ root, nav }, () => this.preload(), go);
    else void go();
  }
  /** 「角色后台」 in the reader: home, the curtain coming down over it. */
  goHome() {
    if (lifting() || this.page === "home") return;
    void lowerCurtain({ root, nav }, () => this.navigate("home"));
  }
  /** The reading data of the selected collection, fetched ahead (cached). */
  preload(): Promise<unknown> {
    const collection = this.collection();
    return collection.type === "orig"
      ? this.archive.load(this.episode)
      : this.archive.resolve(collection.lines ?? [], this.data.locations);
  }
  navigate(page: Page, focusId?: string): Promise<void> {
    this.editingLine = null;
    this.page = page;
    this.selected.clear();
    this.disposeModels();
    window.scrollTo(0, 0);
    return this.refresh(focusId);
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
    if (this.page !== "home") {
      this.backstage?.leave();
      this.quotes.clear();
    }
    if (this.page === "home") {
      root.classList.remove("stage-mode");
      this.shown = [];
      root.append(renderHome(this));
      renderSelection(this);
      refreshPopoverAnchor();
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
    requestAnimationFrame(() => updateVisible(this));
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
      bindAvatarDrag(this, avatar, characterId, () =>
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
  /** Text mode: the fixed header, its progress, then the paper. */
  renderReader() {
    // Stage mode draws its own compact row and progress (reader/stage.ts).
    if (this.mode === "stage") return renderStage(this);
    root.append(renderHeader(this));
    renderProgress(this);
    root.append(renderText(this));
  }
  /** A collection's size as menus show it: the original counts every episode. */
  lineCount(c: Collection): number {
    return c.type === "orig"
      ? this.archive.episodes.reduce((n, e) => n + e.counts.spoken_lines, 0)
      : (c.lines?.length ?? 0);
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
    return structuredClone(this.savedData());
  }
  undo(before: ReaderData, selected: string[] = []) {
    if (this.quoteVisit) before.settings = this.data.settings;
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
    updateVisible(this);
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
      updateProgress(this);
    } else {
      this.contextReveals.get(id)?.();
      const row = [
        ...document.querySelectorAll<HTMLElement>(".reading-line"),
      ].find((r) => r.dataset.id === this.shown[index].id);
      row?.scrollIntoView({ block: "center", behavior: "instant" });
      if (row && this.quoteVisit) {
        row.tabIndex = -1;
        row.focus({ preventScroll: true });
      }
      row?.classList.add("search-hit");
      setTimeout(() => row?.classList.remove("search-hit"), 1600);
    }
  }
  disposeModels() {
    this.avatarStage?.hide();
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
