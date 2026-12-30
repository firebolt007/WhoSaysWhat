import { chooseFocusNote, type FocusNote } from "../figures/focus-notes";
import { epochSeconds, watchSeconds } from "../clock";
import type { FocusActivity } from "../figures";
import type { CharacterId } from "../types";
import type { BackstageScene } from "./scene";

interface Session {
  readonly sessionId: string;
  readonly characterId: CharacterId;
  readonly activity: FocusActivity;
  readonly durationSeconds: number;
  readonly deadlineSeconds: number;
}

export type PomodoroState =
  | { readonly status: "idle" }
  | (Session & { readonly status: "running"; readonly remainingSeconds: number })
  | (Session & { readonly status: "completed"; readonly note: FocusNote; readonly remainingSeconds: 0 });

type Listener = (state: PomodoroState) => void;
type FocusScene = Pick<BackstageScene, "startFocus" | "endFocus" | "interruptFocus">;

/** One session per backstage visit. Redrawing the page leaves its deadline alone. */
export class Pomodoro {
  private current: PomodoroState = { status: "idle" };
  private stopClock?: () => void;
  private listeners = new Set<Listener>();

  constructor(private scene: FocusScene) {}

  get state(): PomodoroState {
    return this.current;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.current);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) listener(this.current);
  }

  start(characterId: CharacterId, activity: FocusActivity, durationSeconds: number): boolean {
    const deadlineSeconds = epochSeconds() + durationSeconds;
    if (this.current.status !== "idle" || durationSeconds <= 0 ||
        !Number.isSafeInteger(durationSeconds) || !Number.isSafeInteger(deadlineSeconds)) return false;
    const sessionId = crypto.randomUUID();
    if (!this.scene.startFocus(characterId, activity, sessionId)) return false;
    this.current = {
      status: "running", sessionId, characterId, activity, durationSeconds,
      deadlineSeconds, remainingSeconds: durationSeconds,
    };
    const stopSeconds = watchSeconds(now => this.refresh(sessionId, now));
    const onVisibilityChange = () => {
      if (document.hidden) this.interrupt(sessionId);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    this.stopClock = () => {
      stopSeconds();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
    this.notify();
    return true;
  }

  private refresh(sessionId: string, now: number): void {
    const session = this.current;
    if (session.status !== "running" || session.sessionId !== sessionId) return;
    const remainingSeconds = Math.max(0, session.deadlineSeconds - now);
    if (remainingSeconds === session.remainingSeconds) return;
    if (remainingSeconds > 0) {
      this.current = { ...session, remainingSeconds };
    } else {
      this.stop();
      // The scene can release the companion synchronously during endFocus.
      const note = chooseFocusNote(session.characterId, session.activity, Math.random);
      this.current = { ...session, note, status: "completed", remainingSeconds: 0 };
      this.scene.endFocus(sessionId);
    }
    this.notify();
  }

  /** A delayed wake-up must not turn a finished session into an early stop. */
  interrupt(sessionId: string): void {
    const session = this.current;
    if (session.status !== "running" || session.sessionId !== sessionId) return;
    const now = epochSeconds();
    if (now >= session.deadlineSeconds) return this.refresh(sessionId, now);
    this.stop();
    this.current = { status: "idle" };
    this.scene.interruptFocus(sessionId);
    this.notify();
  }

  dismiss(sessionId: string): void {
    if (this.current.status !== "completed" || this.current.sessionId !== sessionId) return;
    this.current = { status: "idle" };
    this.notify();
  }

  /** The scene has already released the figure, e.g. its place disappeared. */
  companionLost(): void {
    if (this.current.status !== "running") return;
    this.stop();
    this.current = { status: "idle" };
    this.notify();
  }

  private stop(): void {
    this.stopClock?.();
    this.stopClock = undefined;
  }

  /** Leaving backstage discards both the running session and any unread note. */
  leave(): void {
    const session = this.current;
    this.stop();
    this.current = { status: "idle" };
    if (session.status === "running") this.scene.interruptFocus(session.sessionId);
    if (session.status !== "idle") this.notify();
    this.listeners.clear();
  }
}
