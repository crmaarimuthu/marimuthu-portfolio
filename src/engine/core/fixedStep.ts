/**
 * Fixed-timestep accumulator ("Fix Your Timestep"). Simulation runs at a
 * constant `step` regardless of display refresh rate; rendering then
 * interpolates between the last two simulated states with `alpha`.
 *
 * `maxSubSteps` caps catch-up work after a long frame (tab switch, GC
 * pause) so a slow device cannot enter a spiral of death; the excess time
 * is dropped rather than simulated.
 */
export class FixedStepper {
  private accumulator = 0;

  constructor(
    public readonly step = 1 / 120,
    private readonly maxSubSteps = 8,
  ) {}

  /**
   * Advances simulation time by `frameDt`, calling `simulate(step)` zero or
   * more times. Returns the interpolation factor in [0, 1).
   */
  advance(frameDt: number, simulate: (step: number) => void): number {
    if (!Number.isFinite(frameDt) || frameDt <= 0) return this.alpha();
    this.accumulator += Math.min(frameDt, this.step * this.maxSubSteps);
    let steps = 0;
    while (this.accumulator >= this.step && steps < this.maxSubSteps) {
      simulate(this.step);
      this.accumulator -= this.step;
      steps++;
    }
    if (steps >= this.maxSubSteps) this.accumulator = Math.min(this.accumulator, this.step);
    return this.alpha();
  }

  alpha(): number {
    return Math.min(1, Math.max(0, this.accumulator / this.step));
  }

  reset(): void {
    this.accumulator = 0;
  }
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Interpolates angles along the shortest arc. */
export function lerpAngle(a: number, b: number, t: number): number {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}
