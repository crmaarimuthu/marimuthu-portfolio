import { describe, expect, it } from "vitest";
import { computeMix, masterGain, type AudioInputs } from "./audioMix";

const base: AudioInputs = {
  driving: false, rpm: 900, idleRpm: 900, redlineRpm: 7000, throttle: 0, speed: 0, tireSlip: 0,
  rain: 0, wind: 0.3, nightFactor: 0, nearestTraffic: Infinity, nearestTrafficSpeed: 0,
  onFootSpeed: 0, grounded: true, indoors: false,
};

describe("audio mix", () => {
  it("engine is silent on foot and follows rpm and throttle when driving", () => {
    expect(computeMix(base).engineGain).toBe(0);
    const idle = computeMix({ ...base, driving: true });
    const rev = computeMix({ ...base, driving: true, rpm: 6000, throttle: 1 });
    expect(idle.engineFreq).toBeCloseTo(30);
    expect(rev.engineFreq).toBeCloseTo(200);
    expect(rev.engineGain).toBeGreaterThan(idle.engineGain);
    expect(rev.engineCutoff).toBeGreaterThan(idle.engineCutoff);
  });

  it("tyres squeal only with slip at speed", () => {
    expect(computeMix({ ...base, driving: true, tireSlip: 0.9, speed: 0.5 }).tyreGain).toBeLessThan(0.05);
    expect(computeMix({ ...base, driving: true, tireSlip: 0.9, speed: 15 }).tyreGain).toBeGreaterThan(0.3);
    expect(computeMix({ ...base, driving: true, tireSlip: 0.1, speed: 15 }).tyreGain).toBe(0);
  });

  it("rain, wind and city are muffled indoors; city is quieter at night", () => {
    const out = computeMix({ ...base, rain: 1 });
    const inside = computeMix({ ...base, rain: 1, indoors: true });
    expect(inside.rainGain).toBeLessThan(out.rainGain * 0.5);
    expect(inside.windGain).toBeLessThan(out.windGain);
    expect(computeMix({ ...base, nightFactor: 1 }).cityGain).toBeLessThan(out.cityGain);
  });

  it("passing traffic is louder close and fast, silent with no cars", () => {
    expect(computeMix(base).trafficGain).toBe(0);
    const near = computeMix({ ...base, nearestTraffic: 5, nearestTrafficSpeed: 10 });
    const far = computeMix({ ...base, nearestTraffic: 60, nearestTrafficSpeed: 10 });
    expect(near.trafficGain).toBeGreaterThan(far.trafficGain * 5);
  });

  it("footsteps follow walking speed and stop when airborne or driving", () => {
    expect(computeMix({ ...base, onFootSpeed: 1.5 }).stepRate).toBeCloseTo(1.5 / 0.7);
    expect(computeMix({ ...base, onFootSpeed: 5 }).stepRate).toBeGreaterThan(5);
    expect(computeMix({ ...base, onFootSpeed: 5, grounded: false }).stepRate).toBe(0);
    expect(computeMix({ ...base, onFootSpeed: 5, driving: true }).stepRate).toBe(0);
  });

  it("master gain honours mute and ducks while paused", () => {
    expect(masterGain(0.7, true, false)).toBe(0);
    expect(masterGain(0.7, false, false)).toBeCloseTo(0.7);
    expect(masterGain(0.7, false, true)).toBeCloseTo(0.14);
    expect(masterGain(5, false, false)).toBe(1);
  });
});
