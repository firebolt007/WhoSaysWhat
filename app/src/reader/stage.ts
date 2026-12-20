import type { StageAvatar } from "../avatar-ui/stage";
import { appearanceLabel } from "../avatar-ui/picker";
import { thumbnail } from "../avatar-ui/thumbnails";
import { speaks } from "../characters";
import { button, element } from "../dom";
import {
  closeOverlay,
  hasOverlay,
  notify,
  refreshPopoverAnchor,
} from "../overlay";
import { memberIds } from "../reading";
import type { Line } from "../types";
import type { ReaderContext } from "./context";
import { addMenu, offStageAll, toggleOffStage } from "./selection";
import { annotationBox, body, longPress, translationVisible } from "./text";

// Stage mode (逐句模式): one step at a time between two character slots, over
// a shared avatar canvas. Moved from main.ts unchanged (step 5a); the v2
// changes come in 5b.

const root = document.querySelector<HTMLElement>("#app")!;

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
        const stage = new AvatarStage(app.avatarLibrary!, document, () =>
          app.refreshAvatarThumbnails(),
        );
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
  const top = element("div", "stage-top");
  const controls = element("div");
  controls.append(
    button(
      "上一句",
      () => app.jump(app.shown[app.shown.length - 1].id),
      "outlined",
    ),
    button("记录", () => app.setMode("text"), "outlined"),
  );
  top.append(element("span", "", title), controls);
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
  stage.append(top, element("div", "stage-middle"), context, box);
  root.append(stage);
}
/** Stage mode (逐句): the current step, its two slots and the dialogue box. */
export function renderStage(app: ReaderContext) {
  app.avatarResolutions.clear();
  const stage = element("main", "stage");
  app.current = Math.min(app.current, Math.max(0, app.shown.length - 1));
  if (app.stageEnded && app.shown.length) {
    renderStageEnd(app, stage);
    return;
  }
  const line = app.shown[app.current];
  if (!line) {
    stage.classList.add("stage-empty");
    if (app.trailingAnnotations.length)
      stage.append(annotationBox(app.trailingAnnotations, "stage-annotations"));
    stage.append(element("p", "empty", "本段没有对白。"));
    root.append(stage);
    return;
  }
  const top = element("div", "stage-top");
  top.append(
    element("span", "", `${line.scene}　·　第 ${app.current + 1} 条对话`),
  );
  const controls = element("div");
  const previous = button(
    "上一句",
    () => app.jump(app.shown[Math.max(0, app.current - 1)].id),
    "outlined",
  );
  previous.disabled = app.current === 0;
  controls.append(
    previous,
    button("记录", () => app.setMode("text"), "outlined"),
  );
  top.append(controls);
  stage.append(top);
  const middle = element("div", "stage-middle");
  const main = app.data.settings.main ?? "unknown";
  const previousOther = app.shown
    .slice(0, app.current + 1)
    .reverse()
    .find((l) => l.speakers[0] && !speaks(l, main));
  const nextOther = app.shown
    .slice(app.current + 1)
    .find((l) => l.speakers[0] && !speaks(l, main));
  const other = !line.speakers.length
    ? "unknown"
    : (previousOther?.speakers[0] ?? nextOther?.speakers[0] ?? "unknown");
  const history = element("div", "stage-history");
  app.shown
    .slice(Math.max(0, app.current - 5), app.current)
    .forEach((past, i, all) => {
      const item = element(
        "div",
        `history-line ${app.isMain(past) ? "history-left" : "history-right"}`,
      );
      item.style.opacity = String((i + 1) / (all.length + 1));
      item.style.filter = `blur(${Math.max(0, all.length - i - 3) * 0.35}px)`;
      item.style.fontSize = `${0.75 + i * 0.05}rem`;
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
  const context = element("div", "stage-context");
  const annotations = app.steps[app.current]?.annotations ?? [];
  if (annotations.length) {
    context.tabIndex = 0;
    context.setAttribute("role", "region");
    context.setAttribute("aria-label", "场景注记");
    context.append(annotationBox(annotations, "stage-annotations"));
  }
  stage.append(context);
  const box = element(
    "div",
    `dialogue-box ${app.isMain(line) ? "speaking-left" : "speaking-right"}`,
  );
  box.style.setProperty("--character", app.color(line));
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
  advance.append(body(app, line, translationVisible(app, line)));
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
    if (app.current + 1 < app.shown.length)
      app.jump(app.shown[app.current + 1].id);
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
  const advanceButton = button(
    app.current + 1 === app.shown.length
      ? app.collection().type === "orig"
        ? "结束本集"
        : "结束台词集"
      : "点击对话框，继续下一句",
    next,
    "stage-advance",
    app.current + 1 === app.shown.length
      ? app.collection().type === "orig"
        ? "结束本集"
        : "结束台词集"
      : "下一句",
  );
  hint.append(advanceButton);
  if (!app.hasCanonicalSpeaker(line)) {
    const target = app.shown.findIndex(
      (item, index) => index > app.current && app.hasCanonicalSpeaker(item),
    );
    const skip = button(
      "跳过未标注对白",
      (event) => {
        event.stopPropagation();
        if (target >= 0) app.jump(app.shown[target].id);
        else finishStage(app);
      },
      "text-button stage-skip-unlabeled",
    );
    if (target < 0)
      skip.title =
        app.collection().type === "orig"
          ? "跳过剩余未标注对白，结束本集"
          : "跳过剩余未标注对白，结束台词集";
    hint.append(skip);
  }
  box.append(namePlate, organising, advance, hint);
  longPress(box);
  stage.append(box);
  if (app.current === app.shown.length - 1 && app.trailingAnnotations.length) {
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
export function stageSlot(
  app: ReaderContext,
  characterId: string,
  line: Line,
  side: "left" | "right",
  avatars: StageAvatar[],
) {
  const character = app.character(characterId);
  const speaking =
    speaks(line, characterId) || (!line.speakers.length && side === "right");
  const previous = app.shown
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
  slot.append(
    portrait,
    name,
    element(
      "small",
      "avatar-model-caption",
      appearance ? appearanceLabel(appearance) : "姓名首字",
    ),
  );
  const floating = app.floating?.isFloating(characterId) ?? false;
  slot.classList.toggle("avatar-detached", floating);
  if (appearance && !floating)
    avatars.push({ ...appearance, anchor: portrait, speaking });
  app.bindAvatarDrag(portrait, characterId, () =>
    app.resolveAvatar(target?.id ?? "", character.id),
  );
  return slot;
}
