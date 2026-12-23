import type { ResolvedAppearance } from "../avatar/appearance";
import { thumbnail } from "../avatar-ui/thumbnails";
import { element } from "../ui/dom";
import { closeOverlay, notify } from "../ui/overlay";
import type { ReaderContext } from "./context";

/**
 * Drag a portrait out of its area to float it (FLOATING.md): past 8px a
 * preview follows the mouse; leaving the area by 20px opens the floating
 * window with the current appearance. The click that ends a drag is
 * dropped; Escape cancels.
 */
export function bindAvatarDrag(
  app: ReaderContext,
  portrait: HTMLElement,
  characterId: string,
  appearance: () => ResolvedAppearance,
) {
  const floating = app.floating;
  // Only a character the lists offer floats: no built-in while 「属性关闭」.
  const character = app.characters().find((c) => c.id === characterId);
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
    app.cancelAvatarDrag?.();
    const rect = portrait.getBoundingClientRect();
    const controller = new AbortController();
    let preview: HTMLElement | undefined;
    const cleanup = () => {
      controller.abort();
      preview?.remove();
      portrait.classList.remove("avatar-dragging");
      if (portrait.hasPointerCapture(event.pointerId))
        portrait.releasePointerCapture(event.pointerId);
      app.cancelAvatarDrag = undefined;
    };
    app.cancelAvatarDrag = cleanup;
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
