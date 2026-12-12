import { addDays, monthKey, weekdayIndex, weekStart } from "./dates";

export type Status = "done" | "miss" | "none";
export type GoalMode = "streak" | "total";

/** Dag → status. Saknas dagen, eller är den 'none', är den "ej angiven". */
export type DayMap = Record<string, Status | undefined>;

export interface Streak {
  len: number;
  /** Första dagen som INTE räknades (den som bröt perioden). */
  brokenOn: string;
}

export interface MonthStat {
  done: number;
  /** Dagar som räknas in i månaden: alla hittills utom en ännu oregistrerad idag. */
  days: number;
}

export interface Stats {
  current: number;
  longest: number;
  total: number;
  breaks: Streak[];
  months: Record<string, MonthStat>;
}

/**
 * Räknar allt ur dagposterna. Inget är lagrat: rättar du en dag bakåt räknas
 * hela historiken om.
 *
 * En oregistrerad IDAG bryter inte streaken, för dagen är inte slut. Är
 * idag uttryckligen markerad som missad är streaken noll.
 *
 * `weeklyTarget` är antal klarade dagar per vecka (måndag–söndag), 1–7. Med 7
 * (varje dag) bryter varje dag som inte är klarad streaken. Med färre dagar
 * bryts streaken först när veckans mål inte längre kan nås: den första
 * icke-klarade dagen där klarade dagar + återstående dagar i veckan < målet.
 * Resten av den veckan räknas då bara in i "totalt", inte i streaken. En
 * första vecka som är påbörjad (startdatum mitt i veckan) får ett
 * proportionerligt mål: högst så många dagar som finns kvar av veckan.
 *
 * VIKTIGT: widget/dagraknare-widget.cjs har en kopia av den här logiken (Scriptable
 * kan inte importera från appen). stats.test.ts jämför de två.
 */
export function computeStats(days: DayMap, startDate: string, today: string, weeklyTarget = 7): Stats {
  let total = 0, longest = 0, run = 0;
  const breaks: Streak[] = [];
  const months: Record<string, MonthStat> = {};
  const weekly = weeklyTarget < 7;
  let weekDone = 0, weekNeeded = 7, weekBroken = false;

  for (let d = startDate; d <= today; d = addDays(d, 1)) {
    const v = days[d];
    const k = monthKey(d);
    const m = (months[k] ??= { done: 0, days: 0 });
    const pending = d === today && (v === undefined || v === "none");
    if (!pending) m.days++;

    const dow = weekdayIndex(d);
    if (weekly && (dow === 0 || d === startDate)) {
      weekDone = 0;
      weekBroken = false;
      weekNeeded = Math.min(weeklyTarget, 7 - dow);
    }

    if (v === "done") {
      total++; m.done++; weekDone++;
      if (!weekBroken) {
        run++;
        if (run > longest) longest = run;
      }
    } else if (!pending) {
      if (!weekly) {
        if (run > 0) breaks.push({ len: run, brokenOn: d });
        run = 0;
      } else if (!weekBroken && weekDone + (6 - dow) < weekNeeded) {
        weekBroken = true;
        if (run > 0) breaks.push({ len: run, brokenOn: d });
        run = 0;
      }
    }
  }

  // Streaken just nu är det som löpte vid slutet av loopen: en oregistrerad idag
  // bryter inte, en missad idag gör det.
  return { current: run, longest, total, breaks, months };
}

export interface WeekProgress {
  /** Klarade dagar hittills den här veckan. */
  done: number;
  /** Veckans mål (sänkt för en påbörjad första vecka). */
  needed: number;
  /** Dagar kvar av veckan efter idag. */
  daysAfter: number;
  /** Veckans mål är nått. */
  met: boolean;
  /** Målet kan inte längre nås den här veckan. */
  lost: boolean;
}

/** Hur veckan ser ut just nu, för den som har ett veckomål under 7. */
export function weekProgress(days: DayMap, startDate: string, today: string, weeklyTarget: number): WeekProgress {
  const from = weekStart(today) < startDate ? startDate : weekStart(today);
  const needed = Math.min(weeklyTarget, 7 - weekdayIndex(from));
  let done = 0;
  for (let d = from; d <= today; d = addDays(d, 1)) if (days[d] === "done") done++;
  const daysAfter = 6 - weekdayIndex(today);
  const todayOpen = days[today] !== "done" && days[today] !== "miss";
  const potential = done + daysAfter + (todayOpen ? 1 : 0);
  return { done, needed, daysAfter, met: done >= needed, lost: done < needed && potential < needed };
}

/** Dagar tills ett mål på `left` klarade dagar är nått, om veckomålet hålls. */
export function etaDays(left: number, weeklyTarget: number): number {
  return Math.ceil((left * 7) / Math.max(1, weeklyTarget));
}

export function goalProgress(stats: Pick<Stats, "current" | "total">, mode: GoalMode): number {
  return mode === "streak" ? stats.current : stats.total;
}

export function daysLeft(progress: number, goal: number): number {
  return Math.max(0, goal - progress);
}

export function goalUnit(mode: GoalMode): string {
  return mode === "streak" ? "dagar i rad" : "dagar totalt";
}

/** Antal dagar som lagts till eller tagits bort i målräknaren efter en ändring. */
export function describeChange(before: number, after: number, mode: GoalMode): string {
  const label = mode === "streak" ? "Dagar i rad" : "Dagar totalt";
  if (before === after) return mode === "streak" ? "Ingen ändring i dagar i rad." : "Ingen ändring i antalet dagar.";
  const merged = mode === "streak" && after - before > 1 ? " (två perioder slogs ihop)" : "";
  return `${label}: ${before} → ${after}${merged}`;
}

/**
 * Status för en dag utifrån antal gånger. Når antalet dagsmålet är dagen klarad.
 * Under målet är dagen "ej angiven", utom om den uttryckligen markerats som
 * missad: då ligger den kvar som missad tills antalet når målet.
 */
export function statusForCount(count: number, target: number, prev: Status | undefined): Status {
  if (count >= target) return "done";
  return prev === "miss" ? "miss" : "none";
}

/** Antal gånger för en dag. Äldre rader utan antal: klarad = dagsmålet uppnått. */
export function countOf(rec: { s: Status; n?: number } | undefined, target: number): number {
  if (!rec) return 0;
  return rec.n ?? (rec.s === "done" ? target : 0);
}
