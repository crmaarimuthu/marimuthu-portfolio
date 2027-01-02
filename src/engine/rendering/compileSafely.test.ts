import { describe, expect, it } from "vitest";
import { waitForPrograms, type ProgramState } from "./compileSafely";

function manual() {
  const queue: (() => void)[] = [];
  return { schedule: (f: () => void) => queue.push(f), tick: () => queue.splice(0).forEach((f) => f()), size: () => queue.length };
}

async function settled(p: Promise<void>): Promise<boolean> {
  let done = false;
  void p.then(() => { done = true; });
  await Promise.resolve();
  await Promise.resolve();
  return done;
}

describe("waitForPrograms", () => {
  it("settles once every program is ready", async () => {
    const states = new Map<string, ProgramState>([["a", "pending"], ["b", "ready"]]);
    const clock = manual();
    const w = waitForPrograms(new Set(states.keys()), (m) => states.get(m)!, clock.schedule);
    expect(await settled(w.promise)).toBe(false);
    states.set("a", "ready");
    clock.tick();
    expect(await settled(w.promise)).toBe(true);
  });

  it("counts a disposed material as done instead of throwing (regression: isReady of undefined)", async () => {
    const clock = manual();
    let disposed = false;
    const w = waitForPrograms(new Set(["interior"]), () => {
      // three's own poll did currentProgram.isReady() here and threw.
      if (disposed) throw new TypeError("Cannot read properties of undefined (reading 'isReady')");
      return "pending";
    }, clock.schedule);
    disposed = true;
    expect(() => clock.tick()).not.toThrow();
    expect(await settled(w.promise)).toBe(true);
  });

  it("treats a missing program as gone", async () => {
    const w = waitForPrograms(new Set(["m"]), () => "gone", () => undefined);
    expect(await settled(w.promise)).toBe(true);
  });

  it("stops polling and settles on cancel", async () => {
    const clock = manual();
    const w = waitForPrograms(new Set(["m"]), () => "pending", clock.schedule);
    w.cancel();
    expect(await settled(w.promise)).toBe(true);
    clock.tick();
    expect(clock.size()).toBe(0);
  });
});
