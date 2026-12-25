import { describe, expect, it } from "vitest";
import { advanceTrafficMotion, distanceToNextStop, signalAspect } from "./trafficFlow";

describe("trafficFlow", () => {
  it("keeps perpendicular traffic separated", () => {
    expect(signalAspect(0,"horizontal")).toBe("GREEN");
    expect(signalAspect(0,"vertical")).toBe("RED");
    expect(signalAspect(12,"horizontal")).toBe("AMBER");
    expect(signalAspect(14,"vertical")).toBe("GREEN");
  });
  it("stops at a red line and resumes on green", () => {
    let s = { distance: 0, speed: 6 };
    for(let i=0;i<100;i++) s=advanceTrafficMotion(s,.05,7,10-s.distance,true);
    expect(s.distance).toBeLessThanOrEqual(9.56);
    expect(s.speed).toBeCloseTo(0,0);
    for(let i=0;i<20;i++) s=advanceTrafficMotion(s,.05,7,999,false);
    expect(s.distance).toBeGreaterThan(9.56);
  });
  it("wraps stop offsets around a circular street loop", () => {
    expect(distanceToNextStop(103,[20,80],120)).toBe(37);
    expect(distanceToNextStop(0,[],120)).toBe(Infinity);
  });
  it("ignores invalid delta time", () => {
    const s={distance:2,speed:3};
    expect(advanceTrafficMotion(s,Infinity,8,10,true)).toEqual(s);
  });
});
