/**
 * World streaming primitives (pure, unit-tested).
 *
 * - RegionStreamer: a content region loads when the player comes within
 *   `loadRadius` and unloads beyond `unloadRadius` (> loadRadius), so
 *   standing on the boundary never thrashes load/unload.
 */
export interface StreamRegion {
  id: string;
  x: number;
  z: number;
  loadRadius: number;
  unloadRadius: number;
}

export class RegionStreamer {
  private readonly active = new Set<string>();
  constructor(readonly regions: StreamRegion[]) {
    for (const r of regions) {
      if (!(r.unloadRadius > r.loadRadius)) throw new Error(`region ${r.id}: unloadRadius must exceed loadRadius`);
    }
  }

  /** Update with the player position; returns ids that changed state. */
  update(x: number, z: number): { loaded: string[]; unloaded: string[] } {
    const loaded: string[] = [];
    const unloaded: string[] = [];
    for (const r of this.regions) {
      const d = Math.hypot(x - r.x, z - r.z);
      const on = this.active.has(r.id);
      if (!on && d <= r.loadRadius) {
        this.active.add(r.id);
        loaded.push(r.id);
      } else if (on && d > r.unloadRadius) {
        this.active.delete(r.id);
        unloaded.push(r.id);
      }
    }
    return { loaded, unloaded };
  }

  isActive(id: string): boolean {
    return this.active.has(id);
  }
}
