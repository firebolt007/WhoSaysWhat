import { button, element } from "./dom";

const root = document.querySelector<HTMLElement>("#overlay-root")!;
let trigger: HTMLElement | null = null;
let cleanup: (() => void) | undefined;
let panel: HTMLElement | null = null;
/** The open modal stays when the window resizes (`openModal`). */
let staysOnResize = false;
export function hasOverlay() {
  return panel !== null;
}

export function closeOverlay(restoreFocus = false) {
  root.replaceChildren();
  const onClose = cleanup;
  cleanup = undefined;
  onClose?.();
  // Focus first: a button may be visible only while expanded or focused.
  if (restoreFocus)
    (trigger?.isConnected ? trigger : trigger && redrawn(trigger))?.focus();
  if (trigger?.tagName !== "SUMMARY")
    trigger?.setAttribute("aria-expanded", "false");
  trigger = null;
  panel = null;
  staysOnResize = false;
}
/** The window resized: popovers and most modals close. */
export function closeOnResize() {
  if (!staysOnResize) closeOverlay();
}
/** The button that took this one's place in a redraw, by its `data-ui-key`. */
function redrawn(anchor: HTMLElement): HTMLElement | undefined {
  const key = anchor.dataset.uiKey;
  if (!key) return undefined;
  return Array.from(document.querySelectorAll<HTMLElement>("[data-ui-key]")).find(
    (node) => node.dataset.uiKey === key,
  );
}
export function openPopover(
  anchor: HTMLElement,
  content: HTMLElement,
  onClose?: () => void,
) {
  if (trigger === anchor) {
    closeOverlay();
    return;
  }
  closeOverlay();
  trigger = anchor;
  cleanup = onClose;
  // A native summary's expanded state belongs to its details element, not to
  // the temporary hover preview anchored beside it.
  if (anchor.tagName !== "SUMMARY")
    anchor.setAttribute("aria-expanded", "true");
  const card = element("div", "popover");
  card.setAttribute("role", "dialog");
  card.setAttribute(
    "aria-label",
    anchor.getAttribute("aria-label") ?? anchor.textContent ?? "菜单",
  );
  card.append(content);
  panel = card;
  root.append(card);
  refreshPopoverAnchor();
}

// A reader redraw replaces buttons; keep an open popover tied to the new one.
export function refreshPopoverAnchor(): HTMLElement | null {
  if (!panel?.classList.contains("popover") || !trigger) return null;
  const anchor = trigger.dataset.uiKey ? redrawn(trigger) : trigger;
  if (!anchor?.isConnected) {
    closeOverlay();
    return null;
  }
  if (trigger !== anchor && trigger.tagName !== "SUMMARY")
    trigger.setAttribute("aria-expanded", "false");
  trigger = anchor;
  if (anchor.tagName !== "SUMMARY")
    anchor.setAttribute("aria-expanded", "true");
  // These place themselves: the picker ring, and the month (home/month-sheet.ts).
  if (panel.matches(".avatar-ring-popover, .month-popover")) return anchor;
  if (panel.classList.contains("popover-attached")) {
    hang(panel, anchor);
    return panel ? anchor : null;
  }
  const rect = anchor.getBoundingClientRect();
  const width = panel.getBoundingClientRect().width;
  panel.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - width - 8))}px`;
  const height = panel.getBoundingClientRect().height;
  panel.style.top = `${Math.max(8, rect.bottom + height + 12 > innerHeight ? rect.top - height - 8 : rect.bottom + 8)}px`;
  return anchor;
}

/**
 * Keep the open popover hanging from its trigger as the page scrolls, the
 * window resizes or the popover's height changes (the reader's model picker,
 * UI_IMPLEMENTATION_V2 "Avatar and model"). A redraw finds the new trigger
 * through `refreshPopoverAnchor`.
 */
export function followAnchor(card: HTMLElement): void {
  if (card !== panel) return;
  card.classList.add("popover-attached");
  const place = () => {
    if (panel === card) refreshPopoverAnchor();
  };
  const observer = new ResizeObserver(place);
  observer.observe(card);
  addEventListener("scroll", place, { passive: true });
  addEventListener("resize", place);
  const onClose = cleanup;
  cleanup = () => {
    observer.disconnect();
    removeEventListener("scroll", place);
    removeEventListener("resize", place);
    onClose?.();
  };
  place();
}

/** The gap between the trigger and the popover, and the screen margin. */
const GAP = 11;
const MARGIN = 8;

/**
 * Below the trigger, or above it when there is more room there; aligned with
 * its line's side (left for the main side, right for the other) and kept
 * 8px inside the screen, the pin pointing at the trigger's centre. In page
 * coordinates, so it scrolls with the page. Closed once the trigger has
 * gone under the sticky header or below the screen.
 */
function hang(card: HTMLElement, anchor: HTMLElement): void {
  const box = anchor.getBoundingClientRect();
  const header =
    document.querySelector(".reader-header")?.getBoundingClientRect().bottom ?? 0;
  if (box.bottom <= header || box.top >= innerHeight) {
    closeOverlay();
    return;
  }
  card.style.setProperty("--character", anchor.style.getPropertyValue("--character"));
  const content = card.firstElementChild as HTMLElement | null;
  const below = innerHeight - box.bottom - GAP - MARGIN;
  const above = box.top - header - GAP - MARGIN;
  const natural = (content?.scrollHeight ?? 0) + 2;
  const up = natural > below && above > below;
  if (content) content.style.maxHeight = `${Math.max(56, up ? above : below)}px`;
  const width = card.offsetWidth;
  const x = anchor.closest(".other-side") ? box.right - width : box.left;
  const left = Math.max(
    MARGIN,
    Math.min(x, document.documentElement.clientWidth - width - MARGIN),
  );
  card.dataset.side = up ? "above" : "below";
  card.style.setProperty("--pin", `${box.left + box.width / 2 - left}px`);
  card.style.left = `${left + scrollX}px`;
  const top = up ? box.top - GAP - card.offsetHeight : box.bottom + GAP;
  card.style.top = `${top + scrollY}px`;
}

/**
 * `onClose` runs however the modal closes, before focus goes back to the
 * button that opened it. `staysOnResize` is for one with typing in it: a
 * phone turning, or its keyboard opening, resizes the window.
 */
export function openModal(
  title: string,
  content: HTMLElement,
  options: { onClose?: () => void; staysOnResize?: boolean } = {},
) {
  closeOverlay();
  trigger = document.activeElement as HTMLElement;
  cleanup = options.onClose;
  staysOnResize = options.staysOnResize ?? false;
  const backdrop = element("div", "modal-backdrop");
  const card = element("section", "modal");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-label", title);
  const heading = element("div", "modal-heading");
  heading.append(
    element("h2", "", title),
    button("×", () => closeOverlay(true), "tool", "关闭"),
  );
  card.append(heading, content);
  backdrop.append(card);
  root.append(backdrop);
  panel = card;
  card.querySelector<HTMLElement>("input, button, textarea")?.focus();
}
// Picker triggers can switch popovers directly; other outside clicks only dismiss.
document.addEventListener(
  "click",
  (event) => {
    if (!panel) return;
    const target = event.target as Node;
    if (!panel.contains(target) && !trigger?.contains(target)) {
      const switchPicker =
        panel.classList.contains("popover") &&
        event.target instanceof Element &&
        Boolean(event.target.closest("button[data-ui-key]"));
      closeOverlay();
      if (!switchPicker) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }
  },
  true,
);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && panel) {
    closeOverlay(true);
    event.stopImmediatePropagation();
    return;
  }
  if (event.key !== "Tab" || !panel?.closest(".modal-backdrop")) return;
  const focusable = [
    ...panel.querySelectorAll<HTMLElement>(
      "button, input, textarea, select, a[href], summary, [tabindex='0']",
    ),
  ].filter((n) => !n.hasAttribute("disabled"));
  const first = focusable[0],
    last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first?.focus();
  }
});

const toast = document.querySelector<HTMLElement>("#toast")!;
let timer: ReturnType<typeof setTimeout>;
export function notify(message: string, undo?: () => void, edit?: () => void) {
  clearTimeout(timer);
  toast.replaceChildren(element("span", "", message));
  if (undo)
    toast.append(
      button(
        "撤销",
        () => {
          undo();
          hideToast();
        },
        "toast-link",
      ),
    );
  if (edit)
    toast.append(
      button(
        "去编辑",
        () => {
          edit();
          hideToast();
        },
        "toast-edit",
      ),
    );
  toast.append(button("×", hideToast, "toast-link", "关闭提示"));
  toast.hidden = false;
  timer = setTimeout(hideToast, 5000);
}
function hideToast() {
  clearTimeout(timer);
  toast.hidden = true;
}
toast.addEventListener("mouseenter", () => clearTimeout(timer));
toast.addEventListener("mouseleave", () => {
  timer = setTimeout(hideToast, 2500);
});
