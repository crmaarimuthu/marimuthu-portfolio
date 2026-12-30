import { beforeEach, describe, expect, it } from "vitest";
import { useGameStore } from "./useGameStore";

const initial = useGameStore.getState();
beforeEach(() => useGameStore.setState(initial, true));

describe("game store", () => {
  it("V toggles third ↔ first person on foot", () => {
    const s = useGameStore.getState;
    s().cycleCamera(false);
    expect(s().footCamera).toBe("first");
    s().cycleCamera(false);
    expect(s().footCamera).toBe("third");
  });

  it("V cycles chase → far → hood → chase in a vehicle, independent of the foot camera", () => {
    const s = useGameStore.getState;
    const seen = [s().vehicleCamera];
    for (let i = 0; i < 3; i++) { s().cycleCamera(true); seen.push(s().vehicleCamera); }
    expect(seen).toEqual(["chase", "far", "hood", "chase"]);
    expect(s().footCamera).toBe("third");
  });

  it("pause and map are mutually exclusive", () => {
    const s = useGameStore.getState;
    s().toggleMap();
    expect(s().mapOpen).toBe(true);
    s().togglePaused();
    expect(s().paused).toBe(true);
    expect(s().mapOpen).toBe(false);
    s().setMapOpen(true);
    expect(s().paused).toBe(false);
  });

  it("stores and clears a waypoint", () => {
    const s = useGameStore.getState;
    s().setWaypoint({ x: 10, z: -4, label: "Waypoint" });
    expect(s().waypoint).toEqual({ x: 10, z: -4, label: "Waypoint" });
    s().setWaypoint(null);
    expect(s().waypoint).toBeNull();
  });
});
