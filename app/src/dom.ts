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
