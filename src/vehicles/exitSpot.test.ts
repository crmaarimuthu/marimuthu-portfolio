import { describe, expect, it } from "vitest";
import { PLAYER_RADIUS } from "@/player/PlayerConfig";
import { isPointBlocked, setOrientedWall, type CollisionWall } from "@/world/office/collision";
import { CITY_BOUNDS } from "@/world/city/cityLayout";
import { VEHICLE_MODELS, vehicleHalfWidth, type VehicleModelId } from "./vehicleConfig";
import { VEHICLE_ANCHORS } from "./seatTargets";
import { exitCandidates, findExitSpot, type ExitBody } from "./exitSpot";

const MODELS = Object.keys(VEHICLE_MODELS) as VehicleModelId[];

function body(model: VehicleModelId, x: number, z: number, heading: number): ExitBody {
  return { x, z, heading, halfWidth: vehicleHalfWidth(model), halfLength: VEHICLE_MODELS[model].length / 2, mount: VEHICLE_ANCHORS[model].mount };
}

function wall(id: string, minX: number, maxX: number, minZ: number, maxZ: number): CollisionWall {
  return { id, active: true, bounds: { minX, maxX, minZ, maxZ } };
}

describe("exit spot", () => {
  it("uses the driver's door first on open ground", () => {
    for (const m of MODELS) {
      const b = body(m, 0, 0, 0.7);
      expect(findExitSpot(b, [], CITY_BOUNDS)).toEqual(exitCandidates(b)[0]);
    }
  });

  it("places every candidate outside the vehicle's own body, for every model", () => {
    // Regression: the fixed 3.4 m / 3.6 m end spots fell inside the 6.65 m
    // delivery truck, so they could never be used.
    for (const m of MODELS) {
      const b = body(m, 10, -20, 1.1);
      const own: CollisionWall = { id: "own", active: true, bounds: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 } };
      setOrientedWall(own, b.x, b.z, b.halfWidth, b.halfLength, b.heading);
      for (const p of exitCandidates(b)) expect(isPointBlocked(p, PLAYER_RADIUS, [own]), `${m} ${p.x},${p.z}`).toBe(false);
    }
  });

  it("finds a spot for the delivery truck nosed into the west city edge (regression)", () => {
    // Where the 20-cycle audit left the player stuck in the truck for four cycles.
    for (const x of [CITY_BOUNDS.minX, CITY_BOUNDS.minX + VEHICLE_MODELS.delivery.length / 2]) {
      const spot = findExitSpot(body("delivery", x, 40, -Math.PI / 2), [], CITY_BOUNDS);
      expect(spot).not.toBeNull();
      expect(spot!.x).toBeGreaterThanOrEqual(CITY_BOUNDS.minX + PLAYER_RADIUS);
    }
  });

  it("gets out behind a truck parked between two walls", () => {
    const b = body("delivery", 0, 0, 0);
    const walls = [wall("left", b.halfWidth + 0.1, b.halfWidth + 3, -20, 20), wall("right", -b.halfWidth - 3, -b.halfWidth - 0.1, -20, 20)];
    const spot = findExitSpot(b, walls, CITY_BOUNDS);
    expect(spot).not.toBeNull();
    expect(Math.abs(spot!.x)).toBeLessThan(0.01);
    expect(spot!.z).toBeLessThan(-b.halfLength);
  });

  it("reports null when the vehicle is boxed in on every side", () => {
    const b = body("sedan", 0, 0, 0);
    const walls = [
      wall("left", b.halfWidth + 0.1, 20, -20, 20), wall("right", -20, -b.halfWidth - 0.1, -20, 20),
      wall("front", -20, 20, b.halfLength + 0.1, 20), wall("back", -20, 20, -20, -b.halfLength - 0.1),
    ];
    expect(findExitSpot(b, walls, CITY_BOUNDS)).toBeNull();
  });
});
