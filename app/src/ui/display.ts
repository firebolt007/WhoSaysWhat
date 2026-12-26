import type { Languages } from "../types";
import { button, element, switchButton } from "./dom";
import { notify, openPopover } from "./overlay";

/** Aa switches for backstage languages or a reader collection with notes. */
export function displayButton(
  display: Languages & { note?: boolean },
  changed: () => void,
  label = "显示设置",
) {
  const trigger = button("Aa", open, "tool display-trigger", label);
  trigger.dataset.uiKey = display.note === undefined ? "backstage-display" : "display";
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.setAttribute("aria-expanded", "false");
  return trigger;

  function open() {
    const content = element("div", "display-panel");
    for (const [key, name] of [
      ["ja", "原文"],
      ["zh", "翻译"],
      ["note", "备注"],
    ] as const) {
      const checked = display[key];
      if (checked === undefined) continue;
      const toggle = switchButton(name, checked, () => {
        const other = key === "ja" ? "zh" : key === "zh" ? "ja" : null;
        if (other && display[key] && !display[other]) {
          notify("至少显示一种语言");
          return;
        }
        display[key] = !display[key];
        toggle.setAttribute("aria-checked", String(display[key]));
        changed();
      }, "toggle-row");
      content.append(toggle);
    }
    openPopover(trigger, content);
  }
}
