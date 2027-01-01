import type { AudioMix } from "./audioMix";

/**
 * Procedural sound with the Web Audio API: no audio files, so nothing to
 * license. Created lazily on the first user gesture (browser autoplay
 * policy) by `ensureStarted`.
 *
 *   engine:  2 detuned sawtooth oscillators + square sub-octave → low-pass
 *   tyres:   white noise → band-pass 1.6 kHz
 *   wind:    pink-ish noise → low-pass (opens with speed)
 *   rain:    white noise → high-pass 1.2 kHz
 *   city:    brown noise → low-pass 420 Hz (distant city bed)
 *   traffic: sawtooth hum → low-pass, gain by distance to the nearest car
 *   steps:   short filtered noise bursts scheduled at the step rate
 *   horns:   two detuned square waves a major third apart (≈ 415 / 523 Hz,
 *            the usual dual-tone car horn) → band-pass; one-shot for
 *            traffic, sustained while the player holds H
 */
export const audioRuntime = {
  state: "idle" as "idle" | "running" | "suspended" | "unsupported",
  master: 0,
  engineGain: 0,
  steps: 0,
  /** Horns played (traffic one-shots + player presses). */
  horns: 0,
};

type Ctx = AudioContext;

function noiseBuffer(ctx: Ctx, kind: "white" | "pink" | "brown", seconds = 2): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, last = 0;
  for (let i = 0; i < data.length; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === "white") data[i] = w;
    else if (kind === "pink") {
      b0 = 0.997 * b0 + w * 0.029591; b1 = 0.985 * b1 + w * 0.032534; b2 = 0.95 * b2 + w * 0.048056;
      data[i] = (b0 + b1 + b2 + w * 0.1848) * 0.6;
    } else {
      last = (last + 0.02 * w) / 1.02;
      data[i] = last * 3.5;
    }
  }
  return buf;
}

class Graph {
  readonly ctx: Ctx;
  readonly master: GainNode;
  private engineOsc: OscillatorNode[] = [];
  private engineFilter: BiquadFilterNode;
  private engineGain: GainNode;
  private tyreGain: GainNode;
  private windFilter: BiquadFilterNode;
  private windGain: GainNode;
  private rainGain: GainNode;
  private cityGain: GainNode;
  private trafficOsc: OscillatorNode;
  private trafficGain: GainNode;
  private white: AudioBuffer;
  private stepPhase = 0;
  private playerHorn: GainNode | null = null;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.white = noiseBuffer(ctx, "white");

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = "lowpass";
    this.engineFilter.Q.value = 2.5;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter.connect(this.engineGain).connect(this.master);
    for (const [type, detune, level] of [["sawtooth", -6, 0.5], ["sawtooth", 7, 0.5], ["square", -1200, 0.35]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = level;
      o.connect(g).connect(this.engineFilter);
      o.start();
      this.engineOsc.push(o);
    }

    this.tyreGain = this.loop(this.white, "bandpass", 1600, 1.2);
    const wind = this.loopWithFilter(noiseBuffer(ctx, "pink"), "lowpass", 500, 0.7);
    this.windFilter = wind.filter;
    this.windGain = wind.gain;
    this.rainGain = this.loop(this.white, "highpass", 1200, 0.5);
    this.cityGain = this.loop(noiseBuffer(ctx, "brown", 4), "lowpass", 420, 0.5);

    this.trafficOsc = ctx.createOscillator();
    this.trafficOsc.type = "sawtooth";
    const tf = ctx.createBiquadFilter();
    tf.type = "lowpass";
    tf.frequency.value = 260;
    this.trafficGain = ctx.createGain();
    this.trafficGain.gain.value = 0;
    this.trafficOsc.connect(tf).connect(this.trafficGain).connect(this.master);
    this.trafficOsc.start();
  }

  private loopWithFilter(buf: AudioBuffer, type: BiquadFilterType, freq: number, q: number) {
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    // Random start offsets so the loops never phase-align.
    src.start(0, Math.random() * buf.duration);
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.master);
    return { filter, gain };
  }

  private loop(buf: AudioBuffer, type: BiquadFilterType, freq: number, q: number): GainNode {
    return this.loopWithFilter(buf, type, freq, q).gain;
  }

  private step(time: number, strength: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.white;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 180 + Math.random() * 120;
    f.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, time);
    g.gain.linearRampToValueAtTime(0.35 * strength, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
    src.connect(f).connect(g).connect(this.master);
    src.start(time, Math.random() * 1.5, 0.14);
    audioRuntime.steps++;
  }

  /** Dual-tone horn voice into `out`; returns the oscillators to stop later. */
  private hornVoice(out: GainNode, pitch = 1): OscillatorNode[] {
    const band = this.ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 900;
    band.Q.value = 0.7;
    band.connect(out);
    return [415, 523].map((f) => {
      const o = this.ctx.createOscillator();
      o.type = "square";
      o.frequency.value = f * pitch;
      o.connect(band);
      o.start();
      return o;
    });
  }

  /** A short double beep from a traffic car, already distance-attenuated. */
  trafficHorn(gain: number): void {
    const t = this.ctx.currentTime;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    // beep (0.22 s), gap, beep (0.35 s)
    g.gain.linearRampToValueAtTime(gain, t + 0.02);
    g.gain.setValueAtTime(gain, t + 0.22);
    g.gain.linearRampToValueAtTime(0, t + 0.25);
    g.gain.setValueAtTime(0, t + 0.36);
    g.gain.linearRampToValueAtTime(gain, t + 0.38);
    g.gain.setValueAtTime(gain, t + 0.7);
    g.gain.linearRampToValueAtTime(0, t + 0.75);
    g.connect(this.master);
    // Slight per-car pitch variety.
    const oscs = this.hornVoice(g, 0.92 + Math.random() * 0.16);
    for (const o of oscs) o.stop(t + 0.8);
    oscs[0].onended = () => g.disconnect();
    audioRuntime.horns++;
  }

  /** The player's horn: on while H is held. */
  setPlayerHorn(on: boolean): void {
    const t = this.ctx.currentTime;
    if (!this.playerHorn) {
      this.playerHorn = this.ctx.createGain();
      this.playerHorn.gain.value = 0;
      this.playerHorn.connect(this.master);
      this.hornVoice(this.playerHorn);
    }
    this.playerHorn.gain.setTargetAtTime(on ? 0.32 : 0, t, on ? 0.01 : 0.03);
    if (on) audioRuntime.horns++;
  }

  apply(mix: AudioMix, master: number, dt: number): void {
    const t = this.ctx.currentTime;
    const k = 0.06; // smoothing time constant, s
    this.master.gain.setTargetAtTime(master, t, 0.1);
    for (const o of this.engineOsc) o.frequency.setTargetAtTime(Math.max(20, mix.engineFreq), t, 0.04);
    this.engineFilter.frequency.setTargetAtTime(mix.engineCutoff, t, k);
    this.engineGain.gain.setTargetAtTime(mix.engineGain, t, k);
    this.tyreGain.gain.setTargetAtTime(mix.tyreGain, t, k);
    this.windGain.gain.setTargetAtTime(mix.windGain, t, 0.3);
    this.windFilter.frequency.setTargetAtTime(mix.windCutoff, t, 0.3);
    this.rainGain.gain.setTargetAtTime(mix.rainGain, t, 0.5);
    this.cityGain.gain.setTargetAtTime(mix.cityGain, t, 0.5);
    this.trafficGain.gain.setTargetAtTime(mix.trafficGain, t, 0.15);
    this.trafficOsc.frequency.setTargetAtTime(mix.trafficFreq, t, 0.2);
    if (mix.stepRate > 0) {
      this.stepPhase += mix.stepRate * dt;
      if (this.stepPhase >= 1) {
        this.stepPhase -= Math.floor(this.stepPhase);
        this.step(t + 0.01, Math.min(1, 0.5 + mix.stepRate * 0.12));
      }
    } else {
      this.stepPhase = 0.6;
    }
    audioRuntime.master = master;
    audioRuntime.engineGain = mix.engineGain;
  }
}

let graph: Graph | null = null;

/** Create (or resume) the audio graph. Call from a user-gesture handler. */
export function ensureStarted(): void {
  if (typeof window === "undefined") return;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) {
    audioRuntime.state = "unsupported";
    return;
  }
  if (!graph) graph = new Graph(new Ctor());
  if (graph.ctx.state === "suspended") void graph.ctx.resume();
  audioRuntime.state = graph.ctx.state === "running" ? "running" : "suspended";
}

export function applyMix(mix: AudioMix, master: number, dt: number): void {
  if (!graph) return;
  audioRuntime.state = graph.ctx.state === "running" ? "running" : "suspended";
  graph.apply(mix, master, dt);
}

/** Distance falloff for a horn heard `distance` metres away (0 beyond 70 m). */
export function hornGain(distance: number): number {
  const k = Math.max(0, 1 - distance / 70);
  return 0.4 * k * k;
}

export function playTrafficHorn(distance: number): void {
  const g = hornGain(distance);
  if (graph && g > 0.005) graph.trafficHorn(g);
}

export function setPlayerHorn(on: boolean): void {
  graph?.setPlayerHorn(on);
}

export function stopAudio(): void {
  if (!graph) return;
  void graph.ctx.close();
  graph = null;
  audioRuntime.state = "idle";
}
