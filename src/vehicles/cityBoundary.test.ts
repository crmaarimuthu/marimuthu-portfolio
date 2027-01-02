import { describe, expect, it } from "vitest";
import { createVehicleState, stepVehicle } from "./vehiclePhysics";
import { bodyExtents, keepInsideBounds } from "./cityBoundary";
import { VEHICLE_MODELS, vehicleHalfWidth } from "./vehicleConfig";
import { CITY_BOUNDS } from "@/world/city/cityLayout";

const TRUCK = { halfWidth: vehicleHalfWidth("delivery"), halfLength: VEHICLE_MODELS.delivery.length / 2 };

describe("city boundary", () => {
  it("measures a body's world extents from its heading", () => {
    const north = bodyExtents(0, 1, 3);
    expect(north.x).toBeCloseTo(1);
    expect(north.z).toBeCloseTo(3);
    const west = bodyExtents(-Math.PI / 2, 1, 3);
    expect(west.x).toBeCloseTo(3);
    expect(west.z).toBeCloseTo(1);
  });

  it("leaves a vehicle well inside the bounds unchanged", () => {
    const s = { ...createVehicleState({ x: 0, z: 0, heading: 0 }), speed: 12 };
    expect(keepInsideBounds(s, CITY_BOUNDS, TRUCK.halfWidth, TRUCK.halfLength)).toBe(s);
  });

  it("keeps the whole body inside, not just the centre", () => {
    const s = { ...createVehicleState({ x: CITY_BOUNDS.minX - 1, z: 40, heading: -Math.PI / 2 }), speed: 15 };
    const out = keepInsideBounds(s, CITY_BOUNDS, TRUCK.halfWidth, TRUCK.halfLength);
    expect(out.x).toBeCloseTo(CITY_BOUNDS.minX + TRUCK.halfLength);
  });

  it("takes away the speed into the edge (regression: truck pinned at 17 m/s)", () => {
    // Drive the delivery truck west into the edge at full throttle for 5 s,
    // then let go: it must come to rest, not keep reporting speed.
    const spec = VEHICLE_MODELS.delivery.spec;
    let s = createVehicleState({ x: -145, z: 40, heading: -Math.PI / 2 });
    const h = 1 / 60;
    for (let i = 0; i < 300; i++) s = keepInsideBounds(stepVehicle(s, { throttle: 1, steer: 0, handbrake: false }, spec, h), CITY_BOUNDS, TRUCK.halfWidth, TRUCK.halfLength);
    expect(Math.abs(s.speed)).toBeLessThan(1.2);
    for (let i = 0; i < 120; i++) s = keepInsideBounds(stepVehicle(s, { throttle: 0, steer: 0, handbrake: false }, spec, h), CITY_BOUNDS, TRUCK.halfWidth, TRUCK.halfLength);
    expect(Math.abs(s.speed)).toBeLessThan(0.4);
    expect(s.x).toBeGreaterThanOrEqual(CITY_BOUNDS.minX + TRUCK.halfLength - 1e-9);
  });

  it("lets a vehicle slide along the edge (only the normal part is removed)", () => {
    // Heading north-west into the west edge: the northward part survives.
    const s = { ...createVehicleState({ x: CITY_BOUNDS.minX, z: 0, heading: -Math.PI / 4 }), speed: 10 };
    const out = keepInsideBounds(s, CITY_BOUNDS, TRUCK.halfWidth, TRUCK.halfLength);
    // World velocity = forward·speed + right·lateral, right = (−cos h, sin h).
    const vx = Math.sin(out.heading) * out.speed - Math.cos(out.heading) * out.lateral;
    const vz = Math.cos(out.heading) * out.speed + Math.sin(out.heading) * out.lateral;
    expect(vz).toBeGreaterThan(1);
    expect(vx).toBeGreaterThanOrEqual(-1e-6);
  });
});
