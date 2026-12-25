// Pointer gestures shared by the screens (doc/UI_IMPLEMENTATION_V2.md,
// "Control states"): a delayed hover that opens a preview, and the touch
// long press that stands in for hovering. Mouse-drag scrolling of lists is
// in drag-scroll.ts.

/**
 * Hover intent: when the mouse has rested on `target` for `delay` ms,
 * `open` runs. Leaving (`leave`, the target unless given), pressing or a
 * cancelled pointer before then calls it off; `onLeave` runs on every
 * leave. Only a mouse hovers: touch and pens go by tap or long press.
 * `when` can refuse to start (already open, another overlay showing).
 * Returns a function that cancels a pending open.
 */
export function hoverIntent(
  target: HTMLElement,
  delay: number,
  open: () => void,
  options: {
    leave?: HTMLElement;
    when?: () => boolean;
    onLeave?: () => void;
  } = {},
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => clearTimeout(timer);
  target.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "mouse" || options.when?.() === false) return;
    cancel();
    timer = setTimeout(open, delay);
  });
  (options.leave ?? target).addEventListener("pointerleave", () => {
    cancel();
    options.onLeave?.();
  });
  target.addEventListener("pointerdown", cancel);
  target.addEventListener("pointercancel", cancel);
  return cancel;
}

/**
 * Touch: a 450ms press reveals the hover controls (class "peek") for 3.5s;
 * the click that ends that press is dropped (UI_IMPLEMENTATION_V2 "Control
 * states"). Moving more than 10px is a scroll, not a press.
 */
export function longPress(node: HTMLElement) {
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

/** The click that ends a drag lands on the item below: drop it. */
export function swallowClick(area: HTMLElement): void {
  const swallow = (event: MouseEvent) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  area.addEventListener("click", swallow, { capture: true, once: true });
  // If no click follows (released outside the item), forget it.
  setTimeout(() => area.removeEventListener("click", swallow, true), 0);
}
