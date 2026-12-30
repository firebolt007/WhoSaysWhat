export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text?: string,
) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
export function button(
  text: string,
  action: (event: MouseEvent) => void,
  className = "tool",
  label?: string,
) {
  const node = element("button", className, text);
  node.type = "button";
  if (label) {
    node.setAttribute("aria-label", label);
    node.title = label;
  }
  node.addEventListener("click", action);
  return node;
}
export function ruby(text: string) {
  const fragment = document.createDocumentFragment();
  const pattern = /([一-龯々〆ヵヶ]+)[(（]([ぁ-ゖァ-ヺー\s]+)[)）]/g;
  let end = 0;
  for (const match of text.matchAll(pattern)) {
    fragment.append(text.slice(end, match.index));
    const node = element("ruby", "", match[1]);
    node.append(element("rt", "", match[2]));
    fragment.append(node);
    end = match.index! + match[0].length;
  }
  fragment.append(text.slice(end));
  return fragment;
}
export function highlighted(text: string, query: string) {
  const fragment = document.createDocumentFragment();
  if (!query) {
    fragment.append(text);
    return fragment;
  }
  let offset = 0;
  let index: number;
  while (
    (index = text
      .toLocaleLowerCase()
      .indexOf(query.toLocaleLowerCase(), offset)) >= 0
  ) {
    fragment.append(
      text.slice(offset, index),
      element("mark", "", text.slice(index, index + query.length)),
    );
    offset = index + query.length;
  }
  fragment.append(text.slice(offset));
  return fragment;
}

/** Line icons on a 24 × 24 grid with 1.8-unit round strokes (style.css .glyph). */
export const ICONS = {
  bell: "M6 9a6 6 0 0 1 12 0c0 5 2 6 2 8H4c0-2 2-3 2-8ZM10 20a2.5 2.5 0 0 0 4 0M12 2v1",
  info: "M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM12 7.5v.2M10.5 11H12v5.5m-1.5 0h3",
  plus: "M4 12h16M12 4v16",
  minus: "M5 12h14",
  back: "M19 12H5m6-6-6 6 6 6",
  hide: "M3 3l18 18M10 5q7-1 12 7l-3 4M6 7l-4 5q5 8 13 6M10 10a3 3 0 0 0 4 4",
  trash: "M3 6h18M9 5V3h6v2M5 6l1 15h12l1-15M10 10v7m4-7v7",
  x: "M6 6l12 12M6 18L18 6",
  down: "M6 9l6 6 6-6",
  check: "M4 12l5 5L20 6",
  star: "M12 2l3 6.4 7 1-5 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5-5 7-1Z",
  inbox: "M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5",
  lines: "M4 6h16M4 12h16M4 18h10",
  bubble: "M4 5h16v11H10l-5 4v-4H4z",
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20",
  share: "M12 15V4m-4 4 4-4 4 4M6 12v8h12v-8",
  open: "M10 5H5v14h14v-5M10 14 20 4m-7 0h7v7",
  left: "M15 6l-6 6 6 6",
  history: "M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4M12 8v4.5l3 2",
  right: "M9 6l6 6-6 6",
  export: "M4 15v5h16v-5M12 15V3m-5 5 5-5 5 5",
  play: "M7 5l12 7-12 7Z",
  /** Two arrows, one each way (⇄): switch to another model. */
  switch: "M4 8h16m-4-4 4 4-4 4M20 16H4m4-4-4 4 4 4",
} as const;

export function icon(
  name: keyof typeof ICONS,
  className = "",
  viewBox = "0 0 24 24",
): SVGSVGElement {
  return svgPath(ICONS[name], `glyph ${className}`.trim(), viewBox);
}

/** A button with a line icon before its label (none for an icon alone). */
export function iconButton(
  name: keyof typeof ICONS,
  text: string,
  action: (event: MouseEvent) => void,
  className = "text-button",
  label?: string,
): HTMLButtonElement {
  const node = button(text, action, className, label);
  node.prepend(icon(name));
  return node;
}

/** An icon-only tool button; its label is its accessible name. */
export function tool(
  name: keyof typeof ICONS,
  action: (event: MouseEvent) => void,
  className: string,
  label: string,
): HTMLButtonElement {
  return iconButton(name, "", action, `tool ${className}`.trim(), label);
}

/**
 * An on/off switch: a button with role "switch", its label, then a small
 * track (style.css .switch). The caller changes the state.
 */
export function switchButton(
  text: string,
  checked: boolean,
  action: (event: MouseEvent) => void,
  className = "",
): HTMLButtonElement {
  const node = button(text, action, `switch-button ${className}`.trim());
  node.setAttribute("role", "switch");
  node.setAttribute("aria-checked", String(checked));
  node.append(element("span", "switch"));
  return node;
}

/** An aria-hidden SVG with one path. */
export function svgPath(d: string, className: string, viewBox: string) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", className);
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", d);
  svg.append(path);
  return svg;
}
