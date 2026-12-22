import { beforeEach, describe, expect, it, vi } from "vitest";

const played: string[] = [];
vi.mock("./audio", () => ({
  audio: () => ({ currentTime: 0 }),
  signalOut: () => ({}),
  tone: () => { played.push("tone"); },
}));
vi.mock("./celebrate", () => ({
  getPrefs: () => ({ sound: "marimba", confetti: true }),
  playSound: (k: string) => { played.push(`done:${k}`); },
}));

const store: Record<string, string> = {};
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store[k] ?? null,
  setItem: (k: string, v: string) => { store[k] = v; },
  removeItem: (k: string) => { delete store[k]; },
});

const { getTimerPrefs, scheduleCue, setTimerPrefs, toggleTimerMuted } = await import("./timerSound");

describe("Mute för timern", () => {
  beforeEach(() => { played.length = 0; for (const k of Object.keys(store)) delete store[k]; });

  it("är av som standard och signalerna spelas", () => {
    expect(getTimerPrefs().muted).toBe(false);
    scheduleCue("work"); scheduleCue("pip"); scheduleCue("done");
    expect(played).toContain("tone");
    expect(played).toContain("done:marimba");
  });

  it("tystar alla signaler, även klart-ljudet", () => {
    toggleTimerMuted();
    expect(getTimerPrefs().muted).toBe(true);
    for (const k of ["warmup", "work", "workLast", "rest", "cooldown", "pip", "done"] as const) scheduleCue(k);
    expect(played).toEqual([]);
  });

  it("behåller volymen när ljudet slås på igen", () => {
    setTimerPrefs({ volume: 35 });
    toggleTimerMuted(); toggleTimerMuted();
    expect(getTimerPrefs()).toMatchObject({ volume: 35, muted: false });
  });

  it("tål trasiga värden i lagringen", () => {
    store["dagraknare.timerPrefs"] = JSON.stringify({ muted: "yes" });
    expect(getTimerPrefs().muted).toBe(false);
  });
});
