import "./style.css";
import { Archive, plainJapanese, time } from "./data";
import { button, element, highlighted, ruby } from "./dom";
import {
  closeOverlay,
  notify,
  openModal,
  openPopover,
  refreshPopoverAnchor,
} from "./overlay";
import {
  defaultDisplay,
  ensurePools,
  initialData,
  loadData,
  newCollection,
  newId,
  noteFor,
  saveData,
  sortedWithCustomAnchors,
  validateData,
} from "./store";
import { FloatingAvatarController } from "./floating/controller";
import { AvatarLibrary } from "./avatar/library";
import type { AvatarStage, StageAvatar } from "./avatar-ui/stage";
import {
  avatarPreferences,
  collectionDefault,
  removeModelReferences,
  resolveAppearances,
  resolveAppearance,
  selectLineModel,
  selectLineState,
  selectLineMotion,
} from "./avatar/appearance";
import type { ResolvedAppearance } from "./avatar/appearance";
import { appearanceLabel, openAvatarPicker } from "./avatar-ui/picker";
import { thumbnail } from "./avatar-ui/thumbnails";
import {
  collectionUnits,
  dialogueSteps,
  foldContext,
  memberIds,
} from "./reading";
import { hasOverlay } from "./overlay";
import { addToCast, castIds, inCast, setMain, toggleOther } from "./cast";
import { allCharacters, visibleCharacters } from "./characters";
import type {
  Character,
  Collection,
  CustomLine,
  Display,
  Line,
  ReaderData,
  Source,
  ReadingUnit,
  DialogueStep,
} from "./types";

const sources: Record<Source, string> = {
  custom: "原创",
  anime: "动画原作",
  manga: "漫画",
  fan: "同人",
  other: "其他",
};
const root = document.querySelector<HTMLElement>("#app")!;
const nav = document.querySelector<HTMLElement>("#nav")!;
const bar = document.querySelector<HTMLElement>("#action-bar")!;

class ReaderApp {
  archive = new Archive();
  data!: ReaderData;
  page: "read" | "edit" = "read";
  mode: "text" | "stage" = "text";
  reading = "orig";
  editing = "orig";
  episode = 1;
  episodeLines: Line[] = [];
  shown: Line[] = [];
  selected = new Set<string>();
  lastSelected: string | null = null;
  current = 0;
  private stageEnded = false;
  visible: number[] = [];
  revealed = new Set<string>();
  request = 0;
  storageWritable = true;
  private avatarResolutions = new Map<
    string,
    Map<string, ResolvedAppearance>
  >();
  private avatarLibrary?: AvatarLibrary;
  private avatarStage?: AvatarStage;
  private floating?: FloatingAvatarController;
  private cancelAvatarDrag?: () => void;
  private openingStage?: Promise<AvatarStage>;
  private progress: HTMLElement | null = null;
  private units: ReadingUnit[] = [];
  private steps: DialogueStep[] = [];
  private trailingAnnotations: Line[] = [];
  private contextOpen = new Set<string>();
  private editorContextOpen = new Set<string>();
  private contextReveals = new Map<string, () => void>();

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
      this.avatarLibrary.useDefaults(
        (id) => this.character(id)?.defaultModelId,
      );
      this.floating = new FloatingAvatarController(this.avatarLibrary, () =>
        this.render(),
      );
      this.avatarLibrary.subscribe((change) => {
        this.avatarResolutions.clear();
        if (change === "states") this.render();
        else this.refreshAvatarThumbnails();
      });
    } catch (error) {
      notify(`头像库未能打开：${String(error)}。台词仍可阅读。`);
    }
    if (this.storageWritable) this.persist();
    window.addEventListener("pagehide", (event) => {
      this.floating?.close();
      if (!event.persisted) {
        this.floating?.dispose();
        this.avatarStage?.dispose();
        this.avatarLibrary?.dispose();
      } else this.avatarStage?.hide();
    });
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) this.render();
    });
    await this.readShare();
    await this.refresh();
    window.addEventListener("scroll", () => this.updateVisible(), {
      passive: true,
    });
    window.addEventListener("resize", () => {
      closeOverlay();
      this.updateVisible();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        this.selected.clear();
        this.renderSelection();
      }
    });
    document
      .querySelector<HTMLInputElement>("#import-file")!
      .addEventListener("change", (event) => this.importFile(event));
  }
  // Rebuilt after every save, since characters only change through saved data.
  private characterCache?: { all: Character[]; visible: Character[] };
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
  collection(id = this.page === "read" ? this.reading : this.editing) {
    return (
      this.data.collections.find((c) => c.id === id) ?? this.data.collections[0]
    );
  }
  persist() {
    this.characterCache = undefined;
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
  remember(ids: string[]) {
    for (const id of ids) {
      const line = this.archive.lines.get(id);
      if (line?.episode) this.data.locations[id] = line.episode;
    }
  }
  line(id: string): Line {
    const custom = this.data.userLines.find((l) => l.id === id);
    if (custom)
      return {
        id,
        kind: custom.kind,
        ja: custom.ja,
        zh: custom.zh,
        speakers: [...custom.speakerIds],
        start: 0,
        end: 0,
        scene: "自写",
        custom: true,
        source: custom.source,
      };
    return (
      this.archive.lines.get(id) ?? {
        id,
        ja: "这句台词已不存在",
        zh: "",
        speakers: [],
        start: 0,
        end: 0,
        scene: "",
        missing: true,
      }
    );
  }
  name(line: Line) {
    return (
      line.speakers
        .map((id) => this.character(id)?.name ?? "未标注")
        .join("・") || "未标注"
    );
  }
  color(line: Line) {
    return this.character(line.speakers[0])?.color ?? "#686966";
  }
  isMain(line: Line) {
    const main = this.data.settings.main;
    return !!main && line.speakers.includes(main);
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
        this.character(id) && inCast(this.data.settings, id),
    );
  }
  focused(line: Line) {
    return (
      memberIds(line).some((id) => this.revealed.has(id)) ||
      this.hasSelectedSpeaker(line)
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
      if (collection.type === "orig")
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
    const brand = element("a", "brand", "銀魂台詞");
    brand.href = "#";
    brand.onclick = (event) => {
      event.preventDefault();
      this.page = "read";
      void this.refresh();
    };
    const read = button(
      "阅读",
      () => this.navigate("read"),
      `nav-link ${this.page === "read" ? "active" : ""}`,
    );
    const edit = button(
      `我的台词集 ${this.data.collections.filter((collection) => collection.type !== "pool").length}`,
      () => this.navigate("edit"),
      `nav-link ${this.page === "edit" ? "active" : ""}`,
    );
    nav.append(
      brand,
      read,
      edit,
      element("span", "nav-caption", "WHO SAYS WHAT / 銀魂"),
    );
  }
  navigate(page: "read" | "edit") {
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
    this.renderNav();
    root.replaceChildren();
    root.classList.toggle(
      "stage-mode",
      this.page === "read" && this.mode === "stage",
    );
    this.units = this.readingUnits();
    const sequence = dialogueSteps(this.units);
    this.steps = sequence.steps;
    this.trailingAnnotations = sequence.trailing;
    this.shown =
      this.page === "read"
        ? this.steps.map((step) => step.line)
        : this.displayLines();
    if (this.page === "read") this.renderReader();
    else this.renderEditor();
    this.renderSelection();
    refreshPopoverAnchor();
    requestAnimationFrame(() => this.updateVisible());
  }
  avatar(line: Line, onClick: (event: MouseEvent) => void, editing = false) {
    const characterId = line.speakers[0];
    const appearance =
      characterId && this.avatarLibrary
        ? this.resolveAvatar(line.id, characterId)
        : undefined;
    const library = this.avatarLibrary;
    const defaultModel = library
      ? collectionDefault(this.collection(), characterId, library)
      : undefined;
    const avatar = button(
      "",
      onClick,
      `avatar ${line.custom || line.speakerSource === "guess" ? "dashed" : ""}`,
      `${this.name(line)}${editing ? "：模型与状态" : "：逐句阅读"}`,
    );
    if (editing) avatar.dataset.uiKey = `editor-avatar:${line.id}`;
    avatar.style.setProperty("--character", this.color(line));
    avatar.append(
      thumbnail(
        editing ? appearance?.model : defaultModel,
        this.name(line).slice(0, 1),
      ),
    );
    if (editing) {
      const state = appearance?.model?.states.find(
        (item) => item.id === appearance.stateId,
      );
      const badge = element("span", "emotion-badge", state?.emoji ?? "◌");
      badge.title = state?.label ?? "模型默认状态";
      avatar.append(badge);
    }
    if (!editing && characterId) {
      avatar.classList.toggle(
        "avatar-detached",
        this.floating?.isFloating(characterId) ?? false,
      );
      this.bindAvatarDrag(avatar, characterId, () =>
        this.resolveAvatar(line.id, characterId),
      );
    }
    return avatar;
  }
  avatarOrder(characterId: string): string[] {
    if (this.collection().type === "orig")
      return (this.archive.characterLines.get(characterId) ?? []).map(
        (line) => line.uuid,
      );
    return this.collection().lines ?? [];
  }
  resolveAvatar(uuid: string, characterId: string): ResolvedAppearance {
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
      characterId?: string;
      side?: "left" | "right";
      rings?: boolean;
      defaults?: boolean;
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
      this.line(id).speakers.includes(characterId),
    );
    const uuid = relevant[0] ?? ids[0] ?? "";
    const read = () =>
      options.defaults
        ? {
            ...this.resolveAvatar(uuid, characterId),
            model: collectionDefault(collection, characterId, library),
            source: collection.avatars?.defaults[characterId]
              ? ("collection" as const)
              : ("site" as const),
          }
        : this.resolveAvatar(uuid, characterId);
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
        defaultModel: options.defaults,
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
            if (options.defaults) {
              const defaults = avatarPreferences(collection).defaults;
              if (modelId) defaults[characterId] = modelId;
              else delete defaults[characterId];
            } else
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
                    this.line(id).speakers.includes(characterId) &&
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
        remove: async (modelId) => {
          await library.delete(modelId);
          removeModelReferences(this.data, modelId);
          closeOverlay();
          this.persist();
          this.render();
          notify("已删除模型及其引用");
        },
      },
      options.rings,
    );
  }
  collectionMenu(anchor: HTMLElement, editing: boolean) {
    const menu = element("div", "collection-menu");
    const current = editing ? this.editing : this.reading;
    for (const [type, title] of [
      ["orig", "原作"],
      ["pool", "台下台词"],
      ["user", "我的台词集"],
    ]) {
      if (editing && type === "pool") continue;
      menu.append(element("p", "menu-heading", title));
      const collections = this.data.collections.filter(
        (c) =>
          c.type === type && (editing || c.type !== "pool" || c.lines?.length),
      );
      for (const c of collections) {
        const count =
          c.type === "orig"
            ? this.archive.episodes.reduce(
                (n, e) => n + e.counts.spoken_lines,
                0,
              )
            : (c.lines?.length ?? 0);
        const pick = button(
          `${c.name}　${count}`,
          () => {
            if (editing) this.editing = c.id;
            else this.reading = c.id;
            this.current = 0;
            this.selected.clear();
            this.revealed.clear();
            window.scrollTo(0, 0);
            void this.refresh();
          },
          "menu-item",
        );
        pick.setAttribute("aria-current", String(c.id === current));
        menu.append(pick);
      }
    }
    if (editing)
      menu.append(
        button("＋ 新建台词集", () => this.createCollection(), "menu-item"),
      );
    openPopover(anchor, menu);
  }
  renderReader() {
    const collection = this.collection();
    const header = element("header", "reader-header");
    const row = element("div", "reader-title-row");
    const titleGroup = element("div", "title-group");
    const title = button(
      `${collection.name} ▾`,
      () => this.collectionMenu(title, false),
      "collection-title",
    );
    titleGroup.append(
      title,
      element(
        "span",
        "muted",
        collection.type === "orig"
          ? `第 ${this.episode} 集`
          : `${this.shown.length} 条对话`,
      ),
    );
    const tools = element("div", "reader-tools");
    const people = button(
      "",
      () => this.peoplePanel(people),
      "tool people-trigger",
      "角色选择",
    );
    people.dataset.uiKey = "people";
    const active = this.characters().filter((c) =>
      inCast(this.data.settings, c.id),
    );
    active.sort(
      (a, b) =>
        Number(b.id === this.data.settings.main) -
        Number(a.id === this.data.settings.main),
    );
    for (const c of active.slice(0, 5)) {
      const icon = element("span", "mini-avatar", c.name[0]);
      icon.style.background = c.color;
      people.append(icon);
    }
    people.append(`${active.length > 5 ? ` +${active.length - 5}` : ""} ▾`);
    const search = button(
      "⌕",
      () => this.openSearch(),
      "tool search-trigger",
      "搜索台词",
    );
    const display = button(
      "Aa",
      () => this.displayPanel(display),
      "tool",
      "显示设置",
    );
    display.dataset.uiKey = "display";
    const switcher = element("div", "mode-switch");
    const text = button("☰", () => this.setMode("text"), "tool", "文字模式");
    const stage = button("▣", () => this.setMode("stage"), "tool", "逐句模式");
    text.setAttribute("aria-pressed", String(this.mode === "text"));
    stage.setAttribute("aria-pressed", String(this.mode === "stage"));
    switcher.append(text, stage);
    tools.append(people, search, display, switcher);
    row.append(titleGroup, tools);
    header.append(row);
    this.progress = element("div", "progress");
    header.append(this.progress);
    root.append(header);
    this.renderProgress();
    if (this.mode === "stage") this.renderStage();
    else this.renderText();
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
          toggleOther(this.data.settings, c.id);
          update("others", c.id);
        },
        "person",
      );
      pick.dataset.characterId = c.id;
      pick.style.setProperty("--character", c.color);
      pick.setAttribute(
        "aria-pressed",
        String(inCast(this.data.settings, c.id)),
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
    if (collection.type === "orig") {
      const episodeBar = element("div", "episode-bar");
      episodeBar.setAttribute("aria-label", "按集数浏览");
      const activeCharacters = this.characters().filter((c) =>
        inCast(this.data.settings, c.id),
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
          part.style.height = `${((counts[c.id] ?? 0) / maximum) * 46}px`;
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
      const previous = button(
        "上一集",
        () => this.adjacentEpisode(-1),
        "text-button",
      );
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
      legend.append(
        previous,
        select,
        element("span", "progress-caption", "柱高 = 所选角色的已标注台词量"),
        button("下一集", () => this.adjacentEpisode(1), "text-button"),
      );
      this.progress.append(legend);
    }
    if (collection.type !== "orig" || this.mode === "stage") {
      const lineBar = element("div", "line-bar");
      lineBar.classList.toggle("dense", this.shown.length > 100);
      for (const [index, line] of this.shown.entries()) {
        const cell = button(
          "",
          () => this.jump(line.id),
          "line-tick",
          `第 ${index + 1} 条对话：${this.name(line)}`,
        );
        cell.style.background = this.color(line);
        cell.dataset.index = String(index);
        lineBar.append(cell);
      }
      this.progress.append(
        lineBar,
        element("div", "line-progress-label muted"),
      );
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
          ? `${this.collection().type === "orig" ? `第 ${this.episode} 集 · ` : ""}${this.stageEnded ? `已结束 · 共 ${this.shown.length} 条对话` : `第 ${this.shown.length ? this.current + 1 : 0} / ${this.shown.length} 条对话`}`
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
    this.reading = "orig";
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
  body(line: Line, translation = true) {
    const collection = this.collection();
    const note = [
      ...new Set(
        memberIds(line)
          .map((id) => noteFor(this.data, collection, id))
          .filter(Boolean),
      ),
    ].join("\n");
    const display = collection.display;
    const parts: { key: keyof Display; text: string }[] = [
      { key: "ja", text: line.ja },
      { key: "zh", text: translation ? line.zh : "" },
      { key: "note", text: note },
    ];
    let visible = parts.filter((p) => p.text && display[p.key]);
    if (!visible.length) {
      const fallback = parts.find((p) => p.text);
      if (fallback) visible = [fallback];
    }
    const content = element("div", "line-body");
    for (const part of visible) {
      const paragraph = element(
        "p",
        `${part.key} ${part.key === "zh" && !visible.some((p) => p.key === "ja") ? "primary-text" : ""}`,
      );
      paragraph.lang = part.key === "ja" ? "ja" : "zh-CN";
      if (part.key === "ja") paragraph.append(ruby(part.text));
      else paragraph.textContent = part.text;
      if (part.key === "zh" && (line.confidence ?? 1) < 0.5) {
        paragraph.classList.add("doubtful");
        paragraph.append(element("small", "alignment-warning", "翻译对齐可疑"));
      }
      if (
        part.key === "note" &&
        collection.type !== "orig" &&
        memberIds(line).every((id) => !(id in collection.notes))
      )
        paragraph.classList.add("inherited");
      content.append(paragraph);
    }
    return content;
  }
  translationVisible(line: Line) {
    return (
      !line.group ||
      this.shown.filter((item) => item.group === line.group).at(-1)?.id ===
        line.id
    );
  }
  renderText() {
    const section = element(
      "main",
      `reading-content ${castIds(this.data.settings).length <= 1 ? "single-speaker" : ""}`,
    );
    if (this.collection().type === "orig") {
      const info = this.archive.episodes.find(
        (e) => e.episode === this.episode,
      )!;
      section.append(
        element(
          "div",
          "episode-divider",
          `第 ${this.episode} 集　${info.netflix_episode}`,
        ),
      );
    }
    if (!this.units.length) {
      const empty = element("div", "empty");
      empty.append(
        element("h2", "", "这里还没有相关台词"),
        element(
          "p",
          "muted",
          this.collection().type === "orig"
            ? "此集没有所选角色的已标注台词。可以切换集数或角色。"
            : "在阅读页选择台词加入，或到「我的台词集」自己写一句。",
        ),
      );
      if (this.collection().type === "orig") {
        const next = this.archive.episodes.find(
          (e) =>
            e.episode > this.episode &&
            this.characters().some(
              (c) =>
                inCast(this.data.settings, c.id) &&
                c.episodes.includes(e.episode),
            ),
        );
        if (next)
          empty.append(
            button(
              `下一集相关对话 · 第 ${next.episode} 集`,
              () => {
                void this.setEpisode(next.episode);
              },
              "primary",
            ),
          );
      }
      section.append(empty);
    }
    this.contextReveals.clear();
    const blocks = foldContext(
      this.units,
      (line) => this.focused(line),
      (line) => this.hasSelectedSpeaker(line),
    );
    let scene = "";
    for (const block of blocks) {
      const line = block.kind === "context" ? block.units[0].line : block.line;
      if (this.collection().type === "orig" && scene !== line.scene) {
        scene = line.scene;
        const related = this.units
          .map((item) => item.line)
          .filter((item) => item.scene === scene);
        section.append(
          element(
            "div",
            "scene-divider",
            `${scene}　${time(related[0].start)} – ${time(related[related.length - 1].end)}`,
          ),
        );
      }
      if (block.kind === "annotation")
        section.append(this.annotationBox(block.members));
      else if (block.kind === "context")
        section.append(this.contextBlock(block.units));
      else section.append(this.renderLine(block.line));
    }
    root.append(section);
  }
  renderLine(line: Line) {
    const index = this.shown.findIndex((item) => item.id === line.id);
    const row = element(
      "article",
      `reading-line ${this.isMain(line) ? "main-side" : "other-side"}`,
    );
    row.dataset.id = line.id;
    row.dataset.members = JSON.stringify(memberIds(line));
    row.dataset.index = String(index);
    row.style.setProperty("--character", this.color(line));
    const avatar = this.avatar(line, () => {
      this.current = index;
      this.mode = "stage";
      this.render();
      window.scrollTo(0, 0);
    });
    const area = element("div", "line-area");
    const nameRow = element("div", "line-name");
    nameRow.append(element("strong", "", this.name(line)));
    if (line.custom || line.speakerSource === "guess")
      nameRow.append(element("small", "tag", line.custom ? "自写" : "推测"));
    const meta = element(
      "span",
      "hover-meta",
      line.custom
        ? sources[line.source ?? "custom"]
        : `第 ${line.episode} 集 · ${line.scene} · ${time(line.start)}`,
    );
    const stateAppearance =
      line.speakers[0] && this.avatarLibrary
        ? this.resolveAvatar(line.id, line.speakers[0])
        : undefined;
    const state = stateAppearance?.model?.states.find(
      (state) => state.id === stateAppearance.stateId,
    );
    const em = button(
      state?.emoji ?? "◌",
      () => this.openAppearance(em, memberIds(line)),
      "emotion-button hover-meta",
      "选择模型状态",
    );
    em.dataset.uiKey = `line-state:${line.id}`;
    nameRow.append(meta, em);
    const bubble = element("div", "bubble");
    bubble.tabIndex = 0;
    bubble.setAttribute("role", "button");
    bubble.setAttribute("aria-label", `选择台词：${plainJapanese(line.ja)}`);
    const showTranslation = this.translationVisible(line);
    bubble.append(this.body(line, showTranslation));
    if (
      line.group &&
      showTranslation &&
      (memberIds(line).length > 1 ||
        this.shown.filter((l) => l.group === line.group).length > 1)
    )
      bubble.append(element("small", "shared-label", "以上台词共享本组翻译"));
    bubble.addEventListener("mousedown", (event) => {
      if (event.shiftKey) event.preventDefault();
    });
    bubble.addEventListener("click", (event) => {
      if (window.getSelection()?.toString()) return;
      this.toggleSelection(line.id, event.shiftKey);
    });
    bubble.addEventListener("keydown", (event) => {
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        this.toggleSelection(line.id, event.shiftKey);
      }
    });
    this.longPress(area);
    area.append(nameRow, bubble);
    row.append(avatar, area);
    return row;
  }
  annotationBox(lines: Line[], className = "") {
    const box = element("aside", `annotation-box ${className}`);
    box.setAttribute("aria-label", "字幕注记（只读）");
    for (const line of lines) {
      const text = element("p", "");
      text.lang = "ja";
      text.append(ruby(line.ja));
      box.append(text);
    }
    return box;
  }
  contextBlock(units: ReadingUnit[]) {
    const details = element("details", "context-block");
    const key = units[0].line.id;
    const count = units.reduce(
      (sum, item) => sum + (item.kind === "dialogue" ? item.members.length : 0),
      0,
    );
    const annotations = units.reduce(
      (sum, item) =>
        sum + (item.kind === "annotation" ? item.members.length : 0),
      0,
    );
    const label = count
      ? `其他对话 · ${count} 句${annotations ? ` · ${annotations} 条注记` : ""}`
      : `字幕注记 · ${annotations} 条`;
    const summary = element(
      "summary",
      "context-summary",
      `${label} · ${time(units[0].line.start)}–${time(units.at(-1)!.line.end)}`,
    );
    const hint = element(
      "small",
      "context-hint",
      matchMedia("(hover: none)").matches ? "轻触展开" : "悬停预览 · 点击展开",
    );
    summary.append(hint);
    const content = element("div", "context-content");
    let built = false;
    const populate = () => {
      if (!built) {
        content.append(
          ...units.map((item) =>
            item.kind === "annotation"
              ? this.annotationBox(item.members)
              : this.renderLine(item.line),
          ),
        );
        built = true;
        this.renderSelection();
      }
    };
    const reveal = () => {
      details.open = true;
      this.contextOpen.add(key);
      populate();
    };
    for (const item of units)
      for (const id of memberIds(item.line))
        this.contextReveals.set(id, reveal);
    details.append(summary, content);
    details.addEventListener("toggle", () => {
      hint.textContent = details.open
        ? "点击收起"
        : matchMedia("(hover: none)").matches
          ? "轻触展开"
          : "悬停预览 · 点击展开";
      if (details.open) {
        this.contextOpen.add(key);
        populate();
      } else this.contextOpen.delete(key);
      this.updateVisible();
    });
    if (this.contextOpen.has(key)) reveal();
    let openTimer: ReturnType<typeof setTimeout>,
      closeTimer: ReturnType<typeof setTimeout>;
    const cancel = () => {
      clearTimeout(openTimer);
      clearTimeout(closeTimer);
    };
    const closeSoon = () => {
      clearTimeout(openTimer);
      closeTimer = setTimeout(() => {
        if (
          preview?.isConnected &&
          !preview.contains(document.activeElement) &&
          !getSelection()?.toString()
        )
          closeOverlay();
      }, 250);
    };
    let preview: HTMLElement | null = null;
    summary.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "mouse" || details.open || hasOverlay()) return;
      clearTimeout(closeTimer);
      openTimer = setTimeout(() => {
        if (!summary.isConnected || hasOverlay() || details.open) return;
        preview = element("div", "context-preview");
        preview.append(
          button(
            "展开阅读",
            () => {
              reveal();
              closeOverlay();
            },
            "outlined",
          ),
        );
        for (const item of units) {
          if (item.kind === "annotation") {
            preview.append(this.annotationBox(item.members));
            continue;
          }
          const row = element("div", "context-preview-line");
          row.append(
            element(
              "small",
              "muted",
              `${this.name(item.line)} · ${time(item.line.start)}`,
            ),
            this.body(item.line, this.translationVisible(item.line)),
          );
          preview.append(row);
        }
        preview.addEventListener("pointerenter", cancel);
        preview.addEventListener("pointerleave", closeSoon);
        openPopover(summary, preview, cancel);
        preview.parentElement?.classList.add("context-popover");
      }, 180);
    });
    summary.addEventListener("pointerleave", closeSoon);
    summary.addEventListener("click", () => {
      cancel();
      if (preview?.isConnected) closeOverlay();
    });
    return details;
  }
  longPress(node: HTMLElement) {
    let timer: ReturnType<typeof setTimeout>;
    let consumed = false;
    let x = 0,
      y = 0;
    node.addEventListener("pointerdown", (event) => {
      if (event.pointerType !== "touch") return;
      x = event.clientX;
      y = event.clientY;
      consumed = false;
      timer = setTimeout(() => {
        consumed = true;
        node.classList.add("peek");
        setTimeout(() => node.classList.remove("peek"), 3500);
      }, 450);
    });
    node.addEventListener("pointermove", (event) => {
      if (Math.hypot(event.clientX - x, event.clientY - y) > 10)
        clearTimeout(timer);
    });
    node.addEventListener("pointerup", () => clearTimeout(timer));
    node.addEventListener("pointercancel", () => clearTimeout(timer));
    node.addEventListener(
      "click",
      (event) => {
        if (consumed) {
          consumed = false;
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      },
      true,
    );
    node.addEventListener("contextmenu", (event) => {
      if (consumed) event.preventDefault();
    });
  }
  toggleSelection(id: string, range = false) {
    if (range && this.lastSelected) {
      const visibleIds = new Set(
        [...document.querySelectorAll<HTMLElement>(".reading-line")]
          .filter((row) => row.getClientRects().length)
          .map((row) => row.dataset.id),
      );
      const a = this.shown.findIndex((l) => l.id === this.lastSelected),
        b = this.shown.findIndex((l) => l.id === id);
      for (const line of this.shown.slice(Math.min(a, b), Math.max(a, b) + 1))
        if (visibleIds.has(line.id))
          memberIds(line).forEach((member) => this.selected.add(member));
      window.getSelection()?.removeAllRanges();
    } else {
      const ids = memberIds(
        this.shown.find((line) => line.id === id) ?? this.line(id),
      );
      const remove = ids.every((member) => this.selected.has(member));
      for (const member of ids) {
        if (remove) this.selected.delete(member);
        else this.selected.add(member);
      }
    }
    this.lastSelected = id;
    this.renderSelection();
  }
  renderSelection() {
    document.querySelectorAll<HTMLElement>(".reading-line").forEach((row) => {
      const ids: string[] = JSON.parse(row.dataset.members ?? "[]");
      const selected =
        ids.length > 0 && ids.every((id) => this.selected.has(id));
      row.classList.toggle("selected", selected);
      row
        .querySelector(".bubble")
        ?.setAttribute("aria-pressed", String(selected));
    });
    bar.replaceChildren();
    if (!this.selected.size || this.page !== "read" || this.mode !== "text")
      return;
    const actions = element("div", "selection-actions");
    const ids = this.selectionIds();
    const collections = button(
      "＋台词集",
      () => this.addMenu(collections, ids),
      "bar-button",
    );
    const edit = button(
      "在台词集中编辑",
      () => {
        void this.openEditorLine(ids[0]);
      },
      "bar-button selection-edit-link",
    );
    if (ids.length > 1) edit.title = "定位所选的第一句";
    actions.append(
      button(
        "✕",
        () => {
          this.selected.clear();
          this.renderSelection();
        },
        "bar-button",
        "取消选择",
      ),
      element("span", "selection-count", `已选 ${ids.length} 句`),
      button(
        "全选",
        () => {
          const visibleRows = [
            ...document.querySelectorAll<HTMLElement>(".reading-line"),
          ].filter((row) => row.getClientRects().length);
          this.selected = new Set(
            visibleRows.flatMap(
              (row) => JSON.parse(row.dataset.members ?? "[]") as string[],
            ),
          );
          this.renderSelection();
        },
        "bar-button",
      ),
      element("span", "bar-divider"),
      button(
        this.inPools(ids) ? "移出台下" : "台下",
        () => this.togglePools(ids),
        "bar-button",
      ),
      collections,
      edit,
      element("span", "bar-divider"),
      button(
        "复制",
        () => {
          void this.copyLines(ids);
        },
        "bar-button",
      ),
    );
    bar.append(actions);
  }
  async openEditorLine(id: string) {
    const collection = this.collection();
    this.editing = collection.id;
    if (collection.type === "orig")
      this.episode = this.line(id).episode ?? this.episode;
    this.page = "edit";
    this.selected.clear();
    await this.refresh();
    const row = [...root.querySelectorAll<HTMLElement>(".editor-row")].find(
      (item) => item.dataset.id === id,
    );
    if (!row) return;
    for (let parent = row.parentElement; parent; parent = parent.parentElement)
      if (parent instanceof HTMLDetailsElement) parent.open = true;
    row.scrollIntoView({ block: "center", behavior: "instant" });
    row
      .querySelector<HTMLInputElement>(".editable-field")
      ?.focus({ preventScroll: true });
    row.classList.add("search-hit");
    setTimeout(() => row.classList.remove("search-hit"), 1600);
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
  addMenu(anchor: HTMLElement, ids: string[], toggle = false) {
    const content = element("div", "add-menu");
    content.append(element("h3", "", `把 ${ids.length} 句加入到`));
    for (const collection of this.data.collections.filter(
      (c) => c.type === "user",
    )) {
      const checked = ids.every((id) => collection.lines?.includes(id));
      const pick = button(
        `${toggle ? (checked ? "☑ " : "☐ ") : ""}${collection.name}`,
        () => this.addToCollection(collection, ids, toggle && checked),
        "menu-item",
      );
      content.append(pick);
    }
    const form = element("form", "inline-form");
    const input = element("input");
    input.placeholder = "新建台词集…";
    input.setAttribute("aria-label", "新台词集名称");
    const create = element("button", "primary", "新建");
    create.type = "submit";
    form.append(input, create);
    form.onsubmit = (event) => {
      event.preventDefault();
      const c = newCollection(input.value.trim() || "未命名台词集");
      this.data.collections.push(c);
      this.addToCollection(c, ids);
    };
    content.append(form);
    openPopover(anchor, content);
  }
  addToCollection(collection: Collection, ids: string[], remove = false) {
    const before = this.snapshot();
    collection.lines = remove
      ? collection.lines?.filter((id) => !ids.includes(id))
      : [...new Set([...(collection.lines ?? []), ...ids])];
    this.remember(ids);
    this.selected.clear();
    closeOverlay();
    this.persist();
    this.render();
    notify(
      remove
        ? `已从「${collection.name}」移除 ${ids.length} 句`
        : `已把 ${ids.length} 句加入「${collection.name}」`,
      () => this.undo(before, ids),
      () => {
        this.editing = collection.id;
        this.navigate("edit");
      },
    );
  }
  poolTargets(ids: string[]) {
    return ids.flatMap((id) =>
      this.line(id).speakers.flatMap((speaker) => {
        const pool = this.data.collections.find(
          (c) => c.type === "pool" && c.owner === speaker,
        );
        return pool ? [{ pool, id }] : [];
      }),
    );
  }
  inPools(ids: string[]) {
    const targets = this.poolTargets(ids);
    return (
      targets.length > 0 &&
      targets.every(({ pool, id }) => pool.lines?.includes(id))
    );
  }
  togglePools(ids: string[]) {
    const targets = this.poolTargets(ids);
    if (!targets.length) {
      notify("这些台词没有已确认的目录角色，暂不能加入台下台词。");
      return;
    }
    const before = this.snapshot();
    const remove = this.inPools(ids);
    for (const { pool, id } of targets)
      pool.lines = remove
        ? pool.lines?.filter((item) => item !== id)
        : [...new Set([...(pool.lines ?? []), id])];
    this.remember(ids);
    this.selected.clear();
    this.persist();
    closeOverlay();
    this.render();
    notify(
      remove
        ? "已移出台下台词"
        : `已加入台下台词${targets.length < ids.length ? "（跳过未标注角色）" : ""}`,
      () => this.undo(before, ids),
    );
  }
  async copyLines(ids: string[]) {
    try {
      await navigator.clipboard.writeText(
        ids
          .map((id) => {
            const l = this.line(id);
            return `${this.name(l)}：${plainJapanese(l.ja)}${l.zh ? `\n${l.zh}` : ""}`;
          })
          .join("\n\n"),
      );
      this.selected.clear();
      this.renderSelection();
      notify(`已复制 ${ids.length} 句`);
    } catch {
      notify("复制失败，请允许浏览器访问剪贴板。");
    }
  }
  setMode(mode: "text" | "stage") {
    if (mode === this.mode) return;
    this.updateVisible();
    const id =
      this.mode === "stage"
        ? this.shown[this.stageEnded ? this.shown.length - 1 : this.current]?.id
        : this.shown[this.visible[0] ?? 0]?.id;
    if (mode === "stage")
      this.current = Math.max(
        0,
        this.shown.findIndex((l) => l.id === id),
      );
    this.mode = mode;
    this.stageEnded = false;
    this.selected.clear();
    this.render();
    if (mode === "text" && id) requestAnimationFrame(() => this.jump(id));
    else window.scrollTo(0, 0);
  }
  jump(id: string) {
    const index = this.shown.findIndex((line) => memberIds(line).includes(id));
    if (index < 0) return;
    this.stageEnded = false;
    this.current = index;
    if (this.mode === "stage") {
      document.querySelector(".stage")?.remove();
      this.renderStage();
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
  async updateAvatarStage(stageElement: HTMLElement, avatars: StageAvatar[]) {
    if (!this.avatarLibrary) return;
    try {
      this.openingStage ??= import("./avatar-ui/stage").then(
        ({ AvatarStage }) => {
          const stage = new AvatarStage(this.avatarLibrary!, document, () =>
            this.refreshAvatarThumbnails(),
          );
          this.avatarStage = stage;
          return stage;
        },
      );
      const stage = await this.openingStage;
      if (!stageElement.isConnected) return;
      stage.mount(root);
      stage.update(avatars);
    } catch (error) {
      notify(`头像场景未能打开：${String(error)}`);
    }
  }
  finishStage() {
    closeOverlay();
    this.cancelAvatarDrag?.();
    this.disposeModels();
    this.stageEnded = true;
    document.querySelector(".stage")?.remove();
    this.renderStage();
    this.updateProgress();
  }
  renderStageEnd(stage: HTMLElement) {
    stage.classList.add("stage-ended");
    const original = this.collection().type === "orig";
    const title = original ? `第 ${this.episode} 集结束` : "台词集结束";
    const top = element("div", "stage-top");
    const controls = element("div");
    controls.append(
      button(
        "上一句",
        () => this.jump(this.shown[this.shown.length - 1].id),
        "outlined",
      ),
      button("记录", () => this.setMode("text"), "outlined"),
    );
    top.append(element("span", "", title), controls);
    const context = element("div", "stage-context");
    if (this.trailingAnnotations.length) {
      context.tabIndex = 0;
      context.setAttribute("role", "region");
      context.setAttribute("aria-label", "场景注记");
      context.append(
        this.annotationBox(
          this.trailingAnnotations,
          "stage-annotations trailing-annotations",
        ),
      );
    }
    const box = element("section", "dialogue-box stage-ending");
    const body = element("div", "dialogue-text");
    body.append(element("h2", "", title));
    const actions = element("div", "advance-hint");
    if (original) {
      const index = this.archive.episodes.findIndex(
        (item) => item.episode === this.episode,
      );
      if (this.archive.episodes[index + 1])
        actions.append(
          button("下一集", () => this.adjacentEpisode(1), "stage-advance"),
        );
      else actions.append(element("span", "", "已到最后一集"));
    }
    box.append(body, actions);
    stage.append(top, element("div", "stage-middle"), context, box);
    root.append(stage);
  }
  renderStage() {
    this.avatarResolutions.clear();
    const stage = element("main", "stage");
    this.current = Math.min(this.current, Math.max(0, this.shown.length - 1));
    if (this.stageEnded && this.shown.length) {
      this.renderStageEnd(stage);
      return;
    }
    const line = this.shown[this.current];
    if (!line) {
      stage.classList.add("stage-empty");
      if (this.trailingAnnotations.length)
        stage.append(
          this.annotationBox(this.trailingAnnotations, "stage-annotations"),
        );
      stage.append(element("p", "empty", "本段没有对白。"));
      root.append(stage);
      return;
    }
    const top = element("div", "stage-top");
    top.append(
      element("span", "", `${line.scene}　·　第 ${this.current + 1} 条对话`),
    );
    const controls = element("div");
    const previous = button(
      "上一句",
      () => this.jump(this.shown[Math.max(0, this.current - 1)].id),
      "outlined",
    );
    previous.disabled = this.current === 0;
    controls.append(
      previous,
      button("记录", () => this.setMode("text"), "outlined"),
    );
    top.append(controls);
    stage.append(top);
    const middle = element("div", "stage-middle");
    const main = this.data.settings.main ?? "unknown";
    const previousOther = this.shown
      .slice(0, this.current + 1)
      .reverse()
      .find((l) => l.speakers[0] && !l.speakers.includes(main));
    const nextOther = this.shown
      .slice(this.current + 1)
      .find((l) => l.speakers[0] && !l.speakers.includes(main));
    const other = !line.speakers.length
      ? "unknown"
      : (previousOther?.speakers[0] ?? nextOther?.speakers[0] ?? "unknown");
    const history = element("div", "stage-history");
    this.shown
      .slice(Math.max(0, this.current - 5), this.current)
      .forEach((past, i, all) => {
        const item = element(
          "div",
          `history-line ${this.isMain(past) ? "history-left" : "history-right"}`,
        );
        item.style.opacity = String((i + 1) / (all.length + 1));
        item.style.filter = `blur(${Math.max(0, all.length - i - 3) * 0.35}px)`;
        item.style.fontSize = `${0.75 + i * 0.05}rem`;
        item.append(
          element("small", "", this.name(past)),
          this.body(past, this.translationVisible(past)),
        );
        history.append(item);
      });
    const stageAvatars: StageAvatar[] = [];
    middle.append(
      this.stageSlot(main, line, "left", stageAvatars),
      history,
      this.stageSlot(other, line, "right", stageAvatars),
    );
    stage.append(middle);
    const context = element("div", "stage-context");
    const annotations = this.steps[this.current]?.annotations ?? [];
    if (annotations.length) {
      context.tabIndex = 0;
      context.setAttribute("role", "region");
      context.setAttribute("aria-label", "场景注记");
      context.append(this.annotationBox(annotations, "stage-annotations"));
    }
    stage.append(context);
    const box = element(
      "div",
      `dialogue-box ${this.isMain(line) ? "speaking-left" : "speaking-right"}`,
    );
    box.style.setProperty("--character", this.color(line));
    const namePlate = element("div", "name-plate", this.name(line));
    const organising = element("div", "stage-organise");
    const pool = button(
      this.inPools(memberIds(line)) ? "移出台下" : "台下",
      (event) => {
        event.stopPropagation();
        this.togglePools(memberIds(line));
      },
      "bar-button",
    );
    const add = button(
      "＋台词集",
      (event) => {
        event.stopPropagation();
        this.addMenu(add, memberIds(line), true);
      },
      "bar-button",
    );
    organising.append(pool, add);
    const advance = element("div", "dialogue-text");
    advance.tabIndex = 0;
    advance.setAttribute("role", "region");
    advance.setAttribute("aria-label", "对白内容");
    advance.append(this.body(line, this.translationVisible(line)));
    let pointerX = 0,
      pointerY = 0,
      scrolledOrDragged = false;
    advance.onpointerdown = (event) => {
      pointerX = event.clientX;
      pointerY = event.clientY;
      scrolledOrDragged = false;
    };
    advance.onpointermove = (event) => {
      if (
        event.buttons &&
        Math.hypot(event.clientX - pointerX, event.clientY - pointerY) > 8
      )
        scrolledOrDragged = true;
    };
    advance.onpointercancel = advance.onscroll = () => {
      scrolledOrDragged = true;
    };
    const next = () => {
      if (this.current + 1 < this.shown.length)
        this.jump(this.shown[this.current + 1].id);
      else this.finishStage();
    };
    box.onclick = (event) => {
      if (
        !(event.target as HTMLElement).closest("button") &&
        (!(event.target as HTMLElement).closest(".dialogue-text") ||
          !scrolledOrDragged) &&
        !getSelection()?.toString()
      )
        next();
    };
    const hint = element("div", "advance-hint");
    const advanceButton = button(
      this.current + 1 === this.shown.length
        ? this.collection().type === "orig"
          ? "结束本集"
          : "结束台词集"
        : "点击对话框，继续下一句",
      next,
      "stage-advance",
      this.current + 1 === this.shown.length
        ? this.collection().type === "orig"
          ? "结束本集"
          : "结束台词集"
        : "下一句",
    );
    hint.append(advanceButton);
    if (!this.hasCanonicalSpeaker(line)) {
      const target = this.shown.findIndex(
        (item, index) => index > this.current && this.hasCanonicalSpeaker(item),
      );
      const skip = button(
        "跳过未标注对白",
        (event) => {
          event.stopPropagation();
          if (target >= 0) this.jump(this.shown[target].id);
          else this.finishStage();
        },
        "text-button stage-skip-unlabeled",
      );
      if (target < 0)
        skip.title =
          this.collection().type === "orig"
            ? "跳过剩余未标注对白，结束本集"
            : "跳过剩余未标注对白，结束台词集";
      hint.append(skip);
    }
    box.append(namePlate, organising, advance, hint);
    this.longPress(box);
    stage.append(box);
    if (
      this.current === this.shown.length - 1 &&
      this.trailingAnnotations.length
    ) {
      const ending = this.annotationBox(
        this.trailingAnnotations,
        "trailing-annotations",
      );
      ending.prepend(element("small", "muted", "片尾注记"));
      advance.append(ending);
    }
    root.append(stage);
    refreshPopoverAnchor();
    void this.updateAvatarStage(stage, stageAvatars);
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
      closeOverlay();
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
  stageSlot(
    characterId: string,
    line: Line,
    side: "left" | "right",
    avatars: StageAvatar[],
  ) {
    const character = this.character(characterId);
    const speaking =
      line.speakers.includes(characterId) ||
      (!line.speakers.length && side === "right");
    const previous = this.shown
      .slice(0, this.current + 1)
      .reverse()
      .find((item) => item.speakers.includes(characterId));
    const target = speaking ? line : previous;
    const slot = element(
      "div",
      `stage-slot ${side} ${speaking ? "speaking" : ""}`,
    );
    slot.setAttribute("aria-hidden", String(!speaking));
    slot.style.setProperty("--character", character?.color ?? "#686966");
    if (!character) {
      slot.classList.add("neutral-speaker");
      slot.append(element("strong", "", "未标注对白"));
      return slot;
    }
    const appearance = this.avatarLibrary
      ? this.resolveAvatar(target?.id ?? "", characterId)
      : undefined;
    const portrait = button(
      "",
      () => {
        if (speaking)
          this.openAppearance(portrait, memberIds(line), {
            characterId,
            side,
            rings: true,
          });
      },
      "stage-portrait avatar-stage-anchor",
      speaking ? `${character.name}：模型与状态` : `${character.name} · 未发言`,
    );
    portrait.dataset.uiKey = `stage-avatar:${characterId}`;
    portrait.dataset.characterId = characterId;
    portrait.dataset.modelKind = appearance?.model?.kind ?? "initial";
    portrait.setAttribute("aria-disabled", String(!speaking));
    portrait.title = "";
    portrait.append(thumbnail(appearance?.model, character.name[0]));
    let hover: ReturnType<typeof setTimeout>;
    portrait.onpointerenter = (event) => {
      if (speaking && event.pointerType === "mouse" && !hasOverlay())
        hover = setTimeout(() => {
          if (portrait.isConnected && !hasOverlay())
            this.openAppearance(portrait, memberIds(line), {
              characterId,
              side,
              rings: true,
            });
        }, 380);
    };
    const cancel = () => clearTimeout(hover);
    portrait.onpointerleave = cancel;
    portrait.onpointerdown = cancel;
    portrait.onpointercancel = cancel;
    const name = element("strong", "stage-name");
    name.append(element("span", "stage-character-name", character.name));
    if (speaking)
      name.append(element("span", "stage-speaking-status", "发言中"));
    slot.append(
      portrait,
      name,
      element(
        "small",
        "avatar-model-caption",
        appearance ? appearanceLabel(appearance) : "姓名首字",
      ),
    );
    const floating = this.floating?.isFloating(characterId) ?? false;
    slot.classList.toggle("avatar-detached", floating);
    if (appearance && !floating)
      avatars.push({ ...appearance, anchor: portrait, speaking });
    this.bindAvatarDrag(portrait, characterId, () =>
      this.resolveAvatar(target?.id ?? "", characterId),
    );
    return slot;
  }
  renderEditor() {
    const collection = this.collection();
    const page = element("main", "collection-editor");
    const eyebrow = element("div", "editor-eyebrow");
    const backup = element("div");
    backup.append(
      button(
        "导入",
        () => document.querySelector<HTMLInputElement>("#import-file")!.click(),
        "text-button",
      ),
      button(
        "导出全部",
        () => this.download(this.data, "whosayswhat-backup.json"),
        "text-button",
      ),
    );
    eyebrow.append(
      element("span", "muted", "我的台词集 · 保存在这个浏览器里"),
      backup,
    );
    const titleRow = element("div", "editor-title-row");
    if (collection.type === "user") {
      const title = element("input", "editable-title");
      title.value = collection.name;
      title.setAttribute("aria-label", "台词集名称");
      title.onchange = () => {
        collection.name = title.value.trim() || "未命名台词集";
        title.value = collection.name;
        this.persist();
      };
      title.onkeydown = (event) => {
        if (event.key === "Enter") title.blur();
      };
      titleRow.append(title);
    } else titleRow.append(element("h1", "", collection.name));
    const menu = button(
      "▾",
      () => this.collectionMenu(menu, true),
      "tool",
      "切换台词集",
    );
    titleRow.append(
      menu,
      button("＋", () => this.createCollection(), "tool", "新建台词集"),
    );
    const sub = element("div", "editor-subtitle");
    sub.append(
      element(
        "span",
        "muted",
        `${this.shown.length} 句 · ${collection.type === "orig" ? `原作台词：可修改备注、模型与状态 · 当前第 ${this.episode} 集` : collection.type === "pool" ? "台下台词：为浮窗的 Q 版人物准备的台词" : "拖动排序，点文字直接编辑"}`,
      ),
    );
    const actions = element("div", "editor-tools");
    actions.append(
      button(
        "在阅读页查看",
        () => {
          this.reading = collection.id;
          this.current = 0;
          this.navigate("read");
        },
        "text-button strong",
      ),
    );
    if (collection.type !== "orig")
      actions.append(
        button("按原作排序", () => this.sortCollection(), "text-button"),
      );
    actions.append(button("分享", () => this.shareCollection(), "text-button"));
    const more = button(
      "⋯",
      () => {
        const content = element("div");
        content.append(
          button(
            "导出这个台词集",
            () => {
              this.download(
                this.exportCollection(collection),
                `collection-${collection.id}.json`,
              );
              closeOverlay();
            },
            "menu-item",
          ),
        );
        if (collection.type === "user")
          content.append(
            button(
              "删除台词集",
              () => this.confirmDelete(collection),
              "menu-item danger",
            ),
          );
        openPopover(more, content);
      },
      "tool",
      "更多台词集操作",
    );
    actions.append(more);
    sub.append(actions);
    page.append(eyebrow, titleRow, sub);
    if (collection.type === "orig") {
      const episodeSelect = element("select", "editor-episode-select");
      episodeSelect.setAttribute("aria-label", "编辑原作集数");
      for (const ep of this.archive.episodes) {
        const opt = element(
          "option",
          "",
          `第 ${ep.episode} 集 · ${ep.netflix_episode}`,
        );
        opt.value = String(ep.episode);
        opt.selected = ep.episode === this.episode;
        episodeSelect.append(opt);
      }
      episodeSelect.onchange = () => {
        this.episode = Number(episodeSelect.value);
        void this.refresh();
      };
      page.append(episodeSelect);
      // Keep every original entry; lines without a canonical speaker are
      // folded into collapsible context blocks below.
      this.shown = this.episodeLines;
    }
    const cast = element("div", "avatar-default-strip");
    cast.append(element("small", "muted", "人物头像"));
    // Defaults can be configured before this character has any lines in the collection.
    for (const character of this.characters()) {
      const id = character.id;
      const model = this.avatarLibrary
        ? collectionDefault(collection, id, this.avatarLibrary)
        : undefined;
      const chip = button(
        "",
        () =>
          this.openAppearance(chip, [], { characterId: id, defaults: true }),
        "avatar-default-chip",
        `${character.name} 的默认模型`,
      );
      chip.dataset.uiKey = `default-avatar:${id}`;
      chip.append(
        thumbnail(model, character.name[0]),
        element("strong", "", character.name),
        element("small", "muted", model?.name ?? "姓名首字"),
      );
      cast.append(chip);
    }
    page.append(cast);
    const rows = element("div", "editor-rows");
    const units: ReadingUnit[] = this.shown.map((line) => ({
      kind: line.kind ?? "dialogue",
      line,
      members: [line],
    }));
    for (const block of foldContext(units, (line) =>
      this.hasCanonicalSpeaker(line),
    )) {
      rows.append(
        block.kind === "context"
          ? this.editorContextBlock(
              block.units.flatMap((item) => item.members),
              collection,
            )
          : this.editorRow(block.line, collection),
      );
    }
    page.append(rows);
    if (!this.shown.length) {
      const empty = element("div", "empty");
      empty.append(
        element(
          "p",
          "",
          "还没有台词。在阅读页选中台词加进来，或者自己写一句。",
        ),
      );
      if (collection.type !== "orig")
        empty.append(
          button("＋ 写一句台词", () => this.insertCustom(), "primary"),
        );
      page.append(empty);
    }
    root.append(page);
  }
  editorContextBlock(lines: Line[], collection: Collection) {
    const details = element("details", "context-block editor-context-block");
    const key = JSON.stringify([collection.id, lines[0].id]);
    const dialogueCount = lines.filter(
      (line) => line.kind !== "annotation",
    ).length;
    const annotationCount = lines.length - dialogueCount;
    const label = dialogueCount
      ? `未标注对话 · ${dialogueCount} 句${annotationCount ? ` · ${annotationCount} 条注记` : ""}`
      : `字幕注记 · ${annotationCount} 条`;
    const summary = element("summary", "context-summary", label);
    const hint = element("small", "context-hint");
    summary.append(hint);
    const content = element("div", "context-content editor-context-content");
    content.append(...lines.map((line) => this.editorRow(line, collection)));
    details.append(summary, content);
    const update = () => {
      hint.textContent = details.open ? "点击收起" : "点击展开编辑";
      if (details.open) this.editorContextOpen.add(key);
      else this.editorContextOpen.delete(key);
    };
    details.open = this.editorContextOpen.has(key);
    details.addEventListener("toggle", update);
    update();
    return details;
  }
  editorRow(line: Line, collection: Collection) {
    if (line.kind === "annotation") {
      const annotation = this.annotationBox([line], "editor-annotation");
      annotation.dataset.id = line.id;
      return annotation;
    }
    const row = element("article", "editor-row");
    row.dataset.id = line.id;
    if (collection.type !== "orig") {
      const gutter = element("div", "row-gutter");
      gutter.append(
        button(
          "＋",
          () => this.insertCustom(line.id),
          "row-action",
          "在下方插入台词",
        ),
        button(
          "−",
          () => this.removeLine(line.id),
          "row-action danger",
          "移除台词",
        ),
      );
      row.append(gutter);
      this.bindReorder(row, line.id);
    }
    const avatar = this.avatar(
      line,
      () => this.openAppearance(avatar, [line.id]),
      true,
    );
    row.append(avatar);
    const content = element("div", "editor-row-content");
    const name = element("div", "editor-name");
    if (line.custom) {
      const original = this.data.userLines.find((c) => c.id === line.id)!;
      const speaker = element("select");
      speaker.setAttribute("aria-label", "说话角色");
      for (const character of this.characters()) {
        const opt = element("option", "", character.name);
        opt.value = character.id;
        opt.selected = character.id === original.speakerIds[0];
        speaker.append(opt);
      }
      speaker.onchange = () => {
        original.speakerIds = [speaker.value];
        this.persist();
        this.render();
        Array.from(root.querySelectorAll<HTMLElement>(".editor-row"))
          .find((row) => row.dataset.id === line.id)
          ?.querySelector<HTMLSelectElement>("select")
          ?.focus();
      };
      const source = element("select");
      source.setAttribute("aria-label", "自写台词来源");
      // 「动画原作」 is only for copies of original lines, never picked by hand.
      for (const [value, label] of Object.entries(sources).filter(
        ([value]) => value !== "anime" || original.source === "anime",
      )) {
        const opt = element("option", "", label);
        opt.value = value;
        opt.selected = value === original.source;
        source.append(opt);
      }
      source.onchange = () => {
        original.source = source.value as Source;
        this.persist();
      };
      name.append(speaker, element("span", "tag", "自写"), source);
      content.append(
        name,
        this.editable(
          line.id,
          "ja",
          original.ja,
          "台词（台词、翻译、备注写一项就行）",
        ),
        this.editable(line.id, "zh", original.zh, "添加翻译…"),
      );
    } else {
      name.append(
        element("strong", "", this.name(line)),
        element(
          "span",
          "muted source-info",
          line.missing
            ? "引用未找到"
            : `第 ${line.episode} 集 · ${time(line.start)}`,
        ),
      );
      content.append(name);
      const ja = element("p", "ja");
      ja.lang = "ja";
      ja.append(ruby(line.ja));
      content.append(ja);
      if (line.zh) content.append(element("p", "zh", line.zh));
    }
    const note = noteFor(this.data, collection, line.id);
    const noteInput = this.editable(line.id, "note", note, "添加备注…");
    if (collection.type !== "orig" && !(line.id in collection.notes) && note) {
      noteInput.classList.add("inherited");
      noteInput.title = "继承自原作的备注，修改后只影响这个台词集";
    }
    content.append(noteInput);
    row.append(content);
    row.addEventListener("focusout", () => {
      // Focus may move to another editable field inside the same row.
      setTimeout(() => {
        if (!row.contains(document.activeElement))
          this.removeEmptyCustom(line.id, collection);
      }, 0);
    });
    if (collection.type !== "orig") {
      const swipe = button(
        "删除",
        () => this.removeLine(line.id),
        "swipe-delete",
      );
      row.append(swipe);
      let startX = 0,
        startY = 0;
      row.addEventListener(
        "touchstart",
        (event) => {
          startX = event.touches[0].clientX;
          startY = event.touches[0].clientY;
        },
        { passive: true },
      );
      row.addEventListener(
        "touchend",
        (event) => {
          const dx = event.changedTouches[0].clientX - startX,
            dy = event.changedTouches[0].clientY - startY;
          if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.5)
            row.classList.toggle("swiped", dx < 0);
        },
        { passive: true },
      );
    }
    return row;
  }
  editable(
    id: string,
    field: "ja" | "zh" | "note",
    value: string,
    placeholder: string,
  ) {
    const input = element(
      "input",
      `editable-field ${field} ${value ? "" : "empty-field"}`,
    );
    input.value = value;
    input.placeholder = placeholder;
    input.dataset.field = field;
    input.setAttribute(
      "aria-label",
      field === "ja" ? "台词" : field === "zh" ? "翻译" : "备注",
    );
    input.addEventListener("input", () => {
      if (field === "note") this.collection().notes[id] = input.value;
      else {
        const custom = this.data.userLines.find((l) => l.id === id);
        if (custom) custom[field] = input.value;
      }
      input.classList.toggle("empty-field", !input.value);
      input.classList.remove("inherited");
      this.persist();
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        input.blur();
      }
      if (
        event.key === "Backspace" &&
        field === "ja" &&
        this.isEmptyCustom(id)
      ) {
        event.preventDefault();
        const index = this.collection().lines?.indexOf(id) ?? -1;
        const previous = this.collection()
          .lines?.slice(0, index)
          .reverse()
          .find((item) => item.startsWith("U_"));
        this.removeEmptyCustom(id);
        if (previous) requestAnimationFrame(() => this.focusCustom(previous));
      }
    });
    return input;
  }
  createCollection() {
    const collection = newCollection("未命名台词集");
    this.data.collections.push(collection);
    this.editing = collection.id;
    this.page = "edit";
    this.persist();
    closeOverlay();
    this.render();
    window.scrollTo(0, 0);
    requestAnimationFrame(() => {
      const input = document.querySelector<HTMLInputElement>(".editable-title");
      input?.focus();
      input?.select();
    });
  }
  insertCustom(after?: string) {
    const collection = this.collection();
    if (collection.type === "orig") return;
    const speaker = collection.owner ?? this.data.settings.main;
    const line: CustomLine = {
      id: newId("U"),
      kind: "dialogue",
      speakerIds: speaker ? [speaker] : [],
      ja: "",
      zh: "",
      source: "custom",
    };
    this.data.userLines.push(line);
    const index = after
      ? (collection.lines?.indexOf(after) ?? -1) + 1
      : (collection.lines?.length ?? 0);
    collection.lines ??= [];
    collection.lines.splice(index, 0, line.id);
    this.persist();
    this.render();
    requestAnimationFrame(() => this.focusCustom(line.id));
  }
  focusCustom(id: string) {
    const row = [...document.querySelectorAll<HTMLElement>(".editor-row")].find(
      (r) => r.dataset.id === id,
    );
    row?.querySelector<HTMLInputElement>("[data-field='ja']")?.focus();
  }
  isEmptyCustom(id: string, collection = this.collection()) {
    const line = this.data.userLines.find((l) => l.id === id);
    return (
      !!line &&
      !line.ja.trim() &&
      !line.zh.trim() &&
      !noteFor(this.data, collection, id).trim()
    );
  }
  removeEmptyCustom(id: string, collection = this.collection()) {
    if (!this.isEmptyCustom(id, collection) || !collection.lines?.includes(id))
      return;
    collection.lines = collection.lines?.filter((item) => item !== id);
    // Keep a custom line if another collection still references it.
    if (!this.data.collections.some((c) => c.lines?.includes(id)))
      this.data.userLines = this.data.userLines.filter((l) => l.id !== id);
    this.persist();
    if (this.collection().id === collection.id) this.render();
  }
  removeLine(id: string) {
    const collection = this.collection();
    if (collection.type === "orig") return;
    const before = this.snapshot();
    collection.lines = collection.lines?.filter((item) => item !== id);
    this.persist();
    this.render();
    notify("已移除台词", () => this.undo(before));
  }
  bindReorder(row: HTMLElement, id: string) {
    row.draggable = true;
    let startedInText = false;
    row.addEventListener("mousedown", (event) => {
      startedInText = !!(event.target as HTMLElement).closest(
        "input,select,button,p,.editor-name",
      );
    });
    row.ondragstart = (event) => {
      if (startedInText) {
        event.preventDefault();
        return;
      }
      event.dataTransfer?.setData("text/plain", id);
      row.classList.add("dragging");
    };
    row.ondragend = () => {
      row.classList.remove("dragging");
      document
        .querySelectorAll(".drop-target")
        .forEach((n) => n.classList.remove("drop-target"));
    };
    row.ondragover = (event) => {
      event.preventDefault();
      row.classList.add("drop-target");
    };
    row.ondragleave = () => row.classList.remove("drop-target");
    row.ondrop = (event) => {
      event.preventDefault();
      row.classList.remove("drop-target");
      this.moveLine(
        event.dataTransfer?.getData("text/plain") ?? "",
        id,
        event.clientY > row.getBoundingClientRect().top + row.offsetHeight / 2,
      );
    };
    // Pointer-based long-press dragging supplements native drag on touch.
    let timer: ReturnType<typeof setTimeout>,
      dragging = false,
      target: string | null = null,
      after = false,
      consumed = false;
    let startX = 0,
      startY = 0;
    row.addEventListener("pointerdown", (event) => {
      if (
        event.pointerType !== "touch" ||
        !(event.target as HTMLElement).closest(".avatar")
      )
        return;
      startX = event.clientX;
      startY = event.clientY;
      consumed = false;
      timer = setTimeout(() => {
        dragging = true;
        consumed = true;
        row.classList.add("dragging");
        row.setPointerCapture(event.pointerId);
      }, 450);
    });
    row.addEventListener(
      "pointermove",
      (event) => {
        if (!dragging) {
          if (Math.hypot(event.clientX - startX, event.clientY - startY) > 12)
            clearTimeout(timer);
          return;
        }
        event.preventDefault();
        document
          .querySelectorAll(".drop-target")
          .forEach((n) => n.classList.remove("drop-target"));
        const over = document
          .elementFromPoint(event.clientX, event.clientY)
          ?.closest<HTMLElement>(".editor-row");
        if (over && over !== row) {
          over.classList.add("drop-target");
          target = over.dataset.id ?? null;
          after =
            event.clientY >
            over.getBoundingClientRect().top + over.offsetHeight / 2;
        }
        if (event.clientY < 120) window.scrollBy(0, -12);
        else if (event.clientY > innerHeight - 80) window.scrollBy(0, 12);
      },
      { passive: false },
    );
    row.addEventListener("pointerup", (event) => {
      clearTimeout(timer);
      if (!dragging) return;
      dragging = false;
      row.classList.remove("dragging");
      if (row.hasPointerCapture(event.pointerId))
        row.releasePointerCapture(event.pointerId);
      if (target) this.moveLine(id, target, after);
    });
    row.addEventListener("pointercancel", () => {
      clearTimeout(timer);
      dragging = false;
      row.classList.remove("dragging");
    });
    row.addEventListener(
      "click",
      (event) => {
        if (consumed) {
          consumed = false;
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      },
      true,
    );
  }
  moveLine(from: string, before: string, after = false) {
    const collection = this.collection();
    if (!collection.lines?.includes(from) || from === before) return;
    const snapshot = this.snapshot();
    const lines = collection.lines.filter((id) => id !== from);
    lines.splice(lines.indexOf(before) + Number(after), 0, from);
    collection.lines = lines;
    this.persist();
    this.render();
    notify("已调整顺序", () => this.undo(snapshot));
  }
  sortCollection() {
    const collection = this.collection();
    if (!collection.lines) return;
    const before = this.snapshot();
    collection.lines = sortedWithCustomAnchors(collection.lines, (id) => {
      const line = this.line(id);
      return (line.episode ?? 99999) * 100000000 + line.start;
    });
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
          this.editing = "orig";
          if (this.reading === collection.id) this.reading = "orig";
          closeOverlay();
          this.persist();
          void this.refresh();
          notify("已删除台词集", () => {
            this.editing = collection.id;
            this.undo(before);
          });
        },
        "primary danger",
      ),
    );
    openModal("删除台词集", panel);
  }
  exportCollection(collection: Collection): ReaderData {
    const ids = new Set([
      ...(collection.lines ?? []),
      ...Object.keys(collection.notes),
      ...Object.keys(collection.avatars?.lines ?? {}),
    ]);
    const original = this.data.collections.find((c) => c.type === "orig")!;
    const speakers = new Set(
      this.data.userLines
        .filter((line) => ids.has(line.id))
        .flatMap((line) => line.speakerIds),
    );
    return {
      version: 2,
      // Exported files carry the user characters their lines use.
      userCharacters: this.data.userCharacters.filter((c) => speakers.has(c.id)),
      builtinOverrides: [],
      hiddenBuiltins: [],
      groups: [],
      collections:
        collection.type === "orig"
          ? [collection]
          : [
              {
                ...original,
                avatars: original.avatars
                  ? {
                      ...original.avatars,
                      lines: Object.fromEntries(
                        Object.entries(original.avatars.lines).filter(([id]) =>
                          ids.has(id),
                        ),
                      ),
                    }
                  : undefined,
                notes: Object.fromEntries(
                  Object.entries(original.notes).filter(([id]) => ids.has(id)),
                ),
              },
              collection,
            ],
      userLines: this.data.userLines.filter((line) => ids.has(line.id)),
      settings: this.data.settings,
      locations: Object.fromEntries(
        Object.entries(this.data.locations).filter(([id]) => ids.has(id)),
      ),
    };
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
    const data = this.exportCollection(collection);
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    let binary = "";
    bytes.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });
    const url = new URL(location.href);
    url.hash = `collection=${btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
    const panel = element("div", "share-panel");
    panel.append(
      element(
        "p",
        "muted",
        "原作台词只带 ID；自写台词带全文。模型设置包含在内，本地模型文件需另行导入",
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
      const encoded = location.hash
        .slice(12)
        .replace(/-/g, "+")
        .replace(/_/g, "/");
      const binary = atob(encoded);
      const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      const data = validateData(JSON.parse(new TextDecoder().decode(bytes)));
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
    // Importing characters is not designed yet: add a user character only when
    // its ID is missing here, and never change one that exists.
    for (const character of imported.userCharacters)
      if (!this.character(character.id))
        this.data.userCharacters.push(structuredClone(character));
    const remap = new Map<string, string>();
    for (const line of imported.userLines) {
      const duplicate = this.data.userLines.find((l) => l.id === line.id);
      if (duplicate && JSON.stringify(duplicate) !== JSON.stringify(line))
        remap.set(line.id, newId("U"));
      const id = remap.get(line.id) ?? line.id;
      if (!this.data.userLines.some((l) => l.id === id))
        this.data.userLines.push({ ...line, id });
    }
    for (const incoming of imported.collections) {
      if (incoming.type === "pool" && !this.character(incoming.owner))
        continue;
      const copy = structuredClone(incoming);
      copy.lines = copy.lines?.map((id) => remap.get(id) ?? id);
      copy.notes = Object.fromEntries(
        Object.entries(copy.notes).map(([id, value]) => [
          remap.get(id) ?? id,
          value,
        ]),
      );
      if (copy.avatars)
        copy.avatars.lines = Object.fromEntries(
          Object.entries(copy.avatars.lines).map(([id, value]) => [
            remap.get(id) ?? id,
            value,
          ]),
        );
      // Off-stage lists merge by owner; other collections by ID.
      const existing = this.data.collections.find((c) =>
        copy.type === "pool"
          ? c.type === "pool" && c.owner === copy.owner
          : c.id === copy.id,
      );
      if (copy.type === "user") {
        if (existing) {
          copy.id = newId("c");
          copy.name += "（导入）";
        }
        this.data.collections.push(copy);
        this.editing = copy.id;
      } else if (existing) {
        existing.notes = { ...existing.notes, ...copy.notes };
        if (copy.avatars) {
          const target = avatarPreferences(existing);
          Object.assign(target.defaults, copy.avatars.defaults);
          for (const [uuid, characters] of Object.entries(copy.avatars.lines))
            target.lines[uuid] = { ...target.lines[uuid], ...characters };
        }
        if (existing.type === "pool")
          existing.lines = [
            ...new Set([...(existing.lines ?? []), ...(copy.lines ?? [])]),
          ];
      } else if (copy.type === "pool") {
        if (this.data.collections.some((c) => c.id === copy.id))
          copy.id = newId("c");
        this.data.collections.push(copy);
      }
    }
    this.data.locations = { ...this.data.locations, ...imported.locations };
    ensurePools(this.data, allCharacters(this.archive.characters, this.data));
    this.page = "edit";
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
        .filter((c) => inCast(this.data.settings, c.id))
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
      const episodes = selectedOnly
        ? this.archive.episodes.filter((ep) =>
            this.characters().some(
              (c) =>
                inCast(this.data.settings, c.id) &&
                c.episodes.includes(ep.episode),
            ),
          )
        : this.archive.episodes;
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
                this.reading = "orig";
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
            ja.append(highlighted(plainJapanese(line.ja), query));
            zh.append(highlighted(line.zh, query));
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
            const hits = lines.filter(
              (line) =>
                line.kind !== "annotation" &&
                (!selectedOnly ||
                  line.speakers.some((id) =>
                    inCast(this.data.settings, id),
                  )) &&
                (plainJapanese(line.ja).toLocaleLowerCase().includes(query) ||
                  line.zh.toLocaleLowerCase().includes(query)),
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
