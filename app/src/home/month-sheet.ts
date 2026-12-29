import { momentOf, watchClock } from "../clock";
import { button, element, tool } from "../ui/dom";
import { openPopover } from "../ui/overlay";
import "./month-sheet.css";

// The month the calendar opens (doc/FEAT_CALENDAR.md): a sheet of paper
// under the same indigo binding, with today marked. It only shows dates. It
// is one of the app's popovers (ui/overlay.ts: Escape, a click outside, one
// at a time), but finds its own place beside the calendar.

export const MONTHS = [
  "一月", "二月", "三月", "四月", "五月", "六月",
  "七月", "八月", "九月", "十月", "十一月", "十二月",
] as const;
const OLD_MONTHS = [
  "睦月", "如月", "弥生", "卯月", "皐月", "水無月",
  "文月", "葉月", "長月", "神無月", "霜月", "師走",
] as const;
/** From Sunday, as `Moment.weekday` counts. */
export const WEEKDAYS = "日一二三四五六";
export const twoDigits = (n: number): string => String(n).padStart(2, "0");

/** The gap to the calendar, and to the edge of the screen. */
const GAP = { beside: 26, below: 14, edge: 8 } as const;

/** Open this month beside the calendar's pad, or close it when it is open. */
export function openMonth(pad: HTMLElement): void {
  let today = momentOf(new Date());
  let { year, month } = today;

  const sheet = element("div", "month-sheet");
  const title = element("h2", "month-title");
  title.setAttribute("aria-live", "polite");
  const old = element("span", "month-old");
  old.lang = "ja";
  const yearText = element("span", "month-year");
  const names = element("div", "month-names");
  names.append(title, old, yearText);
  const back = button(
    "回到今天",
    () => {
      ({ year, month } = today);
      draw();
      // The button has just gone.
      next.focus();
    },
    "month-back",
  );
  const step = (by: number) => {
    const first = new Date(year, month - 1 + by, 1);
    year = first.getFullYear();
    month = first.getMonth() + 1;
    draw();
  };
  const previous = tool("left", () => step(-1), "month-step", "上个月");
  const next = tool("right", () => step(1), "month-step", "下个月");
  const head = element("div", "month-head");
  head.append(names, back, previous, next);
  const grid = element("div", "month-grid");
  sheet.append(head, grid);

  const draw = () => {
    title.textContent = MONTHS[month - 1]!;
    old.textContent = OLD_MONTHS[month - 1]!;
    yearText.textContent = String(year);
    const current = today.year === year && today.month === month;
    back.hidden = current;
    grid.replaceChildren(...weekdays(), ...days(year, month, current ? today.day : 0));
  };
  draw();

  // Past midnight with the sheet open, the mark moves to the new day.
  let stop: (() => void) | undefined;
  openPopover(pad, sheet, () => stop?.());
  // The calendar was open: `openPopover` closed it.
  const card = sheet.parentElement;
  if (!card?.isConnected) return;
  stop = watchClock((now) => {
    if (now.day === today.day && now.month === today.month && now.year === today.year) return;
    today = now;
    draw();
  });
  card.classList.add("month-popover");
  card.setAttribute("aria-label", "月历");
  place(card, pad);
  next.focus({ preventScroll: true });
}

/** Monday first. */
function weekdays(): HTMLElement[] {
  return [1, 2, 3, 4, 5, 6, 0].map((day) => element("span", "month-weekday", WEEKDAYS[day]));
}

function days(year: number, month: number, today: number): HTMLElement[] {
  const before = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  const count = new Date(year, month, 0).getDate();
  return Array.from({ length: count }, (_, i) => {
    const day = element("time", "month-day", String(i + 1));
    day.dateTime = `${year}-${twoDigits(month)}-${twoDigits(i + 1)}`;
    if (i === 0) day.style.gridColumnStart = String(before + 1);
    if ((before + i) % 7 >= 5) day.classList.add("weekend");
    if (i + 1 === today) day.setAttribute("aria-current", "date");
    return day;
  });
}

/** Beside the calendar, level with it; without room there, below it and centred. */
function place(card: HTMLElement, pad: HTMLElement): void {
  const calendar = (pad.parentElement ?? pad).getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = card;
  const beside = calendar.right + GAP.beside;
  const fits = beside + width + GAP.edge <= innerWidth;
  const left = fits ? beside : (innerWidth - width) / 2;
  const top = fits ? calendar.top : calendar.bottom + GAP.below;
  card.style.left = `${left}px`;
  card.style.top = `${Math.max(GAP.edge, Math.min(top, innerHeight - height - GAP.edge))}px`;
}
