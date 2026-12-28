import { button, element, tool } from "../ui/dom";
import type { ReaderContext } from "./context";

// The reader's progress (UI_IMPLEMENTATION_V2 "Toolbar and progress"):
// the original's episode histogram with the episode picker, or one cell per
// line of a personal collection (in stage mode, per step); which cells are
// lit follows the lines on screen (`updateVisible`) or the current step.

export function renderProgress(app: ReaderContext) {
  if (!app.progress) return;
  app.progress.replaceChildren();
  const collection = app.collection();
  // The episode distribution only in text mode; stage mode keeps the
  // episode selector in its compact row (§3.4).
  if (collection.type === "orig" && app.mode === "text") {
    const episodeBar = element("div", "episode-bar");
    episodeBar.setAttribute("aria-label", "按集数浏览");
    const expanded = new Set(app.expandedIds());
    const activeCharacters = app.characters().filter((c) => expanded.has(c.id));
    const maximum = Math.max(
      1,
      ...app.archive.episodes.map((ep) =>
        activeCharacters.reduce(
          (sum, c) => sum + (app.archive.counts.get(ep.episode)?.[c.id] ?? 0),
          0,
        ),
      ),
    );
    for (const ep of app.archive.episodes) {
      const counts = app.archive.counts.get(ep.episode) ?? {};
      const pick = button(
        "",
        () => {
          void app.setEpisode(ep.episode);
        },
        "episode-tick",
        `第 ${ep.episode} 集`,
      );
      pick.dataset.episode = String(ep.episode);
      pick.style.setProperty(
        "--label-shift",
        ep.episode >
          app.archive.episodes[app.archive.episodes.length - 1].episode * 0.85
          ? "-100%"
          : "0%",
      );
      pick.setAttribute("aria-current", String(ep.episode === app.episode));
      for (const c of activeCharacters) {
        const part = element("span");
        part.style.height = `${((counts[c.id] ?? 0) / maximum) * 100}%`;
        part.style.background = c.color;
        pick.append(part);
      }
      episodeBar.append(pick);
    }
    let dragging = false;
    episodeBar.addEventListener("pointerdown", () => {
      dragging = true;
    });
    episodeBar.addEventListener("pointerover", (event) => {
      if (!dragging || event.buttons !== 1) return;
      const target = (event.target as HTMLElement).closest<HTMLElement>(
        "[data-episode]",
      );
      if (target) {
        app.episode = Number(target.dataset.episode);
        updateEpisodeLabel(app);
      }
    });
    episodeBar.addEventListener("pointerup", () => {
      if (dragging) {
        dragging = false;
        void app.setEpisode(app.episode);
      }
    });
    app.progress.append(episodeBar);
    const legend = element("div", "progress-legend");
    const previous = tool("left", () => app.adjacentEpisode(-1), "", "上一集");
    const next = tool("right", () => app.adjacentEpisode(1), "", "下一集");
    const select = element("select", "episode-select");
    select.setAttribute("aria-label", "跳到集数");
    for (const ep of app.archive.episodes) {
      const opt = element(
        "option",
        "",
        `第 ${ep.episode} 集 · ${ep.netflix_episode}`,
      );
      opt.value = String(ep.episode);
      opt.selected = ep.episode === app.episode;
      select.append(opt);
    }
    select.onchange = () => {
      void app.setEpisode(Number(select.value));
    };
    const episodes = element("div", "episode-nav");
    episodes.append(previous, select, next);
    legend.append(
      element("span", "progress-caption", "柱高 = 所选角色的已标注台词量"),
      episodes,
    );
    app.progress.append(legend);
  }
  if (collection.type !== "orig" || app.mode === "stage") {
    // Stage mode: one cell per playback step, a neutral one per annotation.
    const stage = app.mode === "stage";
    const lines = stage ? app.stageSteps : app.shown;
    const lineBar = element("div", "line-bar");
    lineBar.classList.toggle("dense", lines.length > 100);
    for (const [index, line] of lines.entries()) {
      const note = line.kind === "annotation";
      const cell = button(
        "",
        () => app.jump(line.id),
        `line-tick${note ? " annotation-tick" : ""}`,
        `第 ${index + 1} 条${stage ? "" : "对话"}：${note ? "注记" : app.name(line)}`,
      );
      if (!note) cell.style.background = app.color(line);
      cell.dataset.index = String(index);
      cell.dataset.id = line.id;
      lineBar.append(cell);
    }
    app.progress.append(lineBar);
    // Stage mode counts steps in its compact row instead.
    if (!stage)
      app.progress.append(element("div", "line-progress-label muted"));
  }
  updateProgress(app);
}

export function updateEpisodeLabel(app: ReaderContext) {
  document
    .querySelectorAll<HTMLElement>(".episode-tick")
    .forEach((tick) =>
      tick.setAttribute(
        "aria-current",
        String(Number(tick.dataset.episode) === app.episode),
      ),
    );
}

export function updateProgress(app: ReaderContext) {
  app.progress?.querySelectorAll<HTMLElement>(".line-tick").forEach((cell) => {
    const index = Number(cell.dataset.index);
    cell.classList.toggle(
      "current",
      app.mode === "stage"
        ? !app.stageEnded && index === app.current
        : app.visible.includes(index),
    );
    cell.classList.toggle(
      "past",
      app.mode === "stage" && (app.stageEnded || index < app.current),
    );
  });
  const label = app.progress?.querySelector(".line-progress-label");
  if (label)
    label.textContent =
      app.mode === "stage"
        ? `${app.collection().type === "orig" ? `第 ${app.episode} 集 · ` : ""}${app.stageEnded ? `已结束 · 共 ${app.stageSteps.length} 条` : `第 ${app.stageSteps.length ? app.current + 1 : 0} / ${app.stageSteps.length} 条`}`
        : `第 ${app.visible.length ? app.visible[0] + 1 : 0}–${app.visible.length ? app.visible[app.visible.length - 1] + 1 : 0} 条 / 共 ${app.shown.length} 条对话`;
}

export function updateVisible(app: ReaderContext) {
  if (app.page !== "read" || app.mode !== "text") return;
  const top =
    document.querySelector(".reader-header")?.getBoundingClientRect().bottom ??
    0;
  app.visible = [
    ...document.querySelectorAll<HTMLElement>(".reading-line"),
  ].flatMap((row) => {
    const rect = row.getBoundingClientRect();
    return rect.top >= top && rect.top < innerHeight && rect.bottom > top
      ? [Number(row.dataset.index)]
      : [];
  });
  updateProgress(app);
}
