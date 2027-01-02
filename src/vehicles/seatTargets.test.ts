import { describe, expect, it } from "vitest";
import { DEFAULT_HOOD_CAMERA, VEHICLE_ANCHORS, hoodCamera, seatTargets, steeringWheelRotation, type CarAnchors } from "./seatTargets";
import { VEHICLE_MODELS, type VehicleModelId } from "./vehicleConfig";

const ids = Object.keys(VEHICLE_MODELS) as VehicleModelId[];
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe("vehicle anchors", () => {
  it("exist for every vehicle model", () => {
    for (const id of ids) expect(VEHICLE_ANCHORS[id], id).toBeDefined();
  });

  it("put the seat inside the vehicle and the mount point outside it, on the driver's side", () => {
    for (const id of ids) {
      const a = VEHICLE_ANCHORS[id];
      const half = VEHICLE_MODELS[id].length / 2;
      expect(Math.abs(a.hip[2]), id).toBeLessThan(half);
      expect(a.hip[1], id).toBeGreaterThan(0.3);
      expect(a.mount[0], id).toBeGreaterThan(a.hip[0] + 0.5);
    }
  });

  it("reaches: hands and feet within an adult's arm and leg span of the hip", () => {
    for (const id of ids) {
      const t = seatTargets(VEHICLE_ANCHORS[id], 0);
      for (const h of [t.handL, t.handR]) expect(dist(h, t.hip), id).toBeLessThan(0.95);
      for (const f of [t.footL, t.footR]) expect(dist(f, t.hip), id).toBeLessThan(1.0);
      // Feet below the hips, hands in front of them.
      expect(t.footL[1], id).toBeLessThan(t.hip[1]);
      expect(t.handL[2], id).toBeGreaterThan(t.hip[2]);
    }
  });

  it("left hand is on the left (+X) of the right hand", () => {
    for (const id of ids) {
      const t = seatTargets(VEHICLE_ANCHORS[id], 0);
      expect(t.handL[0], id).toBeGreaterThan(t.handR[0]);
    }
  });
});

describe("seatTargets steering", () => {
  const car = VEHICLE_ANCHORS.taxi as CarAnchors;
  it("keeps both hands on the rim as the wheel turns", () => {
    for (const steer of [-0.5, 0, 0.3, 0.6]) {
      const t = seatTargets(car, steer);
      for (const h of [t.handL, t.handR]) {
        const d = dist(h, car.steering);
        expect(d).toBeGreaterThan(car.steeringRadius * 0.75);
        expect(d).toBeLessThan(car.steeringRadius * 1.1);
      }
    }
  });

  it("a right turn moves the left hand up and over to the right (clockwise)", () => {
    const a = seatTargets(car, 0), b = seatTargets(car, 0.3);
    expect(b.handL[0]).toBeLessThan(a.handL[0]);
    expect(b.handL[1]).toBeGreaterThan(a.handL[1]);
  });

  it("limits the wheel rotation", () => {
    expect(steeringWheelRotation(5)).toBe(2);
    expect(steeringWheelRotation(-5)).toBe(-2);
  });

  it("a right turn brings a motorcycle's left grip forward", () => {
    const bike = VEHICLE_ANCHORS.motorcycle;
    expect(seatTargets(bike, 0.3).handL[2]).toBeGreaterThan(seatTargets(bike, 0).handL[2]);
    expect(seatTargets(bike, 0.3).handR[2]).toBeLessThan(seatTargets(bike, 0).handR[2]);
  });
});

describe("hood camera", () => {
  const cars = (Object.keys(VEHICLE_ANCHORS) as VehicleModelId[]).filter((m) => VEHICLE_ANCHORS[m].kind === "car");

  it("is measured for every car model", () => {
    for (const m of cars) expect((VEHICLE_ANCHORS[m] as CarAnchors).hood, m).toBeDefined();
  });

  it("puts the lens ahead of the steering wheel, above the bonnet, inside the body length", () => {
    for (const m of cars) {
      const a = VEHICLE_ANCHORS[m] as CarAnchors;
      const cam = hoodCamera(m);
      const halfLength = VEHICLE_MODELS[m].length / 2;
      expect(cam.forward, m).toBeGreaterThan(a.steering[2]);
      expect(cam.forward, m).toBeLessThan(halfLength + 0.2);
      if (a.hood!.bonnet) expect(cam.height - a.hood!.bonnet[1], m).toBeCloseTo(0.3, 6);
      // Eye level: above the wheel rim, below the roof.
      expect(cam.height, m).toBeGreaterThan(a.steering[1] + a.steeringRadius);
    }
  });

  it("is no longer the fixed rig that sat inside the SUV, police and delivery bodies", () => {
    for (const m of ["suv", "police", "delivery"] as const) {
      expect(hoodCamera(m)).not.toEqual(DEFAULT_HOOD_CAMERA);
      expect(hoodCamera(m).forward).toBeGreaterThan(0.7);
    }
  });

  it("falls back to the default rig for the motorcycle and unknown models", () => {
    expect(hoodCamera("motorcycle")).toEqual(DEFAULT_HOOD_CAMERA);
    expect(hoodCamera(null)).toEqual(DEFAULT_HOOD_CAMERA);
  });
});
