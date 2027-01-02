/**
 * Advances a looping path phase and keeps it in [0, 1).
 *
 * JavaScript's `%` keeps the sign of the dividend, so `(t - 0.01) % 1` is
 * negative for a packet that runs backwards, and `Curve.getPointAt` with a
 * negative `u` indexes past the control points and throws
 * (`Cannot read properties of undefined (reading 'distanceToSquared')`).
 */
export function advancePhase(phase: number, step: number): number {
  const next = (phase + step) % 1;
  const wrapped = next < 0 ? next + 1 : next;
  return wrapped >= 1 ? 0 : wrapped;
}
