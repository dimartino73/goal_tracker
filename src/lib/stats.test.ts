import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { computeStats, countOf, describeChange, etaDays, statusForCount, weekProgress, type DayMap } from "./stats";
import { addDays, todayFor } from "./dates";

const TODAY = "2026-10-14";
const START = "2026-09-01";

// Samma exempeldata som i mockupen: allt klarat, 18 sep missad, 25 sep glömd, idag ej angiven.
function sample(): DayMap {
  const m: DayMap = {};
  for (let d = START; d <= addDays(TODAY, -1); d = addDays(d, 1)) m[d] = "done";
  m["2026-09-18"] = "miss";
  delete m["2026-09-25"];
  return m;
}

describe("computeStats", () => {
  it("räknar streak, längsta och totalt på exempeldatan", () => {
    const s = computeStats(sample(), START, TODAY);
    expect(s.current).toBe(18); // 26 sep – 13 okt
    expect(s.longest).toBe(18);
    expect(s.total).toBe(41); // 43 dagar före idag minus 18 sep och 25 sep
    expect(s.breaks.map((b) => [b.brokenOn, b.len])).toEqual([["2026-09-18", 17], ["2026-09-25", 6]]);
  });

  it("slår ihop två perioder när en glömd dag rättas bakåt", () => {
    const m = sample();
    m["2026-09-25"] = "done";
    const s = computeStats(m, START, TODAY);
    expect(s.current).toBe(25); // 19 sep – 13 okt
    expect(describeChange(18, s.current, "streak")).toBe("Dagar i rad: 18 → 25 (två perioder slogs ihop)");
  });

  it("bryter inte streaken på en oregistrerad idag", () => {
    expect(computeStats(sample(), START, TODAY).current).toBe(18);
  });

  it("räknar idag när den är klarad", () => {
    const m = sample();
    m[TODAY] = "done";
    const s = computeStats(m, START, TODAY);
    expect(s.current).toBe(19);
    expect(s.total).toBe(42);
  });

  it("nollar streaken när idag uttryckligen är missad", () => {
    const m = sample();
    m[TODAY] = "miss";
    const s = computeStats(m, START, TODAY);
    expect(s.current).toBe(0);
    expect(s.breaks.at(-1)).toEqual({ len: 18, brokenOn: TODAY });
  });

  it("behandlar 'none' som ej angiven", () => {
    const m = sample();
    m["2026-09-25"] = "none";
    expect(computeStats(m, START, TODAY).current).toBe(18);
  });

  it("klarar att vanan startar idag", () => {
    expect(computeStats({}, TODAY, TODAY)).toMatchObject({ current: 0, longest: 0, total: 0 });
    expect(computeStats({ [TODAY]: "done" }, TODAY, TODAY).current).toBe(1);
  });

  it("räknar en dag per kalenderdag över månads- och årsskifte", () => {
    const m: DayMap = {};
    for (let d = "2026-12-28"; d <= "2027-01-03"; d = addDays(d, 1)) m[d] = "done";
    expect(computeStats(m, "2026-12-28", "2027-01-03").current).toBe(7);
  });

  it("månadssiffrorna räknar inte en ännu oregistrerad idag som missad", () => {
    expect(computeStats(sample(), START, TODAY).months["2026-10"]).toEqual({ done: 13, days: 13 });
    expect(computeStats(sample(), START, TODAY).months["2026-09"]).toEqual({ done: 28, days: 30 });
  });
});

describe("todayFor", () => {
  it("flyttar dygnsgränsen med rolloverHour", () => {
    const natt = new Date(2026, 9, 14, 1, 30); // 14 okt 01:30 lokal tid
    expect(todayFor(0, natt)).toBe("2026-10-14");
    expect(todayFor(3, natt)).toBe("2026-10-13");
    expect(todayFor(3, new Date(2026, 9, 14, 3, 0))).toBe("2026-10-14");
  });
});

// Widgeten är en egen fil som Scriptable läser, och kan inte importera appens kod.
// Slumpa data och kräv att de två räknar likadant, så att de inte glider isär.
describe("widget-kopian räknar som appen", () => {
  const widget = createRequire(import.meta.url)("../../widget/dagraknare-widget.cjs");

  it("ger samma streak, längsta och totalt på 200 slumpade historier", () => {
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    for (let i = 0; i < 200; i++) {
      const start = addDays(TODAY, -Math.floor(rnd() * 120));
      const days: DayMap = {};
      const entry = { done: [] as string[], miss: [] as string[] };
      for (let d = start; d <= TODAY; d = addDays(d, 1)) {
        const r = rnd();
        if (r < 0.7) { days[d] = "done"; entry.done.push(d); }
        else if (r < 0.8) { days[d] = "miss"; entry.miss.push(d); }
      }
      const app = computeStats(days, start, TODAY);
      const w = widget.computeStats(widget.toDayMap(entry), start, TODAY);
      expect(w).toEqual({ current: app.current, longest: app.longest, total: app.total });
    }
  });

  it("ger samma resultat med veckomål 1–7 på 300 slumpade historier", () => {
    let seed = 987;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    for (let i = 0; i < 300; i++) {
      const wt = 1 + Math.floor(rnd() * 7);
      const today = addDays(TODAY, Math.floor(rnd() * 7));
      const start = addDays(today, -Math.floor(rnd() * 120));
      const days: DayMap = {};
      const entry = { done: [] as string[], miss: [] as string[] };
      for (let d = start; d <= today; d = addDays(d, 1)) {
        const r = rnd();
        if (r < 0.45) { days[d] = "done"; entry.done.push(d); }
        else if (r < 0.55) { days[d] = "miss"; entry.miss.push(d); }
      }
      const app = computeStats(days, start, today, wt);
      const w = widget.computeStats(widget.toDayMap(entry), start, today, wt);
      expect(w).toEqual({ current: app.current, longest: app.longest, total: app.total });
    }
  });

  it("filtrerar vanor på namn via widgetparametern", () => {
    const data = { habits: [{ name: "Alkoholfri" }, { name: "Löpning" }] };
    expect(widget.pickHabits(data, "")).toHaveLength(2);
    expect(widget.pickHabits(data, "löp")).toEqual([{ name: "Löpning" }]);
    expect(widget.pickHabits(data, "xyz")).toEqual([]);
  });
});

describe("dagligt antal", () => {
  it("klarad först när antalet nått dagsmålet", () => {
    expect(statusForCount(2, 3, undefined)).toBe("none");
    expect(statusForCount(3, 3, "none")).toBe("done");
    expect(statusForCount(5, 3, "miss")).toBe("done");
  });
  it("behåller missad under målet, och nollar klarad när antalet minskas", () => {
    expect(statusForCount(1, 3, "miss")).toBe("miss");
    expect(statusForCount(2, 3, "done")).toBe("none");
  });
  it("äldre rader utan antal tolkas utifrån status", () => {
    expect(countOf({ s: "done" }, 4)).toBe(4);
    expect(countOf({ s: "none" }, 4)).toBe(0);
    expect(countOf({ s: "none", n: 2 }, 4)).toBe(2);
    expect(countOf(undefined, 4)).toBe(0);
  });
});

// 2026-10-12 är en måndag.
describe("veckomål", () => {
  const MON = "2026-10-12";
  const mk = (...done: number[]): DayMap => Object.fromEntries(done.map((i) => [addDays(MON, i), "done" as const]));

  it("veckomål 7 räknar exakt som förut", () => {
    const m = sample();
    expect(computeStats(m, START, TODAY, 7)).toEqual(computeStats(m, START, TODAY));
  });

  it("vilodagar bryter inte streaken så länge veckomålet går att nå", () => {
    // mån, ons, fre klarade; tis, tor lör sön tomma. Mål 3 nått → streak 3.
    const s = computeStats(mk(0, 2, 4), MON, addDays(MON, 6), 3);
    expect(s.current).toBe(3);
    expect(s.breaks).toEqual([]);
  });

  it("bryter när veckomålet inte längre kan nås, och bara en gång", () => {
    // Mål 4. Mån klar, tis–ons tomma → kvar tor–sön = 4 dagar + 1 klar = 5 ≥ 4, ok.
    // Tor tom → 1 + 3 = 4 ≥ 4, ok. Fre tom → 1 + 2 = 3 < 4: bryts fre.
    const s = computeStats(mk(0), MON, addDays(MON, 6), 4);
    expect(s.current).toBe(0);
    expect(s.breaks).toEqual([{ len: 1, brokenOn: addDays(MON, 4) }]);
    expect(s.total).toBe(1);
  });

  it("klarade dagar i en bruten vecka räknas i totalen men inte i streaken", () => {
    // Mål 4: bruten fre. Lör + sön klarade → current 0, total 3.
    const s = computeStats(mk(0, 5, 6), MON, addDays(MON, 6), 4);
    expect(s.current).toBe(0);
    expect(s.total).toBe(3);
  });

  it("streaken fortsätter över veckogränsen", () => {
    // Vecka 1: tre klarade (mål 3). Vecka 2 (idag = tors): mån, tis klarade.
    const s = computeStats(mk(0, 1, 2, 7, 8), MON, addDays(MON, 10), 3);
    expect(s.current).toBe(5);
  });

  it("en oregistrerad idag bryter inte, en missad idag räknas som icke-klarad", () => {
    const m = mk(0, 1);
    expect(computeStats(m, MON, addDays(MON, 2), 3).current).toBe(2);
    expect(computeStats({ ...m, [addDays(MON, 2)]: "miss" }, MON, addDays(MON, 2), 3).current).toBe(2);
  });

  it("första veckan som börjar mitt i veckan får proportionerligt mål", () => {
    // Start fre: bara fre–sön finns kvar (3 dagar). Mål 5 sänks till 3. Fre klar, lör tom → 1 + 1 < 3 bryts lör.
    const fri = addDays(MON, 4);
    expect(computeStats({ [fri]: "done" }, fri, addDays(MON, 6), 5).current).toBe(0);
    expect(computeStats({ [fri]: "done", [addDays(MON, 5)]: "done" }, fri, addDays(MON, 5), 5).current).toBe(2);
  });

  it("weekProgress: nått, kvar och förlorat", () => {
    expect(weekProgress(mk(0, 1), MON, addDays(MON, 2), 3)).toMatchObject({ done: 2, needed: 3, daysAfter: 4, met: false, lost: false });
    expect(weekProgress(mk(0, 1, 2), MON, addDays(MON, 2), 3)).toMatchObject({ done: 3, met: true });
    expect(weekProgress(mk(0), MON, addDays(MON, 5), 4)).toMatchObject({ done: 1, needed: 4, daysAfter: 1, lost: true });
    // idag öppen: lör kan fortfarande klaras, så 1 + 1 (lör) + 1 (sön) = 3 < 4 → förlorat; mål 3 → kvar
    expect(weekProgress(mk(0), MON, addDays(MON, 5), 3).lost).toBe(false);
  });

  it("etaDays räknar om dagar kvar till kalenderdagar", () => {
    expect(etaDays(10, 7)).toBe(10);
    expect(etaDays(9, 3)).toBe(21);
    expect(etaDays(1, 5)).toBe(2);
  });
});
