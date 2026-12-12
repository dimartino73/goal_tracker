import { describe, expect, it } from "vitest";
import { fmtClock, fmtDuration, positionAt, sanitizeTimer, segments, timerError, totalSeconds } from "./timer";

describe("intervalltimer", () => {
  const tabata = { work: 20, rest: 10, rounds: 8, prep: 10 };

  it("totaltid: ingen vila efter sista varvet", () => {
    expect(totalSeconds(tabata)).toBe(10 + 8 * 20 + 7 * 10); // 240
    expect(totalSeconds({ work: 30, rest: 30, rounds: 1, prep: 0 })).toBe(30);
    expect(segments(tabata).at(-1)).toMatchObject({ phase: "work", round: 8 });
    expect(segments(tabata).reduce((s, x) => s + x.len, 0)).toBe(totalSeconds(tabata));
  });

  it("vila 0 och nedräkning 0 ger bara arbetssegment", () => {
    const segs = segments({ work: 15, rest: 0, rounds: 3, prep: 0 });
    expect(segs.map((s) => s.phase)).toEqual(["work", "work", "work"]);
  });

  it("position vid gränser", () => {
    const segs = segments(tabata);
    expect(positionAt(segs, 0)).toMatchObject({ index: 0, remaining: 10, seg: { phase: "prep" } });
    expect(positionAt(segs, 9.5)).toMatchObject({ remaining: 1, seg: { phase: "prep" } });
    expect(positionAt(segs, 10)).toMatchObject({ remaining: 20, seg: { phase: "work", round: 1 } });
    expect(positionAt(segs, 30)).toMatchObject({ remaining: 10, seg: { phase: "rest", round: 1 } });
    expect(positionAt(segs, 239.9)).toMatchObject({ seg: { phase: "work", round: 8 } });
    expect(positionAt(segs, 240).done).toBe(true);
    expect(positionAt(segs, 9999).done).toBe(true);
  });

  it("validering och sanering", () => {
    expect(timerError(tabata)).toBe("");
    expect(timerError({ ...tabata, work: 2 })).toMatch(/Arbete/);
    expect(timerError({ ...tabata, rounds: 1.5 })).toMatch(/Varv/);
    expect(sanitizeTimer(null)).toBeNull();
    expect(sanitizeTimer("x")).toBeNull();
    expect(sanitizeTimer({ work: 20, rounds: 4 })).toEqual({ work: 20, rest: 0, rounds: 4, prep: 0 });
    expect(sanitizeTimer({ work: 1, rest: 99999, rounds: 500, prep: -3 })).toEqual({ work: 5, rest: 3600, rounds: 99, prep: 0 });
    expect(sanitizeTimer({ rest: 10, rounds: 4 })).toBeNull();
  });

  it("formatering", () => {
    expect(fmtDuration(245)).toBe("4 min 5 s");
    expect(fmtDuration(45)).toBe("45 s");
    expect(fmtDuration(600)).toBe("10 min");
    expect(fmtDuration(3720)).toBe("1 h 2 min");
    expect(fmtClock(5)).toBe("0:05");
    expect(fmtClock(725)).toBe("12:05");
    expect(fmtClock(3723)).toBe("1:02:03");
  });
});
