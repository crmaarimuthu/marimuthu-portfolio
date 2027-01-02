import { gpuQualityCeiling, type QualityLevel } from "@/config/quality";

const ORDER: QualityLevel[] = ["LOW", "MEDIUM", "HIGH", "ULTRA"];

export interface GovernorSample {
  /** Seconds since the last sample. */
  dt: number;
  /** Smoothed frame time (ms). */
  frameMs: number;
  /** Current dynamic-resolution scale (1 = native). */
  renderScale: number;
  /** Lowest scale dynamic resolution may use for this preset. */
  minScale: number;
  /** Frame-time target for this preset (ms). */
  targetMs: number;
  /**
   * True while timings are not representative: shader warm-up, a streamed
   * region compiling, a hidden tab. The governor neither counts slow nor
   * fast time while held.
   */
  held: boolean;
}

/**
 * Adaptive graphics tier (pure, unit-tested). Dynamic resolution handles
 * small changes; this steps the whole preset when resolution alone cannot:
 *
 * - Down one tier after `downAfterS` seconds at the minimum render scale
 *   and still slower than `slowMs` (22 FPS).
 * - Up one tier after `upAfterS` seconds at full resolution with frame time
 *   under 60% of the target, but never above `ceiling`.
 * - A tier that had to be left for being too slow is never re-entered in
 *   the same session (the ceiling drops below it), so it cannot oscillate.
 * - Every change starts a `settleS` hold: the new preset compiles shaders
 *   and re-allocates targets, and those frames are not representative.
 */
export class QualityGovernor {
  level: QualityLevel;
  ceiling: QualityLevel;
  private slowFor = 0;
  private fastFor = 0;
  private settle = 0;
  downgrades = 0;
  upgrades = 0;

  constructor(
    initial: QualityLevel,
    ceiling: QualityLevel,
    readonly opts = { downAfterS: 6, upAfterS: 20, slowMs: 45, settleS: 8 },
  ) {
    this.level = initial;
    this.ceiling = ORDER[Math.max(ORDER.indexOf(initial), ORDER.indexOf(ceiling))];
  }

  /** External level change (user pick or remount): adopt it and settle. */
  sync(level: QualityLevel): void {
    if (level === this.level) return;
    this.level = level;
    this.slowFor = this.fastFor = 0;
    this.settle = this.opts.settleS;
  }

  /** Returns the level to switch to, or null to stay. */
  update(s: GovernorSample): QualityLevel | null {
    if (!(s.dt > 0) || !Number.isFinite(s.frameMs)) return null;
    if (this.settle > 0) {
      this.settle -= s.dt;
      return null;
    }
    if (s.held) return null;
    const i = ORDER.indexOf(this.level);
    const atMinScale = s.renderScale <= s.minScale + 1e-3;
    if (atMinScale && s.frameMs > this.opts.slowMs) {
      this.slowFor += s.dt;
      this.fastFor = 0;
    } else if (s.renderScale >= 0.999 && s.frameMs < s.targetMs * 0.6) {
      this.fastFor += s.dt;
      this.slowFor = 0;
    } else {
      this.slowFor = 0;
      this.fastFor = 0;
    }
    if (this.slowFor >= this.opts.downAfterS && i > 0) {
      const next = ORDER[i - 1];
      // Never come back up into the tier that was too slow.
      this.ceiling = ORDER[Math.min(ORDER.indexOf(this.ceiling), i - 1)];
      this.downgrades++;
      this.sync(next);
      return next;
    }
    if (this.fastFor >= this.opts.upAfterS && i < ORDER.indexOf(this.ceiling)) {
      const next = ORDER[i + 1];
      this.upgrades++;
      this.sync(next);
      return next;
    }
    return null;
  }
}

/**
 * Highest tier the governor may climb to from an auto-detected start: one
 * above the detected tier (the detection is conservative on purpose), and
 * ULTRA only if detection already said HIGH or better.
 *
 * A GPU class with a measured ceiling (`gpuQualityCeiling`) caps the climb
 * too. Without it, LOW on an Intel UHD 620 had enough headroom after 30
 * minutes to step up to MEDIUM, which that GPU cannot sustain: two minutes
 * at 26–32 FPS (p95 117 ms) before it stepped back, and MEDIUM's textures,
 * programs and about 70 MB of heap kept for the rest of the session
 * (docs/testing/SUSTAINED_PERFORMANCE_REPORT.md).
 */
export function governorCeiling(detected: QualityLevel, gpuRenderer?: string | null): QualityLevel {
  const i = ORDER.indexOf(detected);
  const climb = Math.min(i + 1, ORDER.length - 1);
  const gpu = gpuQualityCeiling(gpuRenderer);
  // Never below the detected tier: the governor starts there.
  const cap = gpu ? Math.max(i, ORDER.indexOf(gpu)) : climb;
  return ORDER[Math.min(climb, cap)];
}

/** The unmasked GPU name of a WebGL context, or null when the browser hides it. */
export function contextRenderer(ctx: WebGLRenderingContext | WebGL2RenderingContext | null): string | null {
  try {
    const ext = ctx?.getExtension("WEBGL_debug_renderer_info");
    const value = ext ? ctx!.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}
