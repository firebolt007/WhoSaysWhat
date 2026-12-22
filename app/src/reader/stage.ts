import type { StageAvatar } from "../avatar-ui/stage";
import { thumbnail } from "../avatar-ui/thumbnails";
import { speaks } from "../characters";
import { button, element, icon } from "../dom";
import {
  closeOverlay,
  hasOverlay,
  notify,
  refreshPopoverAnchor,
} from "../overlay";
import { memberIds } from "../reading";
import type { Line } from "../types";
import type { ReaderContext } from "./context";
import { modeSwitch } from "./header";
import { addMenu, offStageAll, toggleOffStage } from "./selection";
import { annotationBox, body, longPress, translationVisible } from "./text";

// Stage mode (逐句模式): one step at a time between two character slots, over
// a shared avatar canvas (FRONTEND_DESIGN_V2 §3.6). A step is a line: dialogue,
// or an annotation kept out of folds, which waits for its own click.

const root = document.querySelector<HTMLElement>("#app")!;

/**
 * The compact header (§3.6, Layout 1), then the thin progress bar:
 * ← 角色后台 · title or episode · 第 x / N 条 · 上一句 · 记录 · 文字 | 逐句
 * It replaces the page nav and the text header while the stage plays.
 */
function compactHeader(app: ReaderContext, ended = false): HTMLElement[] {
  const collection = app.collection();
  const steps = app.stageSteps;
  const top = element("div", "stage-top");
  top.append(
    button("← 角色后台", () => app.navigate("home"), "text-button stage-back"),
  );
  if (collection.type === "orig") {
    const select = element("select", "episode-select");
    select.setAttribute("aria-label", "跳到集数");
    for (const ep of app.archive.episodes) {
      const option = element(
        "option",
        "",
        `第 ${ep.episode} 集 · ${ep.netflix_episode}`,
      );
      option.value = String(ep.episode);
      option.selected = ep.episode === app.episode;
      select.append(option);
    }
    select.onchange = () => void app.setEpisode(Number(select.value));
    top.append(select);
  } else top.append(element("span", "stage-title", collection.name));
  top.append(
    element(
      "span",
      "stage-counter",
      ended
        ? `已结束 · 共 ${steps.length} 条`
        : `第 ${steps.length ? app.current + 1 : 0} / ${steps.length} 条`,
    ),
  );
  // 上一句: the step before, or from the end screen the final step.
  const previous = button(
    "上一句",
    () =>
      app.jump(
        steps[ended ? steps.length - 1 : Math.max(0, app.current - 1)].id,
      ),
    "text-button stage-previous",
  );
  previous.prepend(icon("left"));
  previous.disabled = !steps.length || (!ended && app.current === 0);
  // 记录: back to the text, centred on this step.
  const log = button("记录", () => app.setMode("text"), "text-button stage-log");
  log.prepend(icon("history"));
  top.append(previous, log, element("span", "tool-divider"), modeSwitch(app));
  app.progress = element("div", "progress stage-progress");
  app.renderProgress();
  return [top, app.progress];
}

/** Mount the shared avatar canvas over the stage and show these portraits. */
export async function updateAvatarStage(
  app: ReaderContext,
  stageElement: HTMLElement,
  avatars: StageAvatar[],
) {
  if (!app.avatarLibrary) return;
  try {
    app.openingStage ??= import("../avatar-ui/stage").then(
      ({ AvatarStage }) => {
        const stage = new AvatarStage(app.avatarLibrary!, document);
        app.avatarStage = stage;
        return stage;
      },
    );
    const stage = await app.openingStage;
    if (!stageElement.isConnected) return;
    stage.mount(root);
    stage.update(avatars);
  } catch (error) {
    notify(`头像场景未能打开：${String(error)}`);
  }
}
/** Advance past the last step: the end screen. */
export function finishStage(app: ReaderContext) {
  closeOverlay();
  app.cancelAvatarDrag?.();
  app.disposeModels();
  app.stageEnded = true;
  document.querySelector(".stage")?.remove();
  renderStage(app);
  app.updateProgress();
}
export function renderStageEnd(app: ReaderContext, stage: HTMLElement) {
  stage.classList.add("stage-ended");
  const original = app.collection().type === "orig";
  const title = original ? `第 ${app.episode} 集结束` : "台词集结束";
  const context = element("div", "stage-context");
  if (app.trailingAnnotations.length) {
    context.tabIndex = 0;
    context.setAttribute("role", "region");
    context.setAttribute("aria-label", "场景注记");
    context.append(
      annotationBox(
        app.trailingAnnotations,
        "stage-annotations trailing-annotations",
      ),
    );
    context
      .querySelector(".trailing-annotations")
      ?.prepend(element("small", "muted", "片尾注记"));
  }
  const box = element("section", "dialogue-box stage-ending");
  const body = element("div", "dialogue-text");
  body.append(element("h2", "", title));
  const actions = element("div", "advance-hint");
  if (original) {
    const index = app.archive.episodes.findIndex(
      (item) => item.episode === app.episode,
    );
    if (app.archive.episodes[index + 1])
      actions.append(
        button("下一集", () => app.adjacentEpisode(1), "stage-advance"),
      );
    else actions.append(element("span", "", "已到最后一集"));
  }
  box.append(body, actions);
  stage.append(
    ...compactHeader(app, true),
    element("div", "stage-middle"),
    context,
    box,
  );
  root.append(stage);
}
/** Stage mode (逐句): the current step, its two slots and the dialogue box. */
export function renderStage(app: ReaderContext) {
  app.avatarResolutions.clear();
  const stage = element("main", "stage");
  app.current = Math.min(app.current, Math.max(0, app.stageSteps.length - 1));
  if (app.stageEnded && app.stageSteps.length) {
    renderStageEnd(app, stage);
    return;
  }
  const line = app.stageSteps[app.current];
  const note = line?.kind === "annotation";
  if (!line) {
    stage.classList.add("stage-empty");
    stage.append(...compactHeader(app));
    if (app.trailingAnnotations.length)
      stage.append(annotationBox(app.trailingAnnotations, "stage-annotations"));
    stage.append(element("p", "empty", "本段没有对白。"));
    root.append(stage);
    return;
  }
  stage.append(...compactHeader(app));
  const middle = element("div", "stage-middle");
  const main = app.data.settings.main ?? "unknown";
  const previousOther = app.stageSteps
    .slice(0, app.current + 1)
    .reverse()
    .find((l) => l.speakers[0] && !speaks(l, main));
  const nextOther = app.stageSteps
    .slice(app.current + 1)
    .find((l) => l.speakers[0] && !speaks(l, main));
  // On an annotation the current pair stays; for unassigned dialogue the
  // right side shows 「未标注对白」.
  const other = note
    ? (previousOther?.speakers[0] ?? nextOther?.speakers[0] ?? "none")
    : !line.speakers.length
      ? "unknown"
      : (previousOther?.speakers[0] ?? nextOther?.speakers[0] ?? "unknown");
  const history = element("div", "stage-history");
  app.stageSteps
    .slice(Math.max(0, app.current - 5), app.current)
    .forEach((past, i, all) => {
      // Annotations: centred, no name, fading with their box.
      const item = element(
        "div",
        `history-line ${
          past.kind === "annotation"
            ? "history-annotation"
            : app.isMain(past)
              ? "history-left"
              : "history-right"
        }`,
      );
      item.style.opacity = String((i + 1) / (all.length + 1));
      item.style.filter = `blur(${Math.max(0, all.length - i - 3) * 0.35}px)`;
      item.style.fontSize = `${0.75 + i * 0.05}rem`;
      if (past.kind === "annotation") item.append(annotationBox([past]));
      else
        item.append(
          element("small", "", app.name(past)),
          body(app, past, translationVisible(app, past)),
        );
      history.append(item);
    });
  const stageAvatars: StageAvatar[] = [];
  middle.append(
    stageSlot(app, main, line, "left", stageAvatars),
    history,
    stageSlot(app, other, line, "right", stageAvatars),
  );
  stage.append(middle);
  // An annotation step: the annotation, centred below the history; a click
  // on it advances.
  const context = element("div", "stage-context");
  if (note) {
    context.setAttribute("role", "region");
    context.setAttribute("aria-label", "场景注记");
    const current = annotationBox(
      [line],
      "stage-annotations current-annotation",
    );
    current.addEventListener("click", () => next());
    context.append(current);
  }
  stage.append(context);
  const box = element(
    "div",
    `dialogue-box ${note ? "annotation-step" : app.isMain(line) ? "speaking-left" : "speaking-right"}`,
  );
  if (!note) box.style.setProperty("--character", app.color(line));
  const namePlate = element("div", "name-plate", app.name(line));
  const organising = element("div", "stage-organise");
  const pool = button(
    offStageAll(app, memberIds(line)) ? "从台下移除" : "台下",
    (event) => {
      event.stopPropagation();
      toggleOffStage(app, memberIds(line));
    },
    "bar-button",
  );
  const add = button(
    "＋台词集",
    (event) => {
      event.stopPropagation();
      addMenu(app, add, memberIds(line));
    },
    "bar-button",
  );
  organising.append(pool, add);
  const advance = element("div", "dialogue-text");
  advance.tabIndex = 0;
  advance.setAttribute("role", "region");
  advance.setAttribute("aria-label", "对白内容");
  // On an annotation step the box is cleared.
  if (!note) advance.append(body(app, line, translationVisible(app, line)));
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
    if (app.current + 1 < app.stageSteps.length)
      app.jump(app.stageSteps[app.current + 1].id);
    else finishStage(app);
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
  const last = app.current + 1 === app.stageSteps.length;
  const ending = app.collection().type === "orig" ? "结束本集" : "结束台词集";
  const advanceButton = button(
    last ? ending : note ? "点击继续" : "点击对话框，继续下一句",
    next,
    "stage-advance",
    last ? ending : "下一句",
  );
  advanceButton.append(icon("down"));
  hint.append(advanceButton);
  // 跳过 (§3.6, "Manual skip"): on dialogue that no one in the cast speaks,
  // jump once to the next line a cast member speaks (one is enough for a
  // shared line), or to the end screen.
  if (!note && !app.hasSelectedSpeaker(line)) {
    const target = app.stageSteps.findIndex(
      (item, index) =>
        index > app.current &&
        item.kind !== "annotation" &&
        app.hasSelectedSpeaker(item),
    );
    const skip = button(
      "跳过",
      (event) => {
        event.stopPropagation();
        if (target >= 0) app.jump(app.stageSteps[target].id);
        else finishStage(app);
      },
      "text-button stage-skip",
    );
    if (target < 0)
      skip.title =
        app.collection().type === "orig"
          ? "后面没有所选角色的对白，结束本集"
          : "后面没有所选角色的对白，结束台词集";
    hint.append(skip);
  }
  if (note) box.append(advance, hint);
  else box.append(namePlate, organising, advance, hint);
  longPress(box);
  stage.append(box);
  if (
    app.current === app.stageSteps.length - 1 &&
    app.trailingAnnotations.length
  ) {
    const ending = annotationBox(
      app.trailingAnnotations,
      "trailing-annotations",
    );
    ending.prepend(element("small", "muted", "片尾注记"));
    advance.append(ending);
  }
  root.append(stage);
  refreshPopoverAnchor();
  void updateAvatarStage(app, stage, stageAvatars);
}
/**
 * A model's expressions or motions became known (its file loaded): update the
 * canvas for the portraits on stage, without rebuilding the stage.
 */
export function refreshStageAvatars(app: ReaderContext) {
  const stage = document.querySelector<HTMLElement>(".stage");
  if (!stage || !app.avatarLibrary) return;
  const avatars: StageAvatar[] = [];
  for (const portrait of stage.querySelectorAll<HTMLElement>(
    ".stage-portrait",
  )) {
    const character = app.character(portrait.dataset.characterId);
    if (!character || app.floating?.isFloating(character.id)) continue;
    avatars.push({
      ...app.resolveAvatar(portrait.dataset.lineId ?? "", character.id),
      anchor: portrait,
      speaking: portrait.dataset.speaking === "true",
    });
  }
  void updateAvatarStage(app, stage, avatars);
}
export function stageSlot(
  app: ReaderContext,
  characterId: string,
  line: Line,
  side: "left" | "right",
  avatars: StageAvatar[],
) {
  const character = app.character(characterId);
  // Nobody speaks on an annotation step.
  const speaking =
    line.kind !== "annotation" &&
    (speaks(line, characterId) || (!line.speakers.length && side === "right"));
  const previous = app.stageSteps
    .slice(0, app.current + 1)
    .reverse()
    .find((item) => speaks(item, characterId));
  const target = speaking ? line : previous;
  const slot = element(
    "div",
    `stage-slot ${side} ${speaking ? "speaking" : ""}`,
  );
  slot.setAttribute("aria-hidden", String(!speaking));
  slot.style.setProperty("--character", character?.color ?? "#686966");
  if (!character) {
    // Empty when there is no character for this side (on an annotation).
    if (line.kind === "annotation") return slot;
    slot.classList.add("neutral-speaker");
    slot.append(element("strong", "", "未标注对白"));
    return slot;
  }
  const appearance = app.avatarLibrary
    ? app.resolveAvatar(target?.id ?? "", character.id)
    : undefined;
  const portrait = button(
    "",
    () => {
      if (speaking)
        app.openAppearance(portrait, memberIds(line), {
          characterId: character.id,
          side,
          rings: true,
        });
    },
    "stage-portrait avatar-stage-anchor",
    speaking ? `${character.name}：模型与状态` : `${character.name} · 未发言`,
  );
  portrait.dataset.uiKey = `stage-avatar:${characterId}`;
  portrait.dataset.characterId = characterId;
  portrait.dataset.lineId = target?.id ?? "";
  portrait.dataset.speaking = String(speaking);
  portrait.dataset.modelKind = appearance?.model?.kind ?? "initial";
  portrait.setAttribute("aria-disabled", String(!speaking));
  portrait.title = "";
  portrait.append(thumbnail(appearance?.model, character.name[0]));
  let hover: ReturnType<typeof setTimeout>;
  portrait.onpointerenter = (event) => {
    if (speaking && event.pointerType === "mouse" && !hasOverlay())
      hover = setTimeout(() => {
        if (portrait.isConnected && !hasOverlay())
          app.openAppearance(portrait, memberIds(line), {
            characterId: character.id,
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
  if (speaking) name.append(element("span", "stage-speaking-status", "发言中"));
  // Model details show only in the portrait's picker (§3.6).
  slot.append(portrait, name);
  const floating = app.floating?.isFloating(characterId) ?? false;
  slot.classList.toggle("avatar-detached", floating);
  if (appearance && !floating)
    avatars.push({ ...appearance, anchor: portrait, speaking });
  app.bindAvatarDrag(portrait, characterId, () =>
    app.resolveAvatar(target?.id ?? "", character.id),
  );
  return slot;
}
