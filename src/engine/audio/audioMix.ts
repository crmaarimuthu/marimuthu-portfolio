/**
 * Pure mapping from world state to procedural-audio parameters
 * (AudioEngine.ts). No WebAudio here, so it is unit-tested directly.
 * Gains are linear 0..1 before the master volume.
 */
export interface AudioInputs {
  driving: boolean;
  rpm: number;
  idleRpm: number;
  redlineRpm: number;
  throttle: number;
  speed: number; // m/s, player or vehicle
  tireSlip: number; // 0..1
  rain: number; // 0..1
  wind: number; // 0..1
  nightFactor: number; // 0..1
  /** Distance (m) to the nearest traffic car. */
  nearestTraffic: number;
  /** Speed of that car, m/s. */
  nearestTrafficSpeed: number;
  onFootSpeed: number;
  grounded: boolean;
  indoors: boolean;
}

export interface AudioMix {
  engineFreq: number;
  engineGain: number;
  engineCutoff: number;
  tyreGain: number;
  windGain: number;
  windCutoff: number;
  rainGain: number;
  cityGain: number;
  trafficGain: number;
  trafficFreq: number;
  /** Footsteps per second (0 = none). */
  stepRate: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

export function computeMix(i: AudioInputs): AudioMix {
  const rpmN = clamp01((i.rpm - i.idleRpm) / Math.max(1, i.redlineRpm - i.idleRpm));
  // A 4-stroke engine fires cylinders/2 times per revolution: 4 cylinders → 2 per rev.
  const engineFreq = i.driving ? Math.max(20, (i.rpm / 60) * 2) : 0;
  const engineGain = i.driving ? 0.16 + 0.22 * rpmN + 0.18 * clamp01(i.throttle) : 0;
  const engineCutoff = 380 + 2600 * clamp01(0.25 * rpmN + 0.75 * clamp01(i.throttle) * (0.4 + rpmN));
  const tyreGain = i.driving ? 0.45 * clamp01((i.tireSlip - 0.15) / 0.6) * clamp01(i.speed / 6) : 0;
  const windGain = (i.indoors ? 0.1 : 1) * (0.04 + 0.1 * clamp01(i.wind) + 0.35 * clamp01((i.speed - 8) / 30));
  const windCutoff = 300 + 1800 * clamp01(i.speed / 35);
  const rainGain = (i.indoors ? 0.25 : 1) * 0.38 * clamp01(i.rain);
  // City bed: quieter at night.
  const cityGain = (i.indoors ? 0.15 : 1) * (0.09 - 0.05 * clamp01(i.nightFactor));
  // Passing traffic: inverse-distance with a 4 m reference, faster = louder.
  const d = Math.max(4, i.nearestTraffic);
  const trafficGain = Number.isFinite(i.nearestTraffic) ? Math.min(0.3, (4 / d) * (0.08 + 0.02 * i.nearestTrafficSpeed)) * (i.indoors ? 0.2 : 1) : 0;
  const trafficFreq = 32 + i.nearestTrafficSpeed * 4.5;
  // Stride ≈ 0.75 m walking, longer when running.
  const stride = 0.7 + 0.06 * Math.max(0, i.onFootSpeed - 1.5);
  const stepRate = !i.driving && i.grounded && i.onFootSpeed > 0.4 ? i.onFootSpeed / stride : 0;
  return { engineFreq, engineGain, engineCutoff, tyreGain, windGain, windCutoff, rainGain, cityGain, trafficGain, trafficFreq, stepRate };
}

/** Effective master gain: settings volume, mute, and a duck while paused. */
export function masterGain(volume: number, muted: boolean, paused: boolean): number {
  if (muted) return 0;
  return clamp01(volume) * (paused ? 0.2 : 1);
}
