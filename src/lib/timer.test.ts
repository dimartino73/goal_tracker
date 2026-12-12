import { describe, expect, it } from "vitest";
import { breakdown, cues, fitRounds, fmtClock, phaseAt, planError, presetOf, sanitizePlan, segments, totalLine, totalSeconds, type TimerPlan } from "./timer";

const plan = (o: Partial<TimerPlan> = {}): TimerPlan => ({ warmup: 0, work: 20, rest: 10, rounds: 8, sets: 1, setRest: 0, cooldown: 0, ...o });

describe("timerns motor", () => {
  it("Tabata: 8 × 20 s arbete, 7 × 10 s vila, ingen vila efter sista ronden", () => {
    const p = plan();
    expect(totalSeconds(p)).toBe(8 * 20 + 7 * 10);
    expect(segments(p).at(-1)).toMatchObject({ phase: "work", round: 8, last: true });
    expect(segments(p).filter((s) => s.last)).toHaveLength(1);
  });

  it("totaltid och uppdelning stämmer med segmenten, med set och upp-/nedvarvning", () => {
    const p = plan({ warmup: 60, cooldown: 60, sets: 3, setRest: 90, rounds: 4 });
    const segs = segments(p);
    expect(segs.reduce((s, x) => s + x.len, 0)).toBe(totalSeconds(p));
    const b = breakdown(p);
    expect(b.work).toBe(3 * 4 * 20);
    expect(b.rest).toBe(3 * 3 * 10 + 2 * 90);
    expect(b.warmCool).toBe(120);
    // setvila ersätter rondvilan vid setbyte
    expect(segs.filter((s) => s.phase === "setRest")).toHaveLength(2);
    expect(segs.filter((s) => s.phase === "rest")).toHaveLength(9);
    // sammanhängande, utan luckor
    segs.forEach((s, i) => i && expect(s.start).toBe(segs[i - 1].start + segs[i - 1].len));
  });

  it("totalraden i editorn", () => {
    // 2 set × 6 ronder: 12 × 20 s = 4:00 arbete; 2 × 5 × 10 s + 60 s setvila = 2:40 vila; 2:00 upp/ned
    const p = plan({ warmup: 60, cooldown: 60, rounds: 6, sets: 2, setRest: 60 });
    expect(totalLine(p)).toBe("Totalt 8:40 (4:00 arbete, 2:40 vila, 2:00 upp-/nedvarvning)");
    expect(totalLine(plan({ rest: 0, rounds: 3 }))).toBe("Totalt 1:00 (1:00 arbete)");
  });

  it("phaseAt vid gränserna", () => {
    const p = plan({ warmup: 30, cooldown: 30, rounds: 2, sets: 2, setRest: 45 });
    // 0 upp 30 | 30 arb 20 | 50 vila 10 | 60 arb 20 | 80 setvila 45 | 125 arb | 145 vila | 155 arb | 175 ned 30 | 205
    expect(phaseAt(p, 0)).toMatchObject({ phase: "warmup", remaining: 30 });
    expect(phaseAt(p, 29.9).phase).toBe("warmup");
    expect(phaseAt(p, 30)).toMatchObject({ phase: "work", round: 1, set: 1, remaining: 20 });
    expect(phaseAt(p, 50)).toMatchObject({ phase: "rest", round: 1, set: 1 });
    expect(phaseAt(p, 80)).toMatchObject({ phase: "setRest", set: 1 });
    expect(phaseAt(p, 125)).toMatchObject({ phase: "work", round: 1, set: 2 });
    expect(phaseAt(p, 155)).toMatchObject({ phase: "work", round: 2, set: 2, seg: { last: true } });
    expect(phaseAt(p, 175)).toMatchObject({ phase: "cooldown", totalLeft: 30 });
    expect(phaseAt(p, 205).done).toBe(true);
    expect(phaseAt(p, -5).phase).toBe("warmup");
  });

  it("signaler: en per fas, tre pip i slutet av varje fas, sista ronden markerad, klart sist", () => {
    const p = plan({ rounds: 2 });
    const c = cues(p);
    expect(c.filter((x) => x.kind === "work")).toHaveLength(1);
    expect(c.filter((x) => x.kind === "workLast")).toHaveLength(1);
    expect(c.filter((x) => x.kind === "rest")).toHaveLength(1);
    expect(c.filter((x) => x.kind === "pip").map((x) => x.t)).toEqual([17, 18, 19, 27, 28, 29, 47, 48, 49]);
    expect(c.at(-1)).toEqual({ t: 50, kind: "done" });
    expect(c.map((x) => x.t)).toEqual([...c.map((x) => x.t)].sort((a, b) => a - b));
  });

  it("passa till totaltid väljer närmaste antal ronder", () => {
    const p = plan({ warmup: 60, cooldown: 60 }); // 120 + 30r − 10
    expect(fitRounds(p, 20 * 60)).toEqual({ rounds: 36, total: 1190 });
    expect(fitRounds(p, 0).rounds).toBe(1);
    expect(fitRounds(p, 99999).rounds).toBe(99);
    const two = plan({ sets: 2, setRest: 60 });
    const f = fitRounds(two, 600);
    expect(f.total).toBe(totalSeconds({ ...two, rounds: f.rounds }));
  });

  it("validering, sanering och presets", () => {
    expect(planError(plan())).toBe("");
    expect(planError(plan({ work: 2 }))).toMatch(/Arbete/);
    expect(planError(plan({ sets: 0 }))).toMatch(/Set/);
    expect(sanitizePlan(null)).toBeNull();
    expect(sanitizePlan([1])).toBeNull();
    expect(sanitizePlan({ rest: 10 })).toBeNull();
    expect(sanitizePlan({ work: 20, rounds: 4 })).toEqual({ warmup: 0, work: 20, rest: 0, rounds: 4, sets: 1, setRest: 0, cooldown: 0 });
    expect(sanitizePlan({ work: 1, rounds: 500, sets: 99, warmup: -4 })).toMatchObject({ work: 5, rounds: 99, sets: 20, warmup: 0 });
    expect(presetOf(plan())).toBe("tabata");
    expect(presetOf(plan({ work: 60, rest: 0, rounds: 10 }))).toBe("emom");
    expect(presetOf(plan({ work: 33 }))).toBe("custom");
  });

  it("klockformat", () => {
    expect(fmtClock(5)).toBe("0:05");
    expect(fmtClock(880)).toBe("14:40");
    expect(fmtClock(3723)).toBe("1:02:03");
    expect(fmtClock(0.2, true)).toBe("0:01");
    expect(fmtClock(4.999)).toBe("0:04");
  });
});

describe("timern är skild från dagens status", () => {
  it("inga timerfiler importerar store eller rör setDay/setCount/DayRec", async () => {
    const { readFileSync } = await import("node:fs");
    for (const f of ["src/lib/timer.ts", "src/lib/timerRun.ts", "src/lib/timerSound.ts", "src/lib/audio.ts", "src/views/Timer.tsx"]) {
      const code = readFileSync(f, "utf8").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
      expect(code, f).not.toMatch(/from "\.\.?\/(lib\/)?store"|setDay\(|setCount\(|DayRec/);
    }
  });
});
