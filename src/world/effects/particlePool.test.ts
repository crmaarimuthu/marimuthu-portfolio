import { describe, expect, it } from "vitest";
import { PARTICLE_KIND, ParticlePool } from "./particlePool";

const p = { x: 0, y: 0, z: 0, vx: 0, vy: 1, vz: 0, life: 2, size: 0.5, kind: PARTICLE_KIND.dust };

describe("ParticlePool", () => {
  it("starts empty and counts particles alive by birth time and life", () => {
    const pool = new ParticlePool(8);
    expect(pool.aliveAt(0)).toBe(0);
    pool.emit(p, 1);
    pool.emit({ ...p, life: 0.5 }, 1);
    expect(pool.aliveAt(1.2)).toBe(2);
    expect(pool.aliveAt(2)).toBe(1);
    expect(pool.aliveAt(3.5)).toBe(0);
  });

  it("wraps as a ring and never exceeds capacity", () => {
    const pool = new ParticlePool(4);
    for (let i = 0; i < 10; i++) pool.emit(p, 0);
    expect(pool.cursor).toBe(10 % 4);
    expect(pool.aliveAt(0.1)).toBe(4);
    expect(pool.emitted).toBe(10);
  });

  it("uploads only the written slots", () => {
    const pool = new ParticlePool(16);
    pool.emit(p, 0);
    pool.emit(p, 0);
    pool.flush();
    const meta = pool.geometry.getAttribute("aMeta") as unknown as { updateRanges: { start: number; count: number }[] };
    expect(meta.updateRanges).toEqual([{ start: 0, count: 8 }]);
  });
});
