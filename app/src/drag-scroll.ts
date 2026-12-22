// Mouse-drag scrolling for the list controls (doc/UI_IMPLEMENTATION_V2.md,
// "Scrolling within controls"; the prototype's v-drag-scroll directive).
// When a list overflows along its axis, pressing the primary mouse button
// inside it and moving at least 5px along the axis scrolls it: the scroll
// offset follows the pointer in reverse. The click at the end of a drag is
// swallowed, so a drag never presses the item under the pointer; a shorter
// movement is still an ordinary click. Touch, pens and native scrollbars
// keep their own behaviour. Over a horizontal strip, a plain vertical wheel
// moves it sideways while it can still move.

export type Axis = "x" | "y";

/** How far the pointer must travel along the axis before a drag starts. */
export const DRAG_THRESHOLD = 5;

/** Fields where a horizontal drag selects text instead. */
const TEXT_FIELD = "input, textarea, select, [contenteditable]";

/** Make `area` drag-scrollable along `axis`. Returns a function that undoes it. */
export function dragScroll(area: HTMLElement, axis: Axis): () => void {
  const controller = new AbortController();
  const { signal } = controller;
  area.dataset.dragScroll = axis;
  const overflows = () =>
    axis === "x"
      ? area.scrollWidth > area.clientWidth
      : area.scrollHeight > area.clientHeight;
  area.addEventListener(
    "pointerdown",
    (down) => {
      if (down.pointerType !== "mouse" || down.button !== 0 || !overflows())
        return;
      const target = down.target as Element | null;
      // Selecting text in a line's field, or keeping an existing selection,
      // wins over scrolling.
      if (axis === "x" && target?.closest(TEXT_FIELD)) return;
      if (getSelection()?.toString()) return;
      const start = axis === "x" ? down.clientX : down.clientY;
      const offset = axis === "x" ? area.scrollLeft : area.scrollTop;
      let dragging = false;
      const moves = new AbortController();
      const end = () => {
        moves.abort();
        area.classList.remove("drag-scrolling");
        if (area.hasPointerCapture(down.pointerId))
          area.releasePointerCapture(down.pointerId);
      };
      area.addEventListener(
        "pointermove",
        (move) => {
          const travel = (axis === "x" ? move.clientX : move.clientY) - start;
          if (!dragging) {
            if (Math.abs(travel) < DRAG_THRESHOLD) return;
            dragging = true;
            area.setPointerCapture(down.pointerId);
            area.classList.add("drag-scrolling");
          }
          if (axis === "x") area.scrollLeft = offset - travel;
          else area.scrollTop = offset - travel;
        },
        { signal: moves.signal },
      );
      area.addEventListener(
        "pointerup",
        () => {
          if (dragging) swallowClick(area);
          end();
        },
        { signal: moves.signal },
      );
      area.addEventListener("pointercancel", end, { signal: moves.signal });
    },
    { signal },
  );
  if (axis === "x")
    area.addEventListener(
      "wheel",
      (wheel) => {
        if (wheel.ctrlKey || wheel.metaKey || wheel.altKey || wheel.shiftKey)
          return;
        if (Math.abs(wheel.deltaY) <= Math.abs(wheel.deltaX)) return;
        const max = area.scrollWidth - area.clientWidth;
        const canMove =
          (wheel.deltaY > 0 && area.scrollLeft < max) ||
          (wheel.deltaY < 0 && area.scrollLeft > 0);
        if (!canMove) return;
        wheel.preventDefault();
        area.scrollLeft += wheel.deltaY;
      },
      { signal, passive: false },
    );
  return () => {
    controller.abort();
    delete area.dataset.dragScroll;
  };
}

/** The click that ends a drag lands on the item below: drop it. */
function swallowClick(area: HTMLElement): void {
  const swallow = (event: MouseEvent) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  area.addEventListener("click", swallow, { capture: true, once: true });
  // If no click follows (released outside the item), forget it.
  setTimeout(() => area.removeEventListener("click", swallow, true), 0);
}
