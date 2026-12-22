import { button, element } from "./dom";

const root = document.querySelector<HTMLElement>("#overlay-root")!;
let trigger: HTMLElement | null = null;
let cleanup: (() => void) | undefined;
let panel: HTMLElement | null = null;
export function hasOverlay() {
  return panel !== null;
}

export function closeOverlay(restoreFocus = false) {
  root.replaceChildren();
  cleanup?.();
  cleanup = undefined;
  if (trigger?.tagName !== "SUMMARY")
    trigger?.setAttribute("aria-expanded", "false");
  if (restoreFocus) trigger?.focus();
  trigger = null;
  panel = null;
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
  const key = trigger.dataset.uiKey;
  const anchor = key
    ? Array.from(document.querySelectorAll<HTMLElement>("[data-ui-key]")).find(
        (node) => node.dataset.uiKey === key,
      )
    : trigger;
  if (!anchor?.isConnected) {
    closeOverlay();
    return null;
  }
  if (trigger !== anchor && trigger.tagName !== "SUMMARY")
    trigger.setAttribute("aria-expanded", "false");
  trigger = anchor;
  if (anchor.tagName !== "SUMMARY")
    anchor.setAttribute("aria-expanded", "true");
  if (panel.classList.contains("avatar-ring-popover")) return anchor;
  const rect = anchor.getBoundingClientRect();
  const width = panel.getBoundingClientRect().width;
  panel.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - width - 8))}px`;
  const height = panel.getBoundingClientRect().height;
  panel.style.top = `${Math.max(8, rect.bottom + height + 12 > innerHeight ? rect.top - height - 8 : rect.bottom + 8)}px`;
  return anchor;
}

export function openModal(title: string, content: HTMLElement) {
  closeOverlay();
  trigger = document.activeElement as HTMLElement;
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
      "button, input, textarea, select, [tabindex='0']",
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
