// Firande när en dag blir klarad: konfetti (canvas, inga beroenden) och ett valbart ljud
// (Web Audio, inga ljudfiler). Inställningarna ligger i localStorage per enhet.
import { audio, noiseBurst, tone } from "./audio";
/** Inspelade ljud (public/sounds, CC0) och två syntetiska (applåder, konfettikanon). */
const FILES = {
  glass: ["Glas", "glass-achievement"], arcade: ["Arkad, nivå upp", "arcade-level-up"],
  cinematic: ["Filmisk", "cinematic-achievement"], organic: ["Organisk, belöning", "organic-reward"],
  soft: ["Mjuk", "soft-success"], studio: ["Studio, streak", "studio-streak"],
  dreamy: ["Drömsk", "dreamy-achievement"], zen: ["Zen", "zen-reward"],
  rubber: ["Gummi, nivå upp", "rubber-level-up"], scifi: ["Sci-fi", "scifi-achievement"],
} as const;
export type SoundKind = "off" | "applause" | "popper" | keyof typeof FILES;
export interface Prefs { confetti: boolean; sound: SoundKind }

const KEY = "dagraknare.prefs";
const DEFAULTS: Prefs = { confetti: true, sound: "off" };

export const SOUNDS: [SoundKind, string][] = [
  ["off", "Av"],
  ...(Object.entries(FILES) as [keyof typeof FILES, readonly [string, string]][]).map(([k, [label]]) => [k, label] as [SoundKind, string]),
  ["applause", "Applåder (syntetiska)"], ["popper", "Konfettikanon (syntetisk)"],
];

export function getPrefs(): Prefs {
  try {
    const p = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
    if (!SOUNDS.some(([k]) => k === p.sound)) p.sound = "glass"; // ljud som tagits bort
    return p;
  } catch { return DEFAULTS; }
}
export function setPrefs(p: Partial<Prefs>) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...getPrefs(), ...p })); } catch { /* privat läge */ }
}


export function playSound(kind: SoundKind) {
  if (kind === "off") return;
  if (kind in FILES) {
    try {
      const a = new Audio(`${import.meta.env.BASE_URL}sounds/${FILES[kind as keyof typeof FILES][1]}.mp3`);
      a.volume = 1;
      void a.play().catch(() => { /* blockerad tills användaren tryckt på något */ });
    } catch { /* ljud ej tillgängligt */ }
    return;
  }
  try {
    const c = audio();
    if (kind === "applause") {
      for (let i = 0; i < 70; i++) {            // många korta klappar, tätast i mitten
        const at = Math.random() * 1.9, env = Math.sin((at / 1.9) * Math.PI) + 0.25;
        noiseBurst(c, at, 0.03 + Math.random() * 0.03, 1500 + Math.random() * 3500, 0.9, 0.9 * env);
      }
    } else if (kind === "popper") {
      noiseBurst(c, 0, 0.22, 6000, 0.7, 1.4, 700);   // smäll
      tone(c, 220, 0, 0.18, { type: "triangle", vol: 0.7 });
      for (let i = 0; i < 14; i++) tone(c, 1800 + Math.random() * 2600, 0.12 + Math.random() * 0.7, 0.18, { vol: 0.16 }); // konfettiregn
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
