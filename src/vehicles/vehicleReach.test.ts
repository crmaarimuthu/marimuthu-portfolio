import { describe, expect, it } from "vitest";
import { footprintDistance, pickEnterableVehicle, toVehicleLocal, VEHICLE_ENTER_REACH, type VehicleFootprint } from "./vehicleReach";

const truck: VehicleFootprint = { id: "delivery", x: 0, z: 0, heading: 0, halfWidth: 1.2, halfLength: 3.32 };

describe("toVehicleLocal", () => {
  it("matches the mount-point transform used for doors (x = left, z = forward)", () => {
    const h = 0.7, mx = 1.3, mz = -0.4;
    const c = Math.cos(h), s = Math.sin(h);
    const world = { x: 5 + mx * c + mz * s, z: -2 - mx * s + mz * c };
    const l = toVehicleLocal(world.x, world.z, { x: 5, z: -2, heading: h });
    expect(l.x).toBeCloseTo(mx, 9);
    expect(l.z).toBeCloseTo(mz, 9);
  });
});

describe("footprintDistance", () => {
  it("is 0 inside the body and the gap outside it", () => {
    expect(footprintDistance(0.5, 2, truck)).toBe(0);
    expect(footprintDistance(2.2, 0, truck)).toBeCloseTo(1.0, 9);
    expect(footprintDistance(0, -4.32, truck)).toBeCloseTo(1.0, 9);
    expect(footprintDistance(2.2, 4.32, truck)).toBeCloseTo(Math.SQRT2, 9);
  });

  it("follows the heading", () => {
    const turned = { ...truck, heading: Math.PI / 2 };
    // Turned 90°, the truck's length lies along world X.
    expect(footprintDistance(4.32, 0, turned)).toBeCloseTo(1.0, 9);
    expect(footprintDistance(0, 2.2, turned)).toBeCloseTo(1.0, 9);
  });
});

describe("pickEnterableVehicle", () => {
  it("reaches a long truck from its tailgate, further than 3.2 m from its centre", () => {
    const p = { x: 0, z: -4.6 };
    expect(Math.hypot(p.x, p.z)).toBeGreaterThan(3.2);
    expect(pickEnterableVehicle(p.x, p.z, [truck])?.id).toBe("delivery");
  });

  it("picks the car whose door the player stands at, not a bike with a nearer centre", () => {
    const car: VehicleFootprint = { id: "car", x: 0, z: 0, heading: Math.PI / 2, halfWidth: 0.95, halfLength: 2.18 };
    // The bike is parked side-on just past the car's left flank.
    const bike: VehicleFootprint = { id: "bike", x: 2, z: -3.1, heading: Math.PI / 2, halfWidth: 0.4, halfLength: 1.02 };
    // At the car's left flank (local +X is world −Z for heading π/2), 0.5 m off the body.
    const p = { x: 2, z: -1.45 };
    const centre = (v: VehicleFootprint) => Math.hypot(p.x - v.x, p.z - v.z);
    expect(centre(bike)).toBeLessThan(centre(car)); // the old centre-radius rule would pick the bike
    expect(footprintDistance(p.x, p.z, car)).toBeCloseTo(0.5, 6);
    expect(footprintDistance(p.x, p.z, bike)).toBeCloseTo(1.25, 6);
    expect(pickEnterableVehicle(p.x, p.z, [bike, car])?.id).toBe("car");
  });

  it("gives nothing beyond reach", () => {
    expect(pickEnterableVehicle(0, 3.32 + VEHICLE_ENTER_REACH + 0.01, [truck])).toBeNull();
    expect(pickEnterableVehicle(1.2 + VEHICLE_ENTER_REACH + 0.01, 0, [truck])).toBeNull();
    expect(pickEnterableVehicle(1.2 + VEHICLE_ENTER_REACH - 0.01, 0, [truck])?.id).toBe("delivery");
  });

  it("breaks a tie between two touching bodies by the nearer centre", () => {
    const a: VehicleFootprint = { id: "a", x: -1, z: 0, heading: 0, halfWidth: 1, halfLength: 1 };
    const b: VehicleFootprint = { id: "b", x: 1.5, z: 0, heading: 0, halfWidth: 1.5, halfLength: 3 };
    expect(pickEnterableVehicle(0, 0, [b, a])?.id).toBe("a");
  });
});
