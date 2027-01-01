import { describe, expect, it } from "vitest";
import { ballisticAirTime, jumpClipTime, locomotionWeights, strideRate, BLEND_RUN_SPEED, BLEND_WALK_SPEED } from "./locomotionBlend";
import { GRAVITY, JUMP_SPEED, RUN_SPEED, SPRINT_SPEED, WALK_SPEED, CROUCH_SPEED } from "@/player/playerMovement";

const sum = (w: ReturnType<typeof locomotionWeights>) => w.idle + w.walk + w.run + w.crouchIdle + w.crouchWalk;

describe("locomotion blend weights", () => {
  it("always sums to one", () => {
    for (const speed of [0, 0.1, 0.5, 1, WALK_SPEED, 2.5, RUN_SPEED, SPRINT_SPEED, 12]) {
      for (const crouch of [0, 0.3, 1]) expect(sum(locomotionWeights(speed, crouch))).toBeCloseTo(1, 6);
    }
  });

  it("is pure idle at rest and pure walk at walking speed", () => {
    expect(locomotionWeights(0, 0).idle).toBe(1);
    const w = locomotionWeights(WALK_SPEED, 0);
    expect(w.walk).toBeCloseTo(1, 6);
    expect(w.run).toBe(0);
  });

  it("is pure run at and above the game's run speed", () => {
    expect(RUN_SPEED).toBeGreaterThanOrEqual(BLEND_RUN_SPEED);
    expect(locomotionWeights(RUN_SPEED, 0).run).toBeCloseTo(1, 6);
    expect(locomotionWeights(SPRINT_SPEED, 0).run).toBeCloseTo(1, 6);
  });

  it("blends walk into run between the two gait speeds", () => {
    const mid = locomotionWeights((BLEND_WALK_SPEED + BLEND_RUN_SPEED) / 2, 0);
    expect(mid.walk).toBeGreaterThan(0.3);
    expect(mid.run).toBeGreaterThan(0.3);
  });

  it("without a run clip the walk carries every speed", () => {
    const w = locomotionWeights(RUN_SPEED, 0, false);
    expect(w.run).toBe(0);
    expect(w.walk).toBeCloseTo(1, 6);
  });

  it("crouching moves the weight to the crouch clips", () => {
    expect(locomotionWeights(0, 1).crouchIdle).toBe(1);
    expect(locomotionWeights(CROUCH_SPEED, 1).crouchWalk).toBeCloseTo(1, 6);
    const half = locomotionWeights(CROUCH_SPEED, 0.5);
    expect(half.crouchWalk).toBeCloseTo(0.5, 6);
    expect(half.walk).toBeCloseTo(0.5, 6);
  });
});

describe("stride-matched playback rate", () => {
  it("is speed over captured speed, clamped", () => {
    expect(strideRate(2.7, 2.7)).toBe(1);
    expect(strideRate(5.4, 2.7)).toBe(2);
    expect(strideRate(100, 2.7)).toBe(2.2);
    expect(strideRate(0, 2.7)).toBe(0.6);
    expect(strideRate(1, 0)).toBe(1);
  });

  it("keeps the crouch walk within its 2x limit at the game's crouch speed", () => {
    expect(CROUCH_SPEED / 0.557).toBeLessThanOrEqual(2);
  });
});

describe("jump clip time warp", () => {
  const clip = { takeoff: 0.35, land: 0.692, duration: 1.233 };
  const air = ballisticAirTime(JUMP_SPEED, GRAVITY);

  it("matches the game's ballistic air time", () => {
    expect(air).toBeCloseTo(0.6, 6);
  });

  it("starts just before take-off and reaches the landing mark at touchdown", () => {
    expect(jumpClipTime("air", 0, clip, air)).toBeCloseTo(clip.takeoff - 0.08, 6);
    expect(jumpClipTime("air", 0.08, clip, air)).toBeCloseTo(clip.takeoff, 6);
    expect(jumpClipTime("air", air, clip, air)).toBeCloseTo(clip.land, 6);
    // A longer fall holds the landing pose rather than running past it.
    expect(jumpClipTime("air", 3, clip, air)).toBeCloseTo(clip.land, 6);
  });

  it("is monotonic through the flight", () => {
    let last = -1;
    for (let t = 0; t <= air; t += 0.01) {
      const v = jumpClipTime("air", t, clip, air);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
  });

  it("plays the recovery in real time after landing and stops at the end", () => {
    expect(jumpClipTime("landed", 0.2, clip, air)).toBeCloseTo(clip.land + 0.2, 6);
    expect(jumpClipTime("landed", 5, clip, air)).toBe(clip.duration);
  });
});
