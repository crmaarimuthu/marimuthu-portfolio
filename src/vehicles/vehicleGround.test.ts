import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { vehicleGroundPose } from "./vehicleGround";
import { PLATEAU_HALF_X, terrainHeight } from "@/world/terrain/terrain";
import { CITY_BOUNDS } from "@/world/city/cityLayout";

describe("vehicleGroundPose", () => {
  it("is flat at y = 0 on the city plateau", () => {
    const p = vehicleGroundPose(8, -9, Math.PI / 2, 1.4, 0.8);
    expect(p.y).toBeCloseTo(0, 9);
    expect(p.pitch).toBeCloseTo(0, 9);
    expect(p.roll).toBeCloseTo(0, 9);
  });

  it("lifts the body where the hills have risen inside the drivable bound", () => {
    // Regression: at the east city bound the ground is above 0 and the
    // vehicle, drawn at y = 0, was buried in the hillside.
    const x = CITY_BOUNDS.maxX - 1, z = 0;
    expect(x).toBeGreaterThan(PLATEAU_HALF_X);
    expect(terrainHeight(x, z)).toBeGreaterThan(0.05);
    expect(vehicleGroundPose(x, z, 0, 1.4, 0.8).y).toBeGreaterThan(0.05);
  });

  it("pitches the nose up a slope and rolls toward the low side", () => {
    const slope = (x: number) => 0.1 * x;
    // Heading π/2: forward is +X, uphill.
    const up = vehicleGroundPose(0, 0, Math.PI / 2, 1.4, 0.8, (x) => slope(x));
    expect(up.pitch).toBeCloseTo(-Math.atan(0.1), 9);
    expect(up.roll).toBeCloseTo(0, 9);
    // Heading 0: forward is +Z and left (+X local) is world +X, the high side.
    const side = vehicleGroundPose(0, 0, 0, 1.4, 0.8, (x) => slope(x));
    expect(side.pitch).toBeCloseTo(0, 9);
    expect(side.roll).toBeCloseTo(Math.atan(0.1), 9);
  });

  it("matches three.js rotation conventions (YXZ group): the nose really goes up", () => {
    const pose = vehicleGroundPose(0, 0, Math.PI / 2, 1.4, 0.8, (x) => 0.2 * x);
    const g = new THREE.Object3D();
    g.rotation.order = "YXZ";
    g.rotation.set(pose.pitch, Math.PI / 2, pose.roll);
    const nose = new THREE.Vector3(0, 0, 1).applyEuler(g.rotation);
    expect(nose.x).toBeGreaterThan(0.9); // still facing +X
    expect(nose.y).toBeCloseTo(Math.sin(Math.atan(0.2)), 6); // climbing the 20 % slope
  });
});
