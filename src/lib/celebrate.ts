// Firande när en dag blir klarad: konfetti (canvas, inga beroenden) och ett valbart ljud
// (Web Audio, inga ljudfiler). Inställningarna ligger i localStorage per enhet.
export type SoundKind = "off" | "chime" | "pop" | "fanfare" | "coin" | "tada" | "bell" | "level";
export interface Prefs { confetti: boolean; sound: SoundKind }

const KEY = "dagraknare.prefs";
const DEFAULTS: Prefs = { confetti: true, sound: "off" };

export function getPrefs(): Prefs {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return DEFAULTS; }
}
export function setPrefs(p: Partial<Prefs>) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...getPrefs(), ...p })); } catch { /* privat läge */ }
}

export const SOUNDS: [SoundKind, string][] = [
  ["off", "Av"], ["chime", "Klingande"], ["pop", "Pop"], ["fanfare", "Fanfar"],
  ["coin", "Mynt (spelkänsla)"], ["tada", "Ta-da"], ["bell", "Klocka"], ["level", "Nivå klar (uppåt)"],
];

let ctx: AudioContext | undefined;
export function playSound(kind: SoundKind) {
  if (kind === "off") return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const notes: [number, number, number][] = {   // [frekvens Hz, start s, längd s]
      chime: [[988, 0, 0.5], [1319, 0.12, 0.7]],
      pop: [[420, 0, 0.12], [640, 0.06, 0.14]],
      fanfare: [[523, 0, 0.14], [659, 0.14, 0.14], [784, 0.28, 0.14], [1047, 0.42, 0.5]],
      coin: [[988, 0, 0.08], [1319, 0.08, 0.5]],
      tada: [[392, 0, 0.12], [523, 0.12, 0.12], [392, 0.26, 0.1], [784, 0.38, 0.12], [1047, 0.38, 0.9], [1319, 0.38, 0.9]],
      bell: [[1760, 0, 1.2], [2637, 0, 0.8], [880, 0, 1.4]],
      level: [[523, 0, 0.1], [587, 0.1, 0.1], [659, 0.2, 0.1], [784, 0.3, 0.1], [880, 0.4, 0.1], [1047, 0.5, 0.6]],
    }[kind] as [number, number, number][];
    const t0 = ctx.currentTime;
    for (const [f, at, len] of notes) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = kind === "pop" || kind === "coin" || kind === "level" ? "square" : kind === "tada" ? "sawtooth" : "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + at);
      g.gain.exponentialRampToValueAtTime(o.type === "sine" ? 0.7 : 0.22, t0 + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + at); o.stop(t0 + at + len + 0.05);
    }
  } catch { /* ljud ej tillgängligt */ }
}

export function confetti(colors: string[]) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = document.createElement("canvas");
  c.setAttribute("aria-hidden", "true");
  c.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:99";
  const dpr = window.devicePixelRatio || 1;
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  document.body.appendChild(c);
  const g = c.getContext("2d")!;
  g.scale(dpr, dpr);
  const parts = Array.from({ length: 110 }, () => ({
    x: innerWidth / 2, y: innerHeight * 0.6,
    vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 15 - 5,
    s: 5 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
    col: colors[Math.floor(Math.random() * colors.length)],
  }));
  const start = performance.now();
  (function frame(now: number) {
    const t = now - start;
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) {
      p.vy += 0.4; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r);
      g.globalAlpha = Math.max(0, 1 - t / 2200);
      g.fillStyle = p.col; g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      g.restore();
    }
    if (t < 2200) requestAnimationFrame(frame); else c.remove();
  })(start);
}

/** Anropas när en dag precis blev klarad. */
export function celebrate(color: string) {
  const p = getPrefs();
  if (p.confetti) confetti([color, "#f2b705", "#e5484d", "#3b82f6", "#8b5cf6", "#22c55e"]);
  playSound(p.sound);
}
