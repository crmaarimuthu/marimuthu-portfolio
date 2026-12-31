import { describe, expect, it } from "vitest";
import { RegionStreamer } from "./streaming";

describe("RegionStreamer", () => {
  const regions = [{ id: "home", x: 0, z: 100, loadRadius: 40, unloadRadius: 55 }];

  it("loads inside the load radius and unloads only past the unload radius", () => {
    const s = new RegionStreamer(regions);
    expect(s.update(0, 0)).toEqual({ loaded: [], unloaded: [] });
    expect(s.update(0, 61).loaded).toEqual(["home"]);
    expect(s.isActive("home")).toBe(true);
    // Between the radii: stays loaded (hysteresis), no events.
    expect(s.update(0, 50)).toEqual({ loaded: [], unloaded: [] });
    expect(s.isActive("home")).toBe(true);
    expect(s.update(0, 44).unloaded).toEqual(["home"]);
  });

  it("does not thrash when the player jitters on the load boundary", () => {
    const s = new RegionStreamer(regions);
    let events = 0;
    for (let i = 0; i < 200; i++) {
      const r = s.update(0, 100 - 40 + (i % 2 === 0 ? 0.5 : -0.5));
      events += r.loaded.length + r.unloaded.length;
    }
    expect(events).toBe(1);
  });

  it("rejects regions without hysteresis", () => {
    expect(() => new RegionStreamer([{ id: "x", x: 0, z: 0, loadRadius: 10, unloadRadius: 10 }])).toThrow();
  });
});
