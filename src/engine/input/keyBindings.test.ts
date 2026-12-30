import { describe, expect, it } from "vitest";
import {
  buildCodeLookup,
  cloneBindings,
  DEFAULT_KEY_BINDINGS,
  keyLabel,
  rebind,
  sanitizeBindings,
  type InputAction,
} from "./keyBindings";

const actions = Object.keys(DEFAULT_KEY_BINDINGS) as InputAction[];

describe("default bindings", () => {
  it("map the documented keys", () => {
    expect(DEFAULT_KEY_BINDINGS.forward).toContain("KeyW");
    expect(DEFAULT_KEY_BINDINGS.backward).toContain("KeyS");
    expect(DEFAULT_KEY_BINDINGS.left).toContain("KeyA");
    expect(DEFAULT_KEY_BINDINGS.right).toContain("KeyD");
    expect(DEFAULT_KEY_BINDINGS.sprint).toContain("ShiftLeft");
    expect(DEFAULT_KEY_BINDINGS.jump).toEqual(["Space"]);
    expect(DEFAULT_KEY_BINDINGS.crouch).toEqual(["KeyC"]);
    expect(DEFAULT_KEY_BINDINGS.interact).toEqual(["KeyE"]);
    expect(DEFAULT_KEY_BINDINGS.context).toEqual(["KeyF"]);
    expect(DEFAULT_KEY_BINDINGS.camera).toEqual(["KeyV"]);
    expect(DEFAULT_KEY_BINDINGS.map).toEqual(["KeyM"]);
    expect(DEFAULT_KEY_BINDINGS.pause).toContain("Escape");
  });

  it("never bind one physical key to two actions", () => {
    for (const [code, bound] of buildCodeLookup(DEFAULT_KEY_BINDINGS)) {
      expect(bound, code).toHaveLength(1);
    }
  });
});

describe("rebind", () => {
  it("moves a key to the new action and removes it from the old one", () => {
    const next = rebind(DEFAULT_KEY_BINDINGS, "jump", "KeyE");
    expect(next.jump).toEqual(["KeyE"]);
    expect(next.interact).not.toContain("KeyE");
    expect(buildCodeLookup(next).get("KeyE")).toEqual(["jump"]);
  });

  it("never leaves an action unbound (swaps when the only key is stolen)", () => {
    const next = rebind(DEFAULT_KEY_BINDINGS, "jump", "KeyE");
    for (const a of actions) expect(next[a].length, a).toBeGreaterThan(0);
    expect(next.interact).toEqual(["Space"]);
  });

  it("keeps every key unique after a chain of rebinds", () => {
    let b = rebind(DEFAULT_KEY_BINDINGS, "jump", "KeyE");
    b = rebind(b, "map", "Space");
    b = rebind(b, "camera", "KeyM");
    for (const a of actions) expect(b[a].length, a).toBeGreaterThan(0);
    for (const [code, bound] of buildCodeLookup(b)) expect(bound, code).toHaveLength(1);
  });

  it("does not mutate its input", () => {
    const before = cloneBindings(DEFAULT_KEY_BINDINGS);
    rebind(DEFAULT_KEY_BINDINGS, "forward", "KeyI");
    expect(DEFAULT_KEY_BINDINGS).toEqual(before);
  });
});

describe("sanitizeBindings", () => {
  it("falls back to defaults for garbage", () => {
    expect(sanitizeBindings(null)).toEqual(DEFAULT_KEY_BINDINGS);
    expect(sanitizeBindings("x")).toEqual(DEFAULT_KEY_BINDINGS);
  });

  it("keeps valid entries, drops invalid codes and unknown actions", () => {
    const out = sanitizeBindings({ forward: ["KeyI", 5, ""], bogus: ["KeyZ"], left: "KeyJ" });
    expect(out.forward).toEqual(["KeyI"]);
    expect(out.left).toEqual(DEFAULT_KEY_BINDINGS.left);
    expect((out as Record<string, unknown>).bogus).toBeUndefined();
  });

  it("caps each action at three keys", () => {
    expect(sanitizeBindings({ jump: ["KeyA", "KeyB", "KeyC", "KeyD"] }).jump).toHaveLength(3);
  });
});

describe("keyLabel", () => {
  it("shortens common codes", () => {
    expect(keyLabel("KeyW")).toBe("W");
    expect(keyLabel("Digit1")).toBe("1");
    expect(keyLabel("ShiftLeft")).toBe("Shift");
    expect(keyLabel("Escape")).toBe("Esc");
    expect(keyLabel("ArrowUp")).toBe("↑");
  });
});
