import { DURATIONS, type FocusMinutes } from "../figures/focus";
import { button, element, icon, svgPath } from "../ui/dom";
import type { BackstageScene } from "./scene";
import notePaper from "./scenery/focus-note.svg?raw";
import "./pomodoro.css";
import "./pomodoro-note.css";

export function pomodoroButton(scene: BackstageScene): HTMLButtonElement {
  const clock = button("", () => openPicker(scene, clock), "tomato-clock", "番茄钟");
  clock.setAttribute("aria-haspopup", "dialog");
  return clock;
}

function durationDial() {
  const dial = element("div", "focus-dial");
  dial.tabIndex = 0;
  dial.setAttribute("role", "slider");
  dial.setAttribute("aria-label", "专注时长");
  dial.setAttribute("aria-valuemin", "25");
  dial.setAttribute("aria-valuemax", "100");
  const number = element("strong");
  const knob = element("i");
  dial.append(number, element("span", "", "分钟"), knob);
  let index = 0;
  function select(next: number) {
    index = Math.max(0, Math.min(DURATIONS.length - 1, next));
    const minutes = DURATIONS[index];
    number.textContent = String(minutes);
    dial.setAttribute("aria-valuenow", String(minutes));
    dial.setAttribute("aria-valuetext", minutes + " 分钟");
    dial.style.setProperty("--angle", (index + 1) * 90 + "deg");
  }
  select(0);
  dial.onkeydown = event => {
    switch (event.key) {
      case "ArrowUp": case "ArrowRight": select(index + 1); break;
      case "ArrowDown": case "ArrowLeft": select(index - 1); break;
      case "Home": select(0); break;
      case "End": select(3); break;
      default: return;
    }
    event.preventDefault();
  };
  // Snap to the closest quarter turn. Twelve o'clock is the full 100 minutes.
  function point(event: PointerEvent) {
    const box = dial.getBoundingClientRect();
    const x = event.clientX - box.left - box.width / 2;
    const y = event.clientY - box.top - box.height / 2;
    if (Math.hypot(x, y) < box.width * 0.22) return;
    const quarter = Math.round(Math.atan2(x, -y) / (Math.PI / 2));
    select((quarter + 3) % 4);
  }
  dial.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    dial.setPointerCapture(event.pointerId);
    point(event);
  };
  dial.onpointermove = event => {
    if (dial.hasPointerCapture(event.pointerId)) point(event);
  };
  return { dial, minutes: (): FocusMinutes => DURATIONS[index] };
}

function openPicker(scene: BackstageScene, clock: HTMLElement) {
  const dialog = element("dialog", "focus-picker");
  dialog.setAttribute("aria-label", "番茄钟");
  const { dial, minutes } = durationDial();
  const close = button("", () => dialog.close(), "focus-close", "关闭番茄钟");
  close.append(icon("x"));
  const error = element("div", "focus-error");
  error.setAttribute("role", "alert");
  const start = button("开始专注", () => {
    if (!scene.startPomodoro(minutes())) {
      error.textContent = "暂时没有可陪伴的角色，请先让一位角色以 Q 版形象留在后台。";
      return;
    }
    dialog.close();
    showCountdown(scene);
  }, "focus-start");
  dial.autofocus = true;
  const hint = element("div", "focus-hint", "切到后台、切换标签页或锁屏会结束专注");
  dialog.append(close, dial, hint, start, error);
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  };
  dialog.onclose = () => {
    dialog.remove();
    if (scene.pomodoro.state.status === "idle") clock.focus({ preventScroll: true });
  };
  clock.after(dialog);
  dialog.showModal();
}

function showCountdown(scene: BackstageScene) {
  const timer = scene.pomodoro;
  const dialog = element("dialog", "focus-lock");
  dialog.setAttribute("aria-label", "专注计时");
  const title = element("div", "focus-status");
  const label = element("span");
  title.append(svgPath("M6 10V7a6 6 0 0 1 12 0v3h2v12H4V10Zm3 0h6V7a3 3 0 0 0-6 0Z", "focus-lock-icon", "0 0 24 24"), label);
  const time = element("div", "focus-time");
  time.setAttribute("role", "timer");
  const track = element("div", "focus-track");
  const progress = element("i");
  track.append(progress);
  const stop = button("", () => {
    const state = timer.state;
    if (state.status === "running") timer.interrupt(state.sessionId);
    else if (state.status === "completed") timer.dismiss(state.sessionId);
  }, "focus-stop");
  const panel = element("div", "focus-panel");
  panel.append(title, time, track, stop);
  dialog.append(panel);
  dialog.oncancel = event => {
    event.preventDefault();
    if (timer.state.status === "completed") timer.dismiss(timer.state.sessionId);
  };
  // A top-layer modal keeps its focus trap even if the home scene is remounted.
  document.body.append(dialog);
  const unsubscribe = timer.subscribe(state => {
    if (state.status === "idle") {
      unsubscribe();
      dialog.close();
      dialog.remove();
      document.querySelector<HTMLElement>(".tomato-clock")?.focus({ preventScroll: true });
      return;
    }
    if (state.status === "completed") {
      const author = scene.focusAuthor(state.characterId);
      const note = element("div", "focus-note");
      note.style.setProperty("--character", author?.color ?? "#88769b");
      note.insertAdjacentHTML("afterbegin", notePaper);
      const message = state.note.text.trimEnd();
      const body = element("div", "note-body");
      const words = element("div", "note-words");
      for (const column of message.split(/\r?\n/)) words.append(element("p", "", column));
      body.append(words);
      if (message.length > 32) body.classList.add("note-long");
      note.append(body, element("span", "note-author", author?.name ?? ""));
      dialog.classList.add("note-open");
      dialog.setAttribute("aria-label", "专注完成");
      stop.setAttribute("aria-label", "关闭纸条");
      stop.replaceChildren(icon("x"));
      dialog.replaceChildren(note, stop);
      if (dialog.open) stop.focus();
      return;
    }
    label.textContent = "专注中";
    stop.textContent = "提前结束";
    const seconds = state.remainingSeconds;
    time.textContent = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
    progress.style.width = Math.max(0, 1 - seconds / state.durationSeconds) * 100 + "%";
  });
  dialog.showModal();
}
