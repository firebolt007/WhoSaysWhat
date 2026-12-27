import { backstageLanguages } from "../store";
import type { Quote } from "../quotes";
import { joinBreaks, lineLanguages, time } from "../text";
import type { CharacterId } from "../types";
import { button, element, icon, tool } from "../ui/dom";
import { dragScroll } from "../ui/drag-scroll";
import type { HomeContext } from "./context";
import "./answer-book.css";

/** The book belongs to the room, even when nobody is standing on the veranda. */
export function answerBook(app: HomeContext): HTMLButtonElement {
  const cover = button("", () => openBook(app, cover), "book-cover", "答案之书");
  cover.setAttribute("aria-haspopup", "dialog");
  cover.append(element("span", "", "答案之书"));
  return cover;
}

const phrase = (text: string) => element("p", "book-phrase", text);

function openBook(app: HomeContext, cover: HTMLButtonElement) {
  const book = element("dialog", "book-dialog");
  book.setAttribute("aria-label", "答案之书");
  const spread = element("div", "book-spread");
  const left = element("section", "book-page book-left");
  const right = element("section", "book-page book-right");
  const close = tool("x", () => book.close(), "book-close", "关闭答案之书");
  const heading = element("div", "book-heading");
  const seal = element("i", "book-seal", "书");
  seal.setAttribute("aria-hidden", "true");
  left.append(element("div", "book-title", "答案之书"), heading, seal);
  spread.append(left, right);
  book.append(spread, close);

  const speakers = app.characters().filter(({ id }) => app.quotes.canAnswer(id));
  const selected = new Set<CharacterId>();
  if (speakers.length) {
    heading.append(phrase("此刻，"), phrase("想听谁的回答？"));
    const caption = element("div", "book-caption");
    const names = element("span", "", "选签 · 可多选");
    caption.append(names);
    caption.setAttribute("aria-live", "polite");
    const strip = element("div", "book-cards");
    const slips = element("div", "book-slips");
    slips.setAttribute("role", "group");
    slips.setAttribute("aria-label", "选签 · 可多选");
    const turn = button("翻阅", confirmSelection, "book-start");
    turn.append(icon("right"));
    turn.disabled = true;

    for (const { id, name, color } of speakers) {
      const slip = button("", () => {
        if (!selected.delete(id)) selected.add(id);
        slip.setAttribute("aria-pressed", String(selected.has(id)));
        turn.disabled = !selected.size;
        names.textContent = speakers.filter(s => selected.has(s.id)).map(s => s.name).join(" · ")
          || "选签 · 可多选";
        names.title = names.textContent;
      }, "book-slip", name);
      slip.setAttribute("aria-pressed", "false");
      slip.style.setProperty("--character", color);
      slip.append(element("span", "book-thread"), element("b", "", name), icon("check", "book-knot"));
      slips.append(slip);
    }
    strip.append(slips);
    dragScroll(strip, "x");
    slips.addEventListener("keydown", (event) => {
      if (!(event.target instanceof HTMLButtonElement)) return;
      const next = event.key === "ArrowRight" ? event.target.nextElementSibling
        : event.key === "ArrowLeft" ? event.target.previousElementSibling
        : null;
      if (next instanceof HTMLButtonElement) {
        event.preventDefault();
        next.focus();
      }
    });
    right.append(caption, strip, turn);
  } else {
    heading.append(phrase("此页留白"));
    right.append(element("p", "book-empty", "还没有可回答的角色。"));
  }

  book.addEventListener("click", (event) => {
    if (event.target === book) book.close();
  });
  let frame = 0;
  book.onclose = () => {
    cancelAnimationFrame(frame);
    book.remove();
    if (!book.returnValue && cover.isConnected) cover.focus({ preventScroll: true });
  };
  cover.after(book);
  book.showModal();

  // Each opening owns its selection and result. A late draw cannot update another book.
  async function confirmSelection() {
    if (!selected.size) return;
    const ids = [...selected];
    selected.clear();
    close.focus({ preventScroll: true });
    const speaker = ids.length === 1 ? app.character(ids[0]) : undefined;
    heading.replaceChildren(phrase(speaker?.name ?? "静候回音"));
    const prompt = element("div", "book-think");
    prompt.setAttribute("role", "status");
    prompt.append(phrase("那个问题"), phrase("在心里了吗？"));
    right.replaceChildren(prompt);
    const [line] = await Promise.all([
      app.quotes.drawAnswer(ids),
      new Promise(resolve => setTimeout(resolve, 3900)),
    ]);
    if (!book.open || !book.isConnected) return;

    const name = line ? app.character(line.speaker)?.name : undefined;
    const final = phrase(name ?? "无言");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduced) {
      const last = left.cloneNode(true) as HTMLElement;
      last.querySelector(".book-heading")!.replaceChildren(final.cloneNode(true));
      await turnPages(spread, prompt, last);
      if (!book.open || !book.isConnected) return;
    }
    heading.replaceChildren(final);
    const answer = element("div", "book-answer");
    const words = element("div", "book-words");
    words.setAttribute("role", "status");
    answer.append(words);
    right.replaceChildren(answer);
    if (line) {
      const visible = lineLanguages(line, backstageLanguages(app.data.settings));
      for (const lang of ["ja", "zh"] as const) {
        if (!visible[lang] || !line[lang].trim()) continue;
        const text = phrase(joinBreaks(line[lang], lang));
        text.lang = lang === "ja" ? "ja" : "zh-Hans";
        words.append(text);
      }
    } else {
      words.append(phrase("这一页，暂时留白。"));
    }
    const source = line && attribution(app, book, line);
    if (source) answer.append(source);
    const count = Array.from(words.textContent).length;
    if (count > 58) words.classList.add("book-long");

    let remaining = Math.max(8500, 3500 + count * 185);
    const fade = reduced ? 180 : 2400;
    let last = performance.now();
    let resume = last;
    const pause = () => {
      resume = performance.now() + 3500;
      if (remaining < 0) {
        remaining = 0;
        book.style.removeProperty("--book-opacity");
      }
    };
    answer.addEventListener("pointermove", pause);
    answer.addEventListener("focusin", pause);
    answer.addEventListener("pointerdown", pause);
    words.addEventListener("scroll", pause);
    const read = (now: number) => {
      if (!book.open || !book.isConnected) return;
      if (now >= resume && !document.hidden && !source?.matches(":hover, :focus-within"))
        remaining -= Math.min(120, now - last);
      last = now;
      if (remaining <= -fade) return book.close();
      if (remaining < 0) book.style.setProperty("--book-opacity", String(1 + remaining / fade));
      frame = requestAnimationFrame(read);
    };
    frame = requestAnimationFrame(read);
  }
}

/** The first leaf carries the question away. The final reverse reveals the speaker. */
async function turnPages(spread: HTMLElement, prompt: HTMLElement, last: HTMLElement) {
  const count = 2 + Math.floor(Math.random() * 4);
  const leaves = [];
  for (let i = 0; i < count; i++) {
    const leaf = element("div", "book-leaf");
    leaf.setAttribute("aria-hidden", "true");
    leaf.style.setProperty("--order", String(i));
    const front = element("div", "book-face");
    const back = element("div", "book-face book-reverse");
    if (i === 0) front.append(prompt);
    if (i === count - 1) back.append(...last.children);
    leaf.append(front, back);
    spread.append(leaf);
    leaves.push(leaf);
  }
  await Promise.allSettled(leaves.flatMap(leaf => leaf.getAnimations().map(a => a.finished)));
  for (const leaf of leaves) leaf.remove();
}

function attribution(app: HomeContext, book: HTMLDialogElement, line: Quote) {
  const episode = (n: number, ms: number) => `第 ${n} 集 · ${time(ms)}`;
  if (line.source === "pool") {
    const origin = app.character(line.speaker)?.origin === "builtin"
      ? app.data.userLines.find(item => item.id === line.id)?.origin
      : undefined;
    const list = app.data.collections.find(c => c.type === "pool" && c.owner === line.speaker);
    return element("small", "book-source",
      origin ? episode(origin.episode, origin.start_ms) : list?.name ?? "台下台词");
  }
  const label = line.source === "original"
    ? episode(line.episode, line.start)
    : app.data.collections.find(c => c.id === line.collectionId)?.name;
  if (!label) return;
  const link = button(label, () => {
    book.close("reader");
    app.openQuote(line);
  }, "book-link book-source");
  link.append(icon("open"));
  return link;
}
