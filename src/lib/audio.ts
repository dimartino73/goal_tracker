// Delad ljudmotor (Web Audio, inga ljudfiler) för firandet och intervalltimern.
// En AudioContext per sida. iOS kräver att den startas i ett tryck: se unlockAudio().

let ctx: AudioContext | undefined;
let comp: DynamicsCompressorNode | undefined;
let bus: GainNode | undefined;
let dry: GainNode | undefined;

export function audio(): AudioContext {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function master(c: AudioContext): DynamicsCompressorNode {
  if (comp) return comp;
  comp = c.createDynamicsCompressor();
  const m = c.createGain(); m.gain.value = 0.9;
  comp.connect(m).connect(c.destination);
  return comp;
}

/** Utgång för firandet: lätt eko för rumsklang och en kompressor så att allt blir högt men utan att klippa. */
export function out(c: AudioContext): GainNode {
  if (bus) return bus;
  const cp = master(c);
  const delay = c.createDelay(); delay.delayTime.value = 0.13;
  const fb = c.createGain(); fb.gain.value = 0.3;
  const wet = c.createGain(); wet.gain.value = 0.28;
  bus = c.createGain();
  bus.connect(cp);
  bus.connect(delay); delay.connect(fb).connect(delay); delay.connect(wet).connect(cp);
  return bus;
}

/** Torr utgång (utan eko) för timerns signaler, med egen volym (0–1). Pip ska vara korta och exakta. */
export function signalOut(c: AudioContext, volume: number): GainNode {
  if (!dry) { dry = c.createGain(); dry.connect(master(c)); }
  dry.gain.value = Math.max(0, Math.min(1, volume));
  return dry;
}

/**
 * Låser upp ljudet. iOS tillåter bara Web Audio som startats i ett tryck, så
 * timern anropar den här från Start/Fortsätt; senare schemalagda signaler fungerar sedan.
 */
export function unlockAudio() {
  try {
    const c = audio();
    const src = c.createBufferSource(); src.buffer = c.createBuffer(1, 1, c.sampleRate);
    src.connect(c.destination); src.start();
  } catch { /* ljud ej tillgängligt */ }
}

export function noiseBuf(c: AudioContext, secs: number): AudioBuffer {
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * secs), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

export interface ToneOpts { type?: OscillatorType; vol?: number; harm?: number; lp?: number; dest?: AudioNode }

/**
 * En ton med snabb attack och exponentiell utklingning; övertoner ger klang.
 * `at` är sekunder från nu (AudioContext-klockan), så tonen kan schemaläggas exakt.
 */
export function tone(c: AudioContext, f: number, at: number, len: number, o: ToneOpts = {}) {
  const t = c.currentTime + Math.max(0, at);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.vol ?? 0.5, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  let node: AudioNode = g;
  if (o.lp) { const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = o.lp; g.connect(lp); node = lp; }
  node.connect(o.dest ?? out(c));
  for (const [mult, amp] of [[1, 1], [o.harm ? 2 : 0, 0.4], [o.harm ? 3 : 0, 0.2]] as const) {
    if (!mult) continue;
    const osc = c.createOscillator(), og = c.createGain();
    osc.type = o.type ?? "sine"; osc.frequency.value = f * mult; og.gain.value = amp;
    osc.connect(og).connect(g); osc.start(t); osc.stop(t + len + 0.05);
  }
}

export function noiseBurst(c: AudioContext, at: number, len: number, freq: number, q: number, vol: number, sweepTo?: number) {
  const t = c.currentTime + at;
  const src = c.createBufferSource(); src.buffer = noiseBuf(c, len + 0.1);
  const f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + len);
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(f).connect(g).connect(out(c)); src.start(t); src.stop(t + len + 0.1);
}

export const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5, E6 = 1318.5, G6 = 1568;
