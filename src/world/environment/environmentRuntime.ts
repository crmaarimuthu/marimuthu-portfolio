/**
 * Per-frame environment values shared by rendering systems (lamps, water,
 * wet roads, audio). Written by WorldEnvironment each frame; reading it
 * never triggers React renders.
 */
export const environmentRuntime = {
  /** In-game time of day, 0..24. */
  hours: 13,
  /** 0 = full daylight, 1 = deep night (smooth across dusk/dawn). */
  nightFactor: 0,
  /** Normalized direction *toward* the sun (or moon at night). */
  sunDirection: { x: 0.4, y: 0.8, z: 0.3 },
  /** Surface wetness 0..1 (rises during rain, dries afterwards). */
  wetness: 0,
  /** Current rain intensity 0..1. */
  rain: 0,
  /** Fog density multiplier 0..1 from weather. */
  fog: 0,
  /** Wind strength 0..1 (vegetation sway, audio). */
  wind: 0.3,
  /** Cloud cover 0..1. */
  cloudCover: 0.25,
  /** Tone-mapping exposure (auto-adapted to scene brightness). */
  exposure: 1,
  /** Elapsed shader time (s). */
  time: 0,
  /**
   * 1 while the player is indoors and the light pool has no lights to
   * spare (LOW preset): the hemisphere light then stands in for the
   * ceiling fittings after dark. Set by Experience, smoothed by
   * WorldEnvironment.
   */
  interiorFill: 0,
  /** 0..1: how much night-time street light the preset cannot draw as lamp pools (LOW: 1). */
  streetFill: 0,
};
