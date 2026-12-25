import { addToCast, selectCollection } from "../cast";
import { searchEpisodes, searchHits } from "../search";
import { joinBreaks, plainJapanese, time } from "../text";
import type { Line } from "../types";
import { button, element, highlighted } from "../ui/dom";
import { closeOverlay, openModal } from "../ui/overlay";
import type { ReaderContext } from "./context";

// 「搜索台词」 (UI_IMPLEMENTATION_V2 "Search and Aa"): a modal that searches
// the original episode by episode (search.ts), all characters or only the
// cast, and groups the hits by episode. A hit opens its line in the
// original collection, with its speakers added to the cast.

export function openSearch(app: ReaderContext) {
  const content = element("div", "search-content");
  const input = element("input", "search-input");
  input.type = "search";
  input.placeholder = "输入日文或中文，例如：銀髪、切腹、危险";
  input.setAttribute("aria-label", "搜索台词");
  const scopes = element("div", "search-scopes"),
    status = element("span", "muted");
  let selectedOnly = false,
    generation = 0;
  const all = button(
    "所有角色",
    () => {
      selectedOnly = false;
      all.setAttribute("aria-pressed", "true");
      selected.setAttribute("aria-pressed", "false");
      void search();
    },
    "scope-button",
  );
  const selected = button(
    `只搜 ${app
      .characters()
      .filter((c) => app.isCast(c.id))
      .map((c) => c.name)
      .join("、")}`,
    () => {
      selectedOnly = true;
      all.setAttribute("aria-pressed", "false");
      selected.setAttribute("aria-pressed", "true");
      void search();
    },
    "scope-button",
  );
  all.setAttribute("aria-pressed", "true");
  selected.setAttribute("aria-pressed", "false");
  scopes.append(all, selected, status);
  const results = element("div", "search-results");
  results.append(
    element("p", "empty muted", "输入关键词后，按需搜索原作各集。"),
  );
  content.append(input, scopes, results);
  openModal("搜索台词", content);
  input.focus();
  let debounce: ReturnType<typeof setTimeout>;
  input.oninput = () => {
    generation++;
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      void search();
    }, 250);
  };
  const search = async () => {
    const token = ++generation,
      query = input.value.trim().toLocaleLowerCase();
    results.replaceChildren();
    if (!query) {
      status.textContent = "";
      results.append(element("p", "empty muted", "输入关键词开始搜索。"));
      return;
    }
    const episodes = searchEpisodes(
      app.archive.episodes,
      app.characters(),
      new Set(app.castIds()),
      selectedOnly,
    );
    let count = 0,
      loaded = 0,
      failed = 0;
    const queue = [...episodes];
    const matches = new Map<number, Line[]>();
    const paint = () => {
      if (token !== generation || !content.isConnected) return;
      status.textContent = `${count} 条 · 已搜索 ${loaded}/${episodes.length} 集${failed ? ` · ${failed} 集加载失败` : ""}`;
      const nodes: HTMLElement[] = [];
      for (const [episode, lines] of [...matches.entries()].sort(
        (a, b) => a[0] - b[0],
      )) {
        nodes.push(element("h3", "search-episode", `第 ${episode} 集`));
        for (const line of lines) {
          const hit = button(
            "",
            () => {
              selectCollection(app.data.settings, "orig");
              app.page = "read";
              app.mode = "text";
              app.episode = episode;
              app.revealed.add(line.id);
              app.selected.clear();
              for (const speaker of line.speakers)
                addToCast(app.data.settings, speaker);
              app.persist();
              closeOverlay();
              void app.refresh(line.id);
            },
            "search-result",
          );
          hit.append(
            element(
              "strong",
              "",
              `${app.name(line)} · ${line.scene} · ${time(line.start)}`,
            ),
          );
          const ja = element("p", "ja"),
            zh = element("p", "zh");
          ja.append(
            highlighted(plainJapanese(joinBreaks(line.ja, "ja")), query),
          );
          zh.append(highlighted(joinBreaks(line.zh, "zh"), query));
          hit.append(ja, zh);
          nodes.push(hit);
        }
      }
      results.replaceChildren(...nodes);
      if (!count)
        results.append(
          element(
            "p",
            "empty muted",
            loaded < episodes.length
              ? "正在搜索…"
              : failed
                ? "部分数据未能加载，可重新搜索重试。"
                : "没有找到相关台词。",
          ),
        );
    };
    const worker = async () => {
      while (queue.length && token === generation && content.isConnected) {
        const episode = queue.shift()!;
        try {
          const lines = await app.archive.load(episode.episode);
          if (token !== generation || !content.isConnected) return;
          const hits = searchHits(
            lines,
            query,
            new Set(app.castIds()),
            selectedOnly,
          );
          if (hits.length) matches.set(episode.episode, hits);
          count += hits.length;
        } catch {
          failed++;
        }
        loaded++;
        if (loaded % 6 === 0 || !queue.length) paint();
      }
    };
    paint();
    await Promise.all([worker(), worker(), worker()]);
    paint();
  };
}
