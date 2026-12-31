import { describe, expect, it } from "vitest";
import { QualityGovernor, governorCeiling } from "./qualityGovernor";

const base = { dt: 0.75, renderScale: 1, minScale: 0.6, targetMs: 1000 / 58, held: false };

function run(g: QualityGovernor, seconds: number, sample: Partial<typeof base> & { frameMs: number }) {
  const changes: string[] = [];
  for (let t = 0; t < seconds; t += base.dt) {
    const next = g.update({ ...base, ...sample });
    if (next) changes.push(next);
  }
  return changes;
}

describe("QualityGovernor", () => {
  it("steps down after sustained slowness at minimum render scale", () => {
    const g = new QualityGovernor("HIGH", "ULTRA");
    expect(run(g, 5, { frameMs: 60, renderScale: 0.6 })).toEqual([]);
    expect(run(g, 2, { frameMs: 60, renderScale: 0.6 })).toEqual(["MEDIUM"]);
    expect(g.level).toBe("MEDIUM");
  });

  it("does not step down while resolution can still drop", () => {
    const g = new QualityGovernor("HIGH", "ULTRA");
    expect(run(g, 30, { frameMs: 60, renderScale: 0.8 })).toEqual([]);
  });

  it("steps up after sustained headroom at full resolution, up to the ceiling", () => {
    const g = new QualityGovernor("LOW", "MEDIUM");
    expect(run(g, 19, { frameMs: 8 })).toEqual([]);
    expect(run(g, 2, { frameMs: 8 })).toEqual(["MEDIUM"]);
    // Settles, then would qualify again, but MEDIUM is the ceiling.
    expect(run(g, 60, { frameMs: 8 })).toEqual([]);
  });

  it("never re-enters a tier it had to leave (no oscillation)", () => {
    const g = new QualityGovernor("MEDIUM", "HIGH");
    expect(run(g, 21, { frameMs: 8 })).toEqual(["HIGH"]);
    expect(run(g, 8 + 7, { frameMs: 70, renderScale: 0.6 })).toEqual(["MEDIUM"]);
    expect(g.ceiling).toBe("MEDIUM");
    expect(run(g, 120, { frameMs: 8 })).toEqual([]);
  });

  it("ignores held samples (shader compile, streaming) and settles after a change", () => {
    const g = new QualityGovernor("HIGH", "ULTRA");
    expect(run(g, 30, { frameMs: 200, renderScale: 0.6, held: true })).toEqual([]);
    g.sync("MEDIUM");
    expect(run(g, 7.5, { frameMs: 200, renderScale: 0.6 })).toEqual([]);
  });

  it("resets the slow timer when a fast frame interrupts it", () => {
    const g = new QualityGovernor("HIGH", "ULTRA");
    run(g, 4.5, { frameMs: 60, renderScale: 0.6 });
    run(g, 0.75, { frameMs: 10, renderScale: 0.6 });
    expect(run(g, 4.5, { frameMs: 60, renderScale: 0.6 })).toEqual([]);
  });

  it("ceiling is one tier above detection", () => {
    expect(governorCeiling("LOW")).toBe("MEDIUM");
    expect(governorCeiling("HIGH")).toBe("ULTRA");
    expect(governorCeiling("ULTRA")).toBe("ULTRA");
  });
});
