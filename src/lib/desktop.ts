// Bara i Mac-appen (desktop/): preload-skriptet lägger `window.dagraknareDesktop`.
// I webbläsaren finns objektet inte, och då gör den här filen ingenting.
import { fmtClock, PHASE_LABEL } from "./timer";
import { toggleTimerMuted } from "./timerSound";
import { elapsedSec, endRun, getTimerRun, pauseRun, resumeRun, runInfo, skipRun, subscribeTimerRun, type Run } from "./timerRun";

export interface DesktopTimerState {
  /** Ett pass pågår (även pausat), men är inte klart. */
  active: boolean;
  paused: boolean;
  /** Text för menyraden, t.ex. "Arbete 0:12" eller "" när inget pass pågår. */
  title: string;
}

interface DesktopBridge {
  timerState(state: DesktopTimerState): void;
}

declare global {
  interface Window { dagraknareDesktop?: DesktopBridge }
}

export const isDesktop = () => typeof window !== "undefined" && Boolean(window.dagraknareDesktop);

function stateOf(run: Run | null, now: number): DesktopTimerState {
  if (!run) return { active: false, paused: false, title: "" };
  if (run.finishedAt !== null) return { active: false, paused: false, title: "✓ Pass klart" };
  const info = runInfo(run, now);
  if (!info.seg) return { active: false, paused: false, title: "" };
  const paused = run.pausedAt !== null;
  return { active: true, paused, title: `${paused ? "❚❚ " : ""}${PHASE_LABEL[info.seg.phase]} ${fmtClock(info.remaining, true)}` };
}

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
}

/**
 * Kortkommandon medan ett pass pågår: mellanslag = paus/fortsätt, ←/→ = hoppa fas,
 * M = ljud av/på, Esc = avsluta. Gäller inte när markören står i ett textfält.
 */
function onKey(e: KeyboardEvent) {
  const run = getTimerRun();
  if (!run || isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
  const live = run.finishedAt === null;
  if (e.key === " " && live) {
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur?.();   // annars "klickar" mellanslaget även på knappen i fokus
    if (e.type === "keydown" && !e.repeat) (run.pausedAt === null ? pauseRun() : resumeRun());
  } else if (e.type === "keydown" && e.key === "ArrowRight" && live) { e.preventDefault(); skipRun(1); }
  else if (e.type === "keydown" && e.key === "ArrowLeft" && live) { e.preventDefault(); skipRun(-1); }
  else if (e.type === "keydown" && (e.key === "m" || e.key === "M") && !e.repeat) { e.preventDefault(); toggleTimerMuted(); }
  else if (e.type === "keydown" && e.key === "Escape") {
    e.preventDefault();
    if (!live || elapsedSec(run, Date.now()) < 10 || window.confirm("Avsluta passet? Ingenting sparas.")) endRun();
  }
}

export function initDesktop() {
  const bridge = typeof window !== "undefined" ? window.dagraknareDesktop : undefined;
  if (!bridge) return;
  let last = "";
  const send = () => {
    const st = stateOf(getTimerRun(), Date.now());
    const key = JSON.stringify(st);
    if (key !== last) { last = key; bridge.timerState(st); }
  };
  subscribeTimerRun(send);
  send();
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKey);
}
