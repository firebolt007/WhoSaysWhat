import { edoHour, watchClock, type Moment } from "../clock";
import { button, element } from "../ui/dom";
import { MONTHS, WEEKDAYS, openMonth, twoDigits } from "./month-sheet";
import "./calendar.css";

// The calendar on the left paper screen (doc/FEAT_CALENDAR.md): a tear-off
// pad with today's date, and a wooden tag below it with the time. The pad
// opens the month (month-sheet.ts); the tag only shows the time. Like the
// curtain, it is drawn once and moved between redraws, so it follows the
// clock once and changes only its own text.

/** The pad, its top page and the binding, in the same 100 × 132 box. */
const art = (paths: string) =>
  `<svg class="calendar-art" viewBox="0 0 100 132" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>`;
const PAD = art(`<path fill="#704d35" opacity=".14" d="M5 14H101L104 128 98 135H10Z"/>
 <path fill="#d8bf9a" d="M3 14H98L99 129H4Z"/>
 <path fill="#f3e5cd" d="M3 14H97L98 126H3Z"/>
 <path fill="none" stroke="#c8ab84" stroke-width=".8" d="M4 128.5H98M3.5 126.2H98"/>`);
const PAGE = art(`<path fill="#fffaf0" d="M2 12H97V112L86 124H2Z"/>
 <path fill="#e9d6b6" d="M97 112L86 124 85 113Q91 114 97 112Z"/>`);
const BINDING = art(`<path fill="#20354c" d="M0 3H100V18H0Z"/>
 <path fill="#315874" d="M0 3H100V15.5H0Z"/>
 <path fill="none" stroke="#efd6a4" stroke-width="1.6" d="M16 9.5H28M72 9.5H84"/>`);
const PIN = `<svg class="calendar-pin" viewBox="0 0 40 16" aria-hidden="true">
 <path fill="none" stroke="#997a55" stroke-width="1.3" d="M4 16L20 4 36 16"/>
 <circle cx="20" cy="4" r="3" fill="#b57e43"/>
</svg>`;

let drawing: HTMLElement | undefined;

export function calendar(): HTMLElement {
  if (drawing) return drawing;
  const root = element("div", "home-calendar");
  const pad = button("", () => openMonth(pad), "calendar-pad");
  pad.setAttribute("aria-haspopup", "dialog");
  pad.setAttribute("aria-expanded", "false");
  pad.innerHTML = PIN + PAD + BINDING;
  const tag = element("div", "calendar-tag");
  const hour = element("span", "calendar-hour");
  hour.lang = "ja";
  const time = element("time", "calendar-time");
  const hours = element("span");
  const minutes = element("span");
  time.append(hours, element("span", "calendar-colon", ":"), minutes);
  tag.append(hour, time);
  root.append(pad, tag);

  let page: HTMLElement | undefined;
  let date = "";
  watchClock((now) => {
    const today = `${now.year}-${now.month}-${now.day}`;
    if (today !== date) {
      date = today;
      const next = datePage(now);
      // Under the binding, the last of the pad's drawings.
      pad.insertBefore(next, pad.lastElementChild);
      if (page) turn(page, root.isConnected);
      page = next;
      pad.setAttribute(
        "aria-label",
        `${now.month}月${now.day}日 周${WEEKDAYS[now.weekday]}，打开月历`,
      );
    }
    hour.textContent = `${edoHour(now.hour)}の刻`;
    hours.textContent = twoDigits(now.hour);
    minutes.textContent = twoDigits(now.minute);
  });
  drawing = root;
  return root;
}

function datePage({ month, day, weekday }: Moment): HTMLElement {
  const page = element("span", "calendar-page");
  page.innerHTML = PAGE;
  page.append(
    element("span", "calendar-month", MONTHS[month - 1]),
    element("span", "calendar-day", String(day)),
    element("span", "calendar-weekday", `周${WEEKDAYS[weekday]}`),
  );
  return page;
}

/** Yesterday's page tears off and falls; unseen or with reduced motion it is just gone. */
function turn(page: HTMLElement, seen: boolean): void {
  if (!seen || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    page.remove();
    return;
  }
  page.addEventListener("animationend", () => page.remove());
  page.classList.add("torn");
  // In front of the new page and the binding.
  page.parentElement!.append(page);
}
