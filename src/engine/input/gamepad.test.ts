import { describe, expect, it } from "vitest";
import { InputManager, radialDeadzone, type GamepadLike } from "./InputManager";

function pad(axes: number[] = [0, 0, 0, 0], pressed: number[] = [], values: Record<number, number> = {}): GamepadLike {
  return {
    mapping: "standard",
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({
      pressed: pressed.includes(i) || (values[i] ?? 0) > 0.5,
      value: values[i] ?? (pressed.includes(i) ? 1 : 0),
    })),
  };
}

function managerWith(source: { current: GamepadLike | null }) {
  const input = new InputManager();
  input.setGamepadSource(() => [null, source.current]);
  return input;
}

describe("gamepad input", () => {
  it("left stick up moves forward, right moves right (Gamepad API y is inverted)", () => {
    const src = { current: pad([0, -1, 0, 0]) };
    const input = managerWith(src);
    expect(input.consumeFrameState(1 / 60).moveY).toBeCloseTo(1);
    src.current = pad([1, 0, 0, 0]);
    expect(input.consumeFrameState(1 / 60).moveX).toBeCloseTo(1);
  });

  it("ignores stick drift inside the deadzone", () => {
    const input = managerWith({ current: pad([0.1, -0.1, 0.12, 0.05]) });
    const s = input.consumeFrameState(1 / 60);
    expect(s.moveX).toBe(0);
    expect(s.moveY).toBe(0);
    expect(s.lookDeltaX).toBe(0);
  });

  it("combined keyboard + stick input stays normalised", () => {
    const input = managerWith({ current: pad([1, -1, 0, 0]) });
    input.handleKeyDown("KeyW");
    const { moveX, moveY } = input.consumeFrameState(1 / 60);
    expect(Math.hypot(moveX, moveY)).toBeLessThanOrEqual(1 + 1e-9);
  });

  it("buttons fire one-shot actions once per press, not every frame", () => {
    const src = { current: pad([0, 0, 0, 0], [0]) }; // A = jump
    const input = managerWith(src);
    expect(input.consumeFrameState(1 / 60).jumpPressed).toBe(true);
    expect(input.consumeFrameState(1 / 60).jumpPressed).toBe(false);
    expect(input.consumeFrameState(1 / 60).jumpHeld).toBe(true);
    src.current = pad();
    input.consumeFrameState(1 / 60);
    src.current = pad([0, 0, 0, 0], [0]);
    expect(input.consumeFrameState(1 / 60).jumpPressed).toBe(true);
  });

  it("maps triggers to analogue throttle and brake", () => {
    const input = managerWith({ current: pad([0, 0, 0, 0], [], { 7: 0.75, 6: 0.25 }) });
    const s = input.consumeFrameState(1 / 60);
    expect(s.throttleAnalog).toBeCloseTo(0.75);
    expect(s.brakeAnalog).toBeCloseTo(0.25);
  });

  it("releases everything when the pad disconnects (no stuck movement)", () => {
    const src: { current: GamepadLike | null } = { current: pad([0, -1, 0, 0], [10], { 7: 1 }) };
    const input = managerWith(src);
    expect(input.consumeFrameState(1 / 60).running).toBe(true);
    src.current = null;
    const s = input.consumeFrameState(1 / 60);
    expect(s.moveY).toBe(0);
    expect(s.running).toBe(false);
    expect(s.throttleAnalog).toBe(0);
  });
});

describe("radialDeadzone", () => {
  it("rescales so output starts at 0 just outside the deadzone and reaches 1", () => {
    expect(radialDeadzone(0.15, 0)).toEqual([0, 0]);
    expect(radialDeadzone(1, 0)[0]).toBeCloseTo(1);
    expect(radialDeadzone(NaN, 0)).toEqual([0, 0]);
  });
});
