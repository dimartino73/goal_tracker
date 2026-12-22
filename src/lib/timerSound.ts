// Timerns signaler och inställningar (volym, signalpaket). Per enhet i localStorage, som firandet.
import { useSyncExternalStore } from "react";
import { audio, signalOut, tone } from "./audio";
import { getPrefs, playSound } from "./celebrate";
import type { CueKind } from "./timer";

export type SignalPack = "classic" | "soft";
export interface TimerPrefs {
  volume: number;
  pack: SignalPack;
  /** Ljudet avstängt (Mute). Skilt från volymen, så att "på" ger tillbaka samma volym. */
  muted: boolean;
}

const KEY = "dagraknare.timerPrefs";
const DEFAULTS: TimerPrefs = { volume: 80, pack: "classic", muted: false };

export const SIGNAL_PACKS: [SignalPack, string][] = [["classic", "Klassisk (tydliga pip)"], ["soft", "Mjuk (klockspel)"]];

export function getTimerPrefs(): TimerPrefs {
  try {
    const p = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") } as TimerPrefs;
    if (!SIGNAL_PACKS.some(([k]) => k === p.pack)) p.pack = DEFAULTS.pack;
    p.volume = Math.max(0, Math.min(100, Math.round(Number(p.volume)) || 0));
    p.muted = p.muted === true;
    return p;
  } catch { return DEFAULTS; }
}

export function setTimerPrefs(p: Partial<TimerPrefs>) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...getTimerPrefs(), ...p })); } catch { /* privat läge */ }
  muteListeners.forEach((l) => l());
}

const muteListeners = new Set<() => void>();

/** Läser Mute och uppdaterar när det ändras, från knappen, Inställningar eller Mac-appens tangent M. */
export function useTimerMuted(): boolean {
  return useSyncExternalStore(
    (cb) => { muteListeners.add(cb); return () => { muteListeners.delete(cb); }; },
    () => getTimerPrefs().muted,
  );
}

export function toggleTimerMuted() {
  setTimerPrefs({ muted: !getTimerPrefs().muted });
}

/**
 * Spelar en signal `at` sekunder fram i tiden på AudioContext-klockan.
 * Arbete = ljus stigande tvåton (sista ronden: tre toner), vila = lägre fallande,
 * pip de sista 3 sekunderna, klart = det valda firandeljudet.
 */
export function scheduleCue(kind: CueKind, at = 0) {
  try {
    const prefs = getTimerPrefs();
    // Mute tystar allt från timern, även klart-ljudet. Vibrationen (Android) påverkas inte.
    if (prefs.muted) return;
    if (kind === "done") {
      // Firandeljudet har egen volym; det spelas i stället för en egen klart-signal.
      if (at > 0) setTimeout(() => playSound(getPrefs().sound), at * 1000);
      else playSound(getPrefs().sound);
      return;
    }
    if (prefs.volume <= 0) return;
    const c = audio();
    const dest = signalOut(c, prefs.volume / 100);
    const soft = prefs.pack === "soft";
    const o = soft ? { type: "sine" as const, harm: 1, vol: 0.7, dest } : { type: "square" as const, lp: 3500, vol: 0.45, dest };
    const seq = (fs: number[], step: number, len: number, last = len) =>
      fs.forEach((f, i) => tone(c, f, at + i * step, i === fs.length - 1 ? last : len, o));
    if (kind === "pip") tone(c, soft ? 1568 : 1000, at, soft ? 0.25 : 0.09, { ...o, vol: o.vol * 0.7 });
    else if (kind === "work") seq([880, 1320], 0.16, 0.14, 0.35);
    else if (kind === "workLast") seq([880, 1320, 1760], 0.14, 0.12, 0.6);
    else if (kind === "rest") seq([660, 440], 0.22, 0.2, 0.5);
    else if (kind === "warmup") seq([660, 660], 0.2, 0.12);
    else if (kind === "cooldown") seq([660, 494, 330], 0.22, 0.2, 0.7);
  } catch { /* ljud ej tillgängligt */ }
}
