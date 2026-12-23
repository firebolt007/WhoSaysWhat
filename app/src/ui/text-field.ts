import { element } from "./dom";

// Typing in text fields: the input method check every key handler needs, and
// a field edited in place (a name, a title).

/**
 * Keys pressed while a Chinese or Japanese input method is choosing
 * characters belong to it: Enter there confirms the characters. (Safari
 * reports such keys as keyCode 229 without isComposing.)
 */
export const composing = (event: KeyboardEvent) =>
  event.isComposing || event.keyCode === 229;

/**
 * A text field edited in place. Enter or leaving the field commits; Escape
 * puts the saved text back. `commit` gets the trimmed text and may return
 * what the field shows instead (a refused or a default name). Only a changed
 * text is committed.
 *
 * `once` makes a one-off field, such as a new collection's name: it commits
 * even unchanged, Escape calls `cancel`, and either happens once only, even
 * if a redraw then takes the field away and blurs it.
 */
export function inlineField(
  className: string,
  label: string,
  options: {
    value?: string;
    placeholder?: string;
    once?: boolean;
    commit: (text: string) => string | void;
    cancel?: () => void;
  },
): HTMLInputElement {
  const input = element("input", className);
  let saved = options.value ?? "";
  input.value = saved;
  if (options.placeholder) input.placeholder = options.placeholder;
  input.setAttribute("aria-label", label);
  let cancelled = false;
  let done = false;
  input.addEventListener("keydown", (event) => {
    if (composing(event)) return;
    if (event.key === "Enter") input.blur();
    if (event.key === "Escape") {
      cancelled = true;
      input.value = saved;
      input.blur();
    }
  });
  input.addEventListener("blur", () => {
    if (done) return;
    if (options.once) done = true;
    if (cancelled) {
      cancelled = false;
      options.cancel?.();
      return;
    }
    if (!options.once && input.value === saved) return;
    saved = options.commit(input.value.trim()) ?? input.value.trim();
    input.value = saved;
  });
  return input;
}
