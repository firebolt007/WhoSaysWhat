import { castIds } from "./cast";
import { button, element } from "./dom";
import type { Character, Collection, ReaderData } from "./types";

// The character page (角色后台), the home page: doc/CHARACTER_PAGE_V2.md.
// So far: the cast strip and 「开始！」. Editing the cast, the collection
// picker and import/export follow (local/implement_progress.md, step 3).

export interface HomeContext {
  data: ReaderData;
  character(id: string): Character | undefined;
  collection(): Collection;
  start(): void;
}

export function renderHome(app: HomeContext): HTMLElement {
  const page = element("section", "home");
  const strip = element("div", "cast-strip");
  strip.setAttribute("aria-label", "今天上场");
  strip.append(element("h2", "cast-label", "今天上场"));
  const members = element("div", "cast-members");
  const ids = castIds(app.data.settings);
  for (const id of ids) {
    const character = app.character(id);
    if (!character) continue;
    const main = id === app.data.settings.main;
    const chip = element("span", `cast-chip${main ? " main" : ""}`);
    chip.style.setProperty("--character", character.color);
    if (main) chip.append(element("span", "cast-star", "★"));
    chip.append(element("span", "cast-name", character.name));
    if (main) chip.append(element("small", "cast-role", "主视角"));
    members.append(chip);
  }
  if (!ids.length)
    members.append(element("span", "muted", "还没有人上场"));
  const start = button("开始！", () => app.start(), "primary start");
  start.disabled = !app.data.settings.main;
  strip.append(
    members,
    element("span", "cast-collection", app.collection().name),
    start,
  );
  page.append(strip);
  return page;
}
