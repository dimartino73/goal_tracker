import { useSyncExternalStore } from "react";
import { playCue, unlockAudio } from "./celebrate";

// Intervalltimer per vana: nedräkning, sedan arbete/vila i ett antal varv.
// Tiden räknas alltid ur tidsstämplar (inte genom att räkna tick), så att en
// strypt eller pausad flik visar rätt tid när den kommer tillbaka.
// Timern registrerar ALDRIG dagen. Användaren bockar av själv.

export interface TimerConfig {
  /** Sekunder arbete per varv (5–3600). */
  work: number;
  /** Sekunder vila mellan varven (0–3600). Ingen vila efter sista varvet. */
  rest: number;
  /** Antal varv (1–99). */
  rounds: number;
  /** Nedräkning före första varvet, sekunder (0–60). */
  prep: number;
}

export const TIMER_LIMITS = {
  work: [5, 3600], rest: [0, 3600], rounds: [1, 99], prep: [0, 60],
} as const satisfies Record<keyof TimerConfig, readonly [number, number]>;

export const DEFAULT_TIMER: TimerConfig = { work: 30, rest: 30, rounds: 10, prep: 5 };

export const TIMER_PRESETS: [string, TimerConfig][] = [
  ["Tabata 20/10 × 8", { work: 20, rest: 10, rounds: 8, prep: 10 }],
  ["30/30 × 10", { work: 30, rest: 30, rounds: 10, prep: 5 }],
  ["40/20 × 8", { work: 40, rest: 20, rounds: 8, prep: 5 }],
  ["1 min/1 min × 10", { work: 60, rest: 60, rounds: 10, prep: 5 }],
];

/** Felmeddelande för en ogiltig inställning, eller tom sträng. */
export function timerError(c: TimerConfig): string {
  const names: Record<keyof TimerConfig, string> = { work: "Arbete", rest: "Vila", rounds: "Varv", prep: "Nedräkning" };
  for (const k of Object.keys(TIMER_LIMITS) as (keyof TimerConfig)[]) {
    const [lo, hi] = TIMER_LIMITS[k];
    if (!Number.isInteger(c[k]) || c[k] < lo || c[k] > hi) return `${names[k]} ska vara ett heltal mellan ${lo} och ${hi}.`;
  }
  return "";
}

/** Tvingar data utifrån (server, gammal cache) till en giltig timer, eller null. */
export function sanitizeTimer(x: unknown): TimerConfig | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const out = {} as TimerConfig;
  for (const k of Object.keys(TIMER_LIMITS) as (keyof TimerConfig)[]) {
    const [lo, hi] = TIMER_LIMITS[k];
    const n = Number(o[k] ?? (k === "prep" || k === "rest" ? 0 : NaN));
    if (!Number.isFinite(n)) return null;
    out[k] = Math.max(lo, Math.min(hi, Math.round(n)));
  }
  return out;
}

export type Phase = "prep" | "work" | "rest";
export interface Segment { phase: Phase; round: number; start: number; len: number }

export function segments(c: TimerConfig): Segment[] {
  const out: Segment[] = [];
  let t = 0;
  if (c.prep > 0) { out.push({ phase: "prep", round: 1, start: 0, len: c.prep }); t = c.prep; }
  for (let r = 1; r <= c.rounds; r++) {
    out.push({ phase: "work", round: r, start: t, len: c.work }); t += c.work;
    if (r < c.rounds && c.rest > 0) { out.push({ phase: "rest", round: r, start: t, len: c.rest }); t += c.rest; }
  }
  return out;
}

/** Hela passet i sekunder, nedräkningen inräknad. Ingen vila efter sista varvet. */
export function totalSeconds(c: TimerConfig): number {
  return c.prep + c.rounds * c.work + Math.max(0, c.rounds - 1) * c.rest;
}

export interface Position {
  /** Index i segments(), eller -1 när passet är klart. */
  index: number;
  seg: Segment | null;
  /** Hela sekunder kvar av segmentet (avrundat uppåt, som en vanlig klocka). */
  remaining: number;
  done: boolean;
}

export function positionAt(segs: Segment[], elapsedSec: number): Position {
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (elapsedSec < s.start + s.len) return { index: i, seg: s, remaining: Math.ceil(s.start + s.len - elapsedSec), done: false };
  }
  return { index: -1, seg: null, remaining: 0, done: true };
}

/** "4 min 5 s", "45 s", "1 h 2 min". */
export function fmtDuration(sec: number): string {
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (h) return m ? `${h} h ${m} min` : `${h} h`;
  if (m) return s ? `${m} min ${s} s` : `${m} min`;
  return `${s} s`;
}

/** "0:45", "12:05", "1:02:03". */
export function fmtClock(sec: number): string {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function describeTimer(c: TimerConfig): string {
  const parts = [`${fmtDuration(c.work)} arbete`];
  if (c.rest > 0 && c.rounds > 1) parts.push(`${fmtDuration(c.rest)} vila`);
  parts.push(`${c.rounds} varv`);
  return parts.join(" · ");
}

// ── Pågående pass (ett i taget, i minnet) ───────────────────────────────

export interface Run {
  habitId: string;
  config: TimerConfig;
  segs: Segment[];
  startedAt: number;
  /** Tidpunkt då pausen började, eller null. */
  pausedAt: number | null;
  pausedMs: number;
  /** Senast signalerade segment och nedräkningssekund, så att varje ljud spelas en gång. */
  cuedIndex: number;
  cuedTick: number;
  finished: boolean;
}

let run: Run | null = null;
let now = Date.now();
let interval: ReturnType<typeof setInterval> | undefined;
let wakeLock: { release: () => Promise<void> } | null = null;
const listeners = new Set<() => void>();
let snapshot: { run: Run | null; now: number } = { run, now };

function emit() { snapshot = { run, now }; listeners.forEach((l) => l()); }

export function useTimer(): { run: Run | null; now: number } {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    () => snapshot,
  );
}

export function elapsedMs(r: Run, at: number): number {
  return (r.pausedAt ?? at) - r.startedAt - r.pausedMs;
}

function vibrate(p: number | number[]) {
  try { navigator.vibrate?.(p); } catch { /* stöds ej (iOS) */ }
}

function tick() {
  now = Date.now();
  if (!run || run.pausedAt !== null || run.finished) { emit(); return; }
  const pos = positionAt(run.segs, elapsedMs(run, now) / 1000);
  if (pos.done) {
    run = { ...run, finished: true, cuedIndex: -1 };
    playCue("done"); vibrate([300, 120, 300, 120, 600]);
    stopTicking();
  } else if (pos.index !== run.cuedIndex) {
    // Bara det aktuella bytet signaleras. Har fliken sovit över flera byten spelas inte alla i kö.
    run = { ...run, cuedIndex: pos.index, cuedTick: pos.remaining };
    const ph = pos.seg!.phase;
    playCue(ph === "work" ? "work" : ph === "rest" ? "rest" : "tick");
    vibrate(ph === "work" ? [250, 100, 250] : ph === "rest" ? 500 : 60);
  } else if (pos.remaining <= 3 && pos.remaining >= 1 && pos.remaining < run.cuedTick) {
    run = { ...run, cuedTick: pos.remaining };
    playCue("tick");
  }
  emit();
}

function startTicking() {
  clearInterval(interval);
  interval = setInterval(tick, 200);
  void requestWakeLock();
}

function stopTicking() {
  clearInterval(interval);
  interval = undefined;
  void releaseWakeLock();
}

async function requestWakeLock() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const wl = (navigator as any).wakeLock;
    if (wl && document.visibilityState === "visible" && !wakeLock) {
      wakeLock = await wl.request("screen");
      (wakeLock as unknown as EventTarget).addEventListener?.("release", () => { wakeLock = null; });
    }
  } catch { /* nekad eller stöds ej: skärmen kan släckas */ }
}

async function releaseWakeLock() {
  const wl = wakeLock; wakeLock = null;
  try { await wl?.release(); } catch { /* redan släppt */ }
}

if (typeof document !== "undefined") {
  // Systemet släpper skärmlåset när appen hamnar i bakgrunden. Ta det igen och räkna om direkt.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !run || run.finished) return;
    if (run.pausedAt === null) void requestWakeLock();
    tick();
  });
}

/** Startar ett pass. Måste anropas direkt från ett tryck, annars låser iOS ljudet. */
export function startTimer(habitId: string, config: TimerConfig) {
  unlockAudio();
  const t = Date.now();
  run = { habitId, config, segs: segments(config), startedAt: t, pausedAt: null, pausedMs: 0, cuedIndex: -2, cuedTick: Infinity, finished: false };
  startTicking();
  tick();
}

export function pauseTimer() {
  if (!run || run.pausedAt !== null || run.finished) return;
  run = { ...run, pausedAt: Date.now() };
  stopTicking();
  emit();
}

export function resumeTimer() {
  if (!run || run.pausedAt === null) return;
  unlockAudio();
  run = { ...run, pausedMs: run.pausedMs + (Date.now() - run.pausedAt), pausedAt: null };
  startTicking();
  tick();
}

export function stopTimer() {
  run = null;
  stopTicking();
  emit();
}
