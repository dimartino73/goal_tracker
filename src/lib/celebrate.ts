// Firande när en dag blir klarad: konfetti (canvas, inga beroenden) och ett valbart ljud
// (Web Audio, inga ljudfiler). Inställningarna ligger i localStorage per enhet.
export type SoundKind = "off" | "applause" | "popper" | "sparkle" | "marimba" | "glock" | "brass";
export interface Prefs { confetti: boolean; sound: SoundKind }

const KEY = "dagraknare.prefs";
const DEFAULTS: Prefs = { confetti: true, sound: "off" };

export const SOUNDS: [SoundKind, string][] = [
  ["off", "Av"], ["applause", "Applåder"], ["popper", "Konfettikanon"], ["sparkle", "Glitter"],
  ["marimba", "Marimba"], ["glock", "Klockspel"], ["brass", "Trumpetfanfar"],
];

export function getPrefs(): Prefs {
  try {
    const p = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
    if (!SOUNDS.some(([k]) => k === p.sound)) p.sound = "marimba"; // ljud som tagits bort
    return p;
  } catch { return DEFAULTS; }
}
export function setPrefs(p: Partial<Prefs>) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...getPrefs(), ...p })); } catch { /* privat läge */ }
}

let ctx: AudioContext | undefined;
let bus: GainNode | undefined;

/** Gemensam utgång: lätt eko för rumsklang och en kompressor så att allt blir högt men utan att klippa. */
function out(c: AudioContext): GainNode {
  if (bus) return bus;
  const comp = c.createDynamicsCompressor();
  const master = c.createGain(); master.gain.value = 0.9;
  const delay = c.createDelay(); delay.delayTime.value = 0.13;
  const fb = c.createGain(); fb.gain.value = 0.3;
  const wet = c.createGain(); wet.gain.value = 0.28;
  bus = c.createGain();
  bus.connect(comp);
  bus.connect(delay); delay.connect(fb).connect(delay); delay.connect(wet).connect(comp);
  comp.connect(master).connect(c.destination);
  return bus;
}

function noiseBuf(c: AudioContext, secs: number): AudioBuffer {
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * secs), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

/** En ton med snabb attack och exponentiell utklingning; övertoner ger klang. */
function tone(c: AudioContext, f: number, at: number, len: number, o: { type?: OscillatorType; vol?: number; harm?: number; lp?: number } = {}) {
  const t = c.currentTime + at;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.vol ?? 0.5, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  let node: AudioNode = g;
  if (o.lp) { const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = o.lp; g.connect(lp); node = lp; }
  node.connect(out(c));
  for (const [mult, amp] of [[1, 1], [o.harm ? 2 : 0, 0.4], [o.harm ? 3 : 0, 0.2]] as const) {
    if (!mult) continue;
    const osc = c.createOscillator(), og = c.createGain();
    osc.type = o.type ?? "sine"; osc.frequency.value = f * mult; og.gain.value = amp;
    osc.connect(og).connect(g); osc.start(t); osc.stop(t + len + 0.05);
  }
}

function noiseBurst(c: AudioContext, at: number, len: number, freq: number, q: number, vol: number, sweepTo?: number) {
  const t = c.currentTime + at;
  const src = c.createBufferSource(); src.buffer = noiseBuf(c, len + 0.1);
  const f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + len);
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(f).connect(g).connect(out(c)); src.start(t); src.stop(t + len + 0.1);
}

const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5, E6 = 1318.5, G6 = 1568;

export function playSound(kind: SoundKind) {
  if (kind === "off") return;
  try {
    ctx ??= new AudioContext();
    const c = ctx;
    if (c.state === "suspended") void c.resume();
    if (kind === "applause") {
      for (let i = 0; i < 70; i++) {            // många korta klappar, tätast i mitten
        const at = Math.random() * 1.9, env = Math.sin((at / 1.9) * Math.PI) + 0.25;
        noiseBurst(c, at, 0.03 + Math.random() * 0.03, 1500 + Math.random() * 3500, 0.9, 0.9 * env);
      }
    } else if (kind === "popper") {
      noiseBurst(c, 0, 0.22, 6000, 0.7, 1.4, 700);   // smäll
      tone(c, 220, 0, 0.18, { type: "triangle", vol: 0.7 });
      for (let i = 0; i < 14; i++) tone(c, 1800 + Math.random() * 2600, 0.12 + Math.random() * 0.7, 0.18, { vol: 0.16 }); // konfettiregn
    } else if (kind === "sparkle") {
      for (let i = 0; i < 16; i++) tone(c, 1500 + Math.random() * 3000, i * 0.07 + Math.random() * 0.04, 0.5, { vol: 0.22, harm: 1 });
      tone(c, C6, 0.9, 1.2, { vol: 0.35, harm: 1 });
    } else if (kind === "marimba") {
      [C5, E5, G5, C6, G5, C6, E6].forEach((f, i) => tone(c, f, i * 0.09, i === 6 ? 1.0 : 0.35, { vol: 0.8, harm: 1, lp: 4000 }));
    } else if (kind === "glock") {
      [C6, E6, G6, C6 * 2].forEach((f, i) => tone(c, f, i * 0.11, 1.3, { vol: 0.45, harm: 1 }));
      tone(c, C6, 0.5, 1.6, { vol: 0.3, harm: 1 });
    } else if (kind === "brass") {
      const hit = (fs: number[], at: number, len: number) => fs.forEach((f) => tone(c, f, at, len, { type: "sawtooth", vol: 0.28, lp: 2200 }));
      hit([G5 / 2, C5], 0, 0.16); hit([G5 / 2, C5], 0.18, 0.16); hit([G5 / 2, C5], 0.36, 0.16);
      hit([C5, E5, G5], 0.56, 0.9);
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

function audio(): AudioContext {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/**
 * Låser upp ljudet. iOS tillåter bara Web Audio som startats i ett tryck, så
 * intervalltimern anropar den här från Start-knappen; senare signaler (som
 * spelas från en timer, inte ett tryck) fungerar sedan.
 */
export function unlockAudio() {
  try {
    const c = audio();
    const src = c.createBufferSource(); src.buffer = c.createBuffer(1, 1, c.sampleRate);
    src.connect(c.destination); src.start();
  } catch { /* ljud ej tillgängligt */ }
}

export type Cue = "tick" | "work" | "rest" | "done";

/**
 * Korta, tydliga signaler för intervalltimern. De spelas alltid, oberoende av
 * firandeljudet i Inställningar: utan dem går det inte att träna utan att titta.
 */
export function playCue(cue: Cue) {
  try {
    const c = audio();
    const beep = (f: number, at: number, len: number, vol = 0.6) => tone(c, f, at, len, { type: "square", vol, lp: 3500 });
    if (cue === "tick") beep(880, 0, 0.12, 0.35);
    else if (cue === "work") { beep(1320, 0, 0.18); beep(1320, 0.22, 0.45); }    // två höga: kör!
    else if (cue === "rest") { beep(660, 0, 0.25); beep(440, 0.3, 0.5); }         // fallande: vila
    else { [C5, E5, G5, C6].forEach((f, i) => tone(c, f, i * 0.14, i === 3 ? 1.1 : 0.3, { vol: 0.7, harm: 1, lp: 4000 })); }
  } catch { /* ljud ej tillgängligt */ }
}

/** Anropas när en dag precis blev klarad. */
export function celebrate(color: string) {
  const p = getPrefs();
  if (p.confetti) confetti([color, "#f2b705", "#e5484d", "#3b82f6", "#8b5cf6", "#22c55e"]);
  playSound(p.sound);
}
