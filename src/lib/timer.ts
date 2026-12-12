// Intervalltimerns motor: rena funktioner, inga sidoeffekter, ingen koppling till dagposterna.
// Den enda sparade datan är planen (habits.timer_plan). Ett pass registrerar aldrig dagen.

export interface TimerPlan {
  /** Uppvärmning före första ronden, sekunder (0 = ingen). */
  warmup: number;
  /** Arbete per rond, sekunder. */
  work: number;
  /** Vila mellan ronder i ett set, sekunder (0 = ingen). Ingen vila efter sista ronden i ett set. */
  rest: number;
  /** Ronder per set. */
  rounds: number;
  /** Antal set (Avancerat). 1 = som en vanlig intervall. */
  sets: number;
  /** Vila mellan set, sekunder. Ersätter rondvilan vid setbyte. */
  setRest: number;
  /** Nedvarvning efter sista ronden, sekunder (0 = ingen). */
  cooldown: number;
}

export const PLAN_LIMITS = {
  warmup: [0, 1800], work: [5, 3600], rest: [0, 3600], rounds: [1, 99],
  sets: [1, 20], setRest: [0, 1800], cooldown: [0, 1800],
} as const satisfies Record<keyof TimerPlan, readonly [number, number]>;

const PLAN_KEYS = Object.keys(PLAN_LIMITS) as (keyof TimerPlan)[];

export const DEFAULT_PLAN: TimerPlan = { warmup: 0, work: 20, rest: 10, rounds: 8, sets: 1, setRest: 0, cooldown: 0 };

export type PresetId = "tabata" | "40-20" | "emom";
/** Presets sätter arbete, vila och ronder. Uppvärmning, nedvarvning och set behålls. */
export const PRESETS: [PresetId, string, Pick<TimerPlan, "work" | "rest" | "rounds">][] = [
  ["tabata", "Tabata 20/10×8", { work: 20, rest: 10, rounds: 8 }],
  ["40-20", "40/20×8", { work: 40, rest: 20, rounds: 8 }],
  // EMOM: en ny rond varje hel minut. Timern visar minuten som arbete; vilan är det
  // som blir över av minuten när du är klar, och den räknar timern inte separat.
  ["emom", "EMOM 10 min", { work: 60, rest: 0, rounds: 10 }],
];

export function presetOf(p: TimerPlan): PresetId | "custom" {
  return PRESETS.find(([, , v]) => v.work === p.work && v.rest === p.rest && v.rounds === p.rounds)?.[0] ?? "custom";
}

const NAMES: Record<keyof TimerPlan, string> = {
  warmup: "Uppvärmning", work: "Arbete", rest: "Vila", rounds: "Ronder", sets: "Set", setRest: "Setvila", cooldown: "Nedvarvning",
};

/** Felmeddelande för en ogiltig plan, eller tom sträng. */
export function planError(p: TimerPlan): string {
  for (const k of PLAN_KEYS) {
    const [lo, hi] = PLAN_LIMITS[k];
    if (!Number.isInteger(p[k]) || p[k] < lo || p[k] > hi) return `${NAMES[k]} ska vara ett heltal mellan ${lo} och ${hi}.`;
  }
  return "";
}

/** Tvingar data utifrån (server, gammal cache) till en giltig plan, eller null. Arbete och ronder krävs. */
export function sanitizePlan(x: unknown): TimerPlan | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  const out = {} as TimerPlan;
  for (const k of PLAN_KEYS) {
    const [lo, hi] = PLAN_LIMITS[k];
    const raw = o[k] ?? (k === "work" || k === "rounds" ? undefined : lo);
    const n = Number(raw);
    if (raw === undefined || raw === null || !Number.isFinite(n)) return null;
    out[k] = Math.max(lo, Math.min(hi, Math.round(n)));
  }
  return out;
}

export type Phase = "warmup" | "work" | "rest" | "setRest" | "cooldown";
export interface Segment {
  phase: Phase;
  /** Rond i setet (1-baserad). 0 för upp- och nedvarvning. */
  round: number;
  /** Set (1-baserat). 0 för upp- och nedvarvning. */
  set: number;
  start: number;
  len: number;
  /** Sista arbetsronden i hela passet. */
  last: boolean;
}

export function segments(p: TimerPlan): Segment[] {
  const out: Segment[] = [];
  let t = 0;
  const push = (phase: Phase, round: number, set: number, len: number, last = false) => {
    if (len > 0) { out.push({ phase, round, set, start: t, len, last }); t += len; }
  };
  push("warmup", 0, 0, p.warmup);
  for (let s = 1; s <= p.sets; s++) {
    for (let r = 1; r <= p.rounds; r++) {
      push("work", r, s, p.work, s === p.sets && r === p.rounds);
      if (r < p.rounds) push("rest", r, s, p.rest);
    }
    if (s < p.sets) push("setRest", p.rounds, s, p.setRest);
  }
  push("cooldown", 0, 0, p.cooldown);
  return out;
}

export interface Breakdown { total: number; work: number; rest: number; warmCool: number }

export function breakdown(p: TimerPlan): Breakdown {
  const work = p.sets * p.rounds * p.work;
  const rest = p.sets * (p.rounds - 1) * p.rest + (p.sets - 1) * p.setRest;
  const warmCool = p.warmup + p.cooldown;
  return { total: work + rest + warmCool, work, rest, warmCool };
}

export const totalSeconds = (p: TimerPlan) => breakdown(p).total;

export interface PhaseInfo {
  /** Index i segments(), eller -1 när passet är klart. */
  index: number;
  seg: Segment | null;
  phase: Phase | "done";
  round: number;
  set: number;
  /** Sekunder kvar av fasen (exakt, inte avrundat). */
  remaining: number;
  /** Sekunder kvar av hela passet. */
  totalLeft: number;
  done: boolean;
}

/** Var i passet man är efter `elapsed` sekunder (pauser redan avdragna). */
export function phaseAt(p: TimerPlan, elapsed: number, segs: Segment[] = segments(p)): PhaseInfo {
  const total = totalSeconds(p);
  const e = Math.max(0, elapsed);
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (e < s.start + s.len) {
      return { index: i, seg: s, phase: s.phase, round: s.round, set: s.set, remaining: s.start + s.len - e, totalLeft: total - e, done: false };
    }
  }
  return { index: -1, seg: null, phase: "done", round: p.rounds, set: p.sets, remaining: 0, totalLeft: 0, done: true };
}

/**
 * "Passa till totaltid": antal ronder per set (antal set oförändrat) som ger
 * totaltid närmast målet. Vid lika avstånd väljs den kortare.
 */
export function fitRounds(p: TimerPlan, targetSec: number): { rounds: number; total: number } {
  let best = { rounds: p.rounds, total: totalSeconds(p) }, bestDiff = Infinity;
  for (let r = PLAN_LIMITS.rounds[0]; r <= PLAN_LIMITS.rounds[1]; r++) {
    const total = totalSeconds({ ...p, rounds: r });
    const diff = Math.abs(total - targetSec);
    if (diff < bestDiff) { best = { rounds: r, total }; bestDiff = diff; }
  }
  return best;
}

export type CueKind = "warmup" | "work" | "workLast" | "rest" | "cooldown" | "pip" | "done";
export interface Cue { t: number; kind: CueKind }

/**
 * Alla signaler i passet, sorterade på tid: en vid varje fasbyte, pip vid de
 * sista 3 sekunderna av varje fas, och "done" när passet är slut.
 */
export function cues(p: TimerPlan, segs: Segment[] = segments(p)): Cue[] {
  const out: Cue[] = [];
  for (const s of segs) {
    const kind: CueKind = s.phase === "work" ? (s.last ? "workLast" : "work") : s.phase === "setRest" ? "rest" : s.phase;
    out.push({ t: s.start, kind });
    for (const k of [3, 2, 1]) if (s.len - k >= 0.5) out.push({ t: s.start + s.len - k, kind: "pip" });
  }
  out.push({ t: totalSeconds(p), kind: "done" });
  return out.sort((a, b) => a.t - b.t);
}

/** "0:45", "12:05", "1:02:03". Med up = true avrundas uppåt, som en nedräkning (0,2 s kvar visas 0:01). */
export function fmtClock(sec: number, up = false): string {
  sec = Math.max(0, up ? Math.ceil(sec - 1e-9) : Math.floor(sec + 1e-9));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** "Totalt 14:40 (4:00 arbete, 2:40 vila, 2:00 upp-/nedvarvning)". Delar som är noll utelämnas. */
export function totalLine(p: TimerPlan): string {
  const b = breakdown(p);
  const parts = [`${fmtClock(b.work)} arbete`];
  if (b.rest) parts.push(`${fmtClock(b.rest)} vila`);
  if (b.warmCool) parts.push(`${fmtClock(b.warmCool)} upp-/nedvarvning`);
  return `Totalt ${fmtClock(b.total)} (${parts.join(", ")})`;
}

/** Kort sammanfattning för Idag-sidan. */
export function describePlan(p: TimerPlan): string {
  const s = (n: number) => (n >= 60 && n % 60 === 0 ? `${n / 60} min` : n > 60 ? fmtClock(n) : `${n} s`);
  const core = p.rest ? `${s(p.work)} arbete / ${s(p.rest)} vila` : `${s(p.work)} arbete`;
  return p.sets > 1
    ? `${p.sets} set × ${p.rounds} ronder · ${core}${p.setRest ? ` · ${s(p.setRest)} setvila` : ""}`
    : `${p.rounds} ronder · ${core}`;
}

export const PHASE_LABEL: Record<Phase, string> = {
  warmup: "Uppvärmning", work: "Arbete", rest: "Vila", setRest: "Setvila", cooldown: "Nedvarvning",
};
