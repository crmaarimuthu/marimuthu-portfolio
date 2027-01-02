/**
 * Tiny typed pub/sub for discrete gameplay events (footsteps, landings,
 * collisions, doors). Systems such as audio and camera shake subscribe
 * without gameplay code importing them — keeps dependencies one-way.
 */
export interface WorldEventMap {
  "player-land": { impact: number };
  "player-jump": Record<string, never>;
  "footstep": { x: number; z: number; speed: number; surface: "road" | "grass" | "indoor" };
  "vehicle-impact": { x: number; z: number; speed: number };
  "vehicle-enter": { id: string };
  "vehicle-exit": { id: string };
  "door": { open: boolean; x: number; z: number };
  /** The player's horn (H while driving), pressed or released. */
  "horn": { active: boolean; x: number; z: number };
  /** An ambient traffic car honks (held up by the player). */
  "traffic-horn": { x: number; z: number };
}

type Handler<T> = (payload: T) => void;

class WorldEvents {
  private handlers = new Map<keyof WorldEventMap, Set<Handler<unknown>>>();

  on<K extends keyof WorldEventMap>(type: K, handler: Handler<WorldEventMap[K]>): () => void {
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set();
      this.handlers.set(type, set);
    }
    set.add(handler as Handler<unknown>);
    return () => set!.delete(handler as Handler<unknown>);
  }

  emit<K extends keyof WorldEventMap>(type: K, payload: WorldEventMap[K]): void {
    const set = this.handlers.get(type);
    if (!set) return;
    for (const h of set) {
      try {
        h(payload);
      } catch {
        // A failing listener (e.g. audio context closed) must never break gameplay.
      }
    }
  }
}

export const worldEvents = new WorldEvents();
