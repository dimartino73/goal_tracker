// Ett pågående pass (ett i taget per enhet). Lagras bara lokalt i localStorage, så att
// passet överlever en omladdning, men aldrig i Supabase. Rör aldrig dagposterna.
import { useSyncExternalStore } from "react";
import { unlockAudio } from "./audio";
import { cues, phaseAt, sanitizePlan, segments, totalSeconds, type Cue, type Segment, type TimerPlan } from "./timer";
import { scheduleCue } from "./timerSound";

export interface Run {
  habitId: string;
  plan: TimerPlan;
  /** Date.now() när passet startades. */
  startedAt: number;
  /** Date.now() när pågående paus började, annars null. */
  pausedAt: number | null;
  /** Summa av avslutade pauser, ms. */
  pausedMs: number;
  /** Date.now() då passet blev klart, annars null. */
  finishedAt: number | null;
}

const KEY = "dagraknare.timerRun";
const LOOKAHEAD = 0.12;   // s: signaler läggs på AudioContext-klockan så här långt i förväg
const LATE = 0.25;        // s: en signal som är mer försenad än så (flik i bakgrunden) hoppas över
const MAX_AGE = 12 * 3600_000;

let run: Run | null = null;
let segs: Segment[] = [];
let cueList: Cue[] = [];
let cueIdx = 0;
let interval: ReturnType<typeof setInterval> | undefined;
let wakeLock: { release: () => Promise<void> } | null = null;
let frame = -1;
const listeners = new Set<() => void>();
let snapshot: { run: Run | null; now: number } = { run: null, now: Date.now() };

function emit(now = Date.now()) { snapshot = { run, now }; listeners.forEach((l) => l()); }

function persist() {
  try {
    if (run) localStorage.setItem(KEY, JSON.stringify(run));
    else localStorage.removeItem(KEY);
  } catch { /* privat läge: passet lever bara i minnet */ }
}

function setRun(next: Run | null) {
  run = next;
  if (run) { segs = segments(run.plan); cueList = cues(run.plan, segs); }
  persist();
}

export const getTimerRun = () => run;

/** Lyssnare utanför React (Mac-appens menyrad). Returnerar en avregistrering. */
export function subscribeTimerRun(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

export function useTimerRun(): { run: Run | null; now: number } {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    () => snapshot,
  );
}

/** Förfluten tid i sekunder, pauser avdragna. */
export function elapsedSec(r: Run, now: number): number {
  const end = r.finishedAt ?? r.pausedAt ?? now;
  return Math.max(0, (end - r.startedAt - r.pausedMs) / 1000);
}

export function runInfo(r: Run, now: number) {
  return phaseAt(r.plan, elapsedSec(r, now), r === run ? segs : segments(r.plan));
}

function vibrate(p: number | number[]) {
  try { navigator.vibrate?.(p); } catch { /* stöds ej (iOS) */ }
}

/** Första signalen som inte redan passerats, t.ex. efter omladdning eller paus. */
function seekCues(e: number) {
  cueIdx = cueList.findIndex((c) => c.t >= e - 0.01);
  if (cueIdx < 0) cueIdx = cueList.length;
}

function tick() {
  const now = Date.now();
  if (!run || run.pausedAt !== null || run.finishedAt !== null) { emit(now); return; }
  const e = elapsedSec(run, now);
  while (cueIdx < cueList.length && cueList[cueIdx].t < e + LOOKAHEAD) {
    const c = cueList[cueIdx++];
    if (c.t < e - LATE) continue;   // missad medan fliken sov: spelas inte i efterhand
    scheduleCue(c.kind, Math.max(0, c.t - e));
    if (c.kind === "work" || c.kind === "workLast") vibrate([200, 80, 200]);
    else if (c.kind === "rest") vibrate(400);
  }
  const total = totalSeconds(run.plan);
  if (e >= total) {
    setRun({ ...run, finishedAt: run.startedAt + run.pausedMs + total * 1000 });
    stopTicking();
    vibrate([300, 120, 300, 120, 600]);
    emit(now);
    return;
  }
  // Rendera bara när det syns: fem gånger per sekund räcker för klockan och staplarna.
  const f = Math.floor(e * 5);
  if (f !== frame) { frame = f; emit(now); }
}

function startTicking() {
  clearInterval(interval);
  interval = setInterval(tick, 40);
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

/** Startar ett pass. Anropas direkt från ett tryck, annars låser iOS ljudet. */
export function startRun(habitId: string, plan: TimerPlan) {
  unlockAudio();
  setRun({ habitId, plan, startedAt: Date.now(), pausedAt: null, pausedMs: 0, finishedAt: null });
  cueIdx = 0; frame = -1;
  startTicking();
  tick();
  emit();
}

export function pauseRun() {
  if (!run || run.pausedAt !== null || run.finishedAt !== null) return;
  setRun({ ...run, pausedAt: Date.now() });
  stopTicking();
  emit();
}

export function resumeRun() {
  if (!run || run.pausedAt === null) return;
  unlockAudio();
  const now = Date.now();
  setRun({ ...run, pausedMs: run.pausedMs + (now - run.pausedAt), pausedAt: null });
  seekCues(elapsedSec(run, now));
  startTicking();
  tick();
  emit();
}

/**
 * Hoppar till nästa (+1) eller föregående (−1) fas. Bakåt går först till början av
 * den aktuella fasen om mer än 2 s har gått av den. Hoppet görs genom att flytta
 * paussumman, så att "förfluten" visar planens tid, inte väggklockan.
 */
export function skipRun(dir: 1 | -1) {
  if (!run || run.finishedAt !== null) return;
  const now = Date.now();
  const e = elapsedSec(run, now);
  const info = phaseAt(run.plan, e, segs);
  if (info.index < 0) return;
  let target: number;
  if (dir > 0) target = info.seg!.start + info.seg!.len;
  else if (e - info.seg!.start > 2 || info.index === 0) target = info.seg!.start;
  else target = segs[info.index - 1].start;
  const ref = run.pausedAt ?? now;
  setRun({ ...run, pausedMs: ref - run.startedAt - target * 1000 });
  seekCues(target);
  frame = -1;
  if (run.pausedAt === null) tick(); else emit(now);
}

/** Avbryter eller stänger passet. Ingenting sparas och dagen registreras inte. */
export function endRun() {
  setRun(null);
  stopTicking();
  emit();
}

function restore() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const r = JSON.parse(raw) as Run;
    const plan = sanitizePlan(r.plan);
    if (!plan || typeof r.habitId !== "string" || !Number.isFinite(r.startedAt) || Date.now() - r.startedAt > MAX_AGE) {
      localStorage.removeItem(KEY);
      return;
    }
    setRun({ habitId: r.habitId, plan, startedAt: r.startedAt, pausedAt: r.pausedAt ?? null, pausedMs: r.pausedMs ?? 0, finishedAt: r.finishedAt ?? null });
    seekCues(elapsedSec(run!, Date.now()));
    if (run!.pausedAt === null && run!.finishedAt === null) {
      startTicking();
      // Efter omladdning är ljudet låst på iOS tills nästa tryck.
      document.addEventListener("pointerdown", () => unlockAudio(), { once: true });
    }
    emit();
  } catch { /* trasig post: ignorera */ }
}

if (typeof window !== "undefined") {
  restore();
  // Systemet släpper skärmlåset när appen hamnar i bakgrunden. Ta det igen och räkna om direkt.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !run || run.finishedAt !== null) return;
    if (run.pausedAt === null) void requestWakeLock();
    tick();
  });
}
