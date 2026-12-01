import "./style.css";
import type { Manifest, SubtitleLine } from "./types";

const DATA_ROOT = "./data";
const PAGE_SIZE = 40;
const state: {
  manifest: Manifest | null;
  lines: SubtitleLine[];
  filtered: SubtitleLine[];
  visible: number;
  request: number;
} = { manifest: null, lines: [], filtered: [], visible: PAGE_SIZE, request: 0 };

function getElement<T extends HTMLElement = HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing element: ${selector}`);
  return element;
}

const elements = {
  episodeSelect: getElement<HTMLSelectElement>("#episode-select"),
  searchInput: getElement<HTMLInputElement>("#search-input"),
  resolvedOnly: getElement<HTMLInputElement>("#resolved-only"),
  lines: getElement("#lines"),
  resultCount: getElement("#result-count"),
  episodeSummary: getElement("#episode-summary"),
  loadMore: getElement<HTMLButtonElement>("#load-more"),
};

const formatNumber = new Intl.NumberFormat("en-US");

function formatTime(milliseconds: number) {
  const totalSeconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function parseJsonLines(text: string): SubtitleLine[] {
  return text.trim().split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

function episodePath(episode: number) {
  return `${DATA_ROOT}/episodes/${String(episode).padStart(4, "0")}/lines.jsonl`;
}

function setStats(manifest: Manifest) {
  const totals = manifest.episodes.reduce((sum, episode) => {
    sum.lines += episode.counts.spoken_lines ?? 0;
    sum.aligned += episode.counts.aligned ?? 0;
    sum.review += episode.counts.low_confidence_alignments ?? 0;
    return sum;
  }, { lines: 0, aligned: 0, review: 0 });

  getElement("#episode-count").textContent = formatNumber.format(manifest.episodes.length);
  getElement("#line-count").textContent = formatNumber.format(totals.lines);
  getElement("#aligned-count").textContent = formatNumber.format(totals.aligned);
  getElement("#review-count").textContent = formatNumber.format(totals.review);
}

function createLineCard(line: SubtitleLine) {
  const article = document.createElement("article");
  article.className = "line-card";
  const translation = line.translations?.zh;
  const names = line.speakers.length ? line.speakers : line.speaker_labels;
  const speaker = names.length ? names.join(" · ") : "Unknown speaker";
  const confidence = translation ? `${Math.round(translation.confidence * 100)}% match` : "No translation";

  article.innerHTML = `
    <div class="line-meta">
      <span class="speaker ${names.length ? "" : "unknown"}"></span>
      <span>${formatTime(line.start_ms)}</span>
    </div>
    <div class="line-copy">
      <p class="japanese"></p>
      <p class="chinese"></p>
    </div>
    <span class="confidence">${confidence}</span>
  `;
  article.querySelector<HTMLElement>(".speaker")!.textContent = speaker;
  article.querySelector<HTMLElement>(".japanese")!.textContent = line.text;
  article.querySelector<HTMLElement>(".chinese")!.textContent = translation?.text ?? "—";
  return article;
}

function render() {
  const visibleLines = state.filtered.slice(0, state.visible);
  elements.lines.replaceChildren(...visibleLines.map(createLineCard));
  elements.lines.setAttribute("aria-busy", "false");
  elements.resultCount.textContent = `${formatNumber.format(state.filtered.length)} lines found`;
  elements.loadMore.hidden = state.visible >= state.filtered.length;
}

function applyFilters() {
  const query = elements.searchInput.value.trim().toLocaleLowerCase();
  state.filtered = state.lines.filter((line) => {
    if (elements.resolvedOnly.checked && line.speakers.length === 0 && line.speaker_labels.length === 0) return false;
    if (!query) return true;
    const searchable = [line.text, line.translations?.zh?.text, ...line.speakers, ...line.speaker_labels].join(" ").toLocaleLowerCase();
    return searchable.includes(query);
  });
  state.visible = PAGE_SIZE;
  render();
}

async function loadEpisode(episodeNumber: number) {
  const request = ++state.request;
  elements.lines.setAttribute("aria-busy", "true");
  elements.lines.innerHTML = '<p class="loading">Loading episode…</p>';
  elements.resultCount.textContent = "Loading…";
  elements.loadMore.hidden = true;

  try {
    const response = await fetch(episodePath(episodeNumber));
    if (!response.ok) throw new Error(`Episode data returned ${response.status}`);
    const lines = parseJsonLines(await response.text());
    if (request !== state.request) return;
    state.lines = lines;
    const episode = state.manifest?.episodes.find((item) => item.episode === episodeNumber);
    if (!episode) throw new Error(`Unknown episode: ${episodeNumber}`);
    elements.episodeSummary.textContent = `${episode.netflix_episode} · ${formatNumber.format(episode.counts.resolved_speaker_lines)} named`;
    applyFilters();
  } catch (error) {
    elements.lines.setAttribute("aria-busy", "false");
    const message = error instanceof Error ? error.message : String(error);
    elements.lines.innerHTML = `<p class="error">Could not load this episode. ${message}</p>`;
    elements.resultCount.textContent = "Data unavailable";
  }
}

async function init() {
  try {
    const response = await fetch(`${DATA_ROOT}/manifest.json`);
    if (!response.ok) throw new Error(`Manifest returned ${response.status}`);
    const manifest: Manifest = await response.json();
    state.manifest = manifest;
    setStats(manifest);
    elements.episodeSelect.innerHTML = manifest.episodes.map((episode) =>
      `<option value="${episode.episode}">Episode ${episode.episode} · ${episode.netflix_episode}</option>`,
    ).join("");
    const firstEpisode = manifest.episodes[0];
    if (!firstEpisode) throw new Error("The dataset contains no episodes");
    await loadEpisode(firstEpisode.episode);
  } catch (error) {
    elements.resultCount.textContent = "Archive unavailable";
    const message = error instanceof Error ? error.message : String(error);
    elements.lines.innerHTML = `<p class="error">Could not load the dataset. ${message}</p>`;
  }
}

elements.episodeSelect.addEventListener("change", () => loadEpisode(Number(elements.episodeSelect.value)));
elements.searchInput.addEventListener("input", applyFilters);
elements.resolvedOnly.addEventListener("change", applyFilters);
elements.loadMore.addEventListener("click", () => {
  state.visible += PAGE_SIZE;
  render();
});

init();
