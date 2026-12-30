import { button, element } from "../ui/dom";
import { closeOverlay, openPopover } from "../ui/overlay";

// The menu of 「播放」 when a group has several scripts (doc/FEAT_SCRIPT.md
// step 4), in one of the app's popovers. Apart from the scene, which also
// runs on pages without the app's overlay.

/** A script as the menu lists it. */
export interface ScriptChoice {
  id: string;
  name: string;
  /** How many lines it has. */
  lines: number;
}

/**
 * Open the menu on `anchor`; `onClose` runs however it closes, before
 * `choose`. Returns what closes it; none when it was open and this closed it.
 */
export function openScriptMenu(
  anchor: HTMLElement,
  scripts: readonly ScriptChoice[],
  choose: (id: string) => void,
  onClose: () => void,
): (() => void) | undefined {
  const menu = element("div", "script-menu");
  menu.append(element("p", "menu-heading", "播放台词集"));
  for (const { id, name, lines } of scripts) {
    const item = button(
      "",
      () => {
        closeOverlay();
        choose(id);
      },
      "menu-item",
    );
    item.append(element("span", "", name), element("small", "", `${lines} 句`));
    menu.append(item);
  }
  openPopover(anchor, menu, onClose);
  if (!menu.isConnected) return undefined;
  menu.querySelector<HTMLElement>(".menu-item")?.focus({ preventScroll: true });
  return () => closeOverlay();
}
