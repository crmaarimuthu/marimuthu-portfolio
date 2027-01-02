import {
  buildCodeLookup,
  DEFAULT_KEY_BINDINGS,
  type InputAction,
  type KeyBindings,
} from "./keyBindings";

export interface InputState {
  /**
   * Normalized movement axes in [-1, 1] in the *player's screen frame*:
   * moveX = +1 means "toward the right edge of the screen" (D),
   * moveY = +1 means "away from the camera" (W). Converting this into a
   * world direction is done once, in gameplay/cameraBasis.ts.
   */
  moveX: number;
  moveY: number;
  /** Sprint modifier held (Shift / mobile RUN / gamepad LS). */
  running: boolean;
  /** Walk modifier held (Alt) — slow precise movement. */
  walking: boolean;
  interactPressed: boolean;
  sitTogglePressed: boolean;
  jumpPressed: boolean;
  /** Jump key currently held — used as the vehicle handbrake. */
  jumpHeld: boolean;
  crouchTogglePressed: boolean;
  cameraTogglePressed: boolean;
  mapTogglePressed: boolean;
  pausePressed: boolean;
  resetCameraPressed: boolean;
  hornHeld: boolean;
  headlightsTogglePressed: boolean;
  /** Camera look delta (pixels) since last consumeFrameState() call. */
  lookDeltaX: number;
  lookDeltaY: number;
  /** Camera zoom delta (wheel notches, + = zoom out) since last frame. */
  zoomDelta: number;
  /** Analogue throttle/brake from gamepad triggers (0..1 each). */
  throttleAnalog: number;
  brakeAnalog: number;
}

function createEmptyState(): InputState {
  return {
    moveX: 0,
    moveY: 0,
    running: false,
    walking: false,
    interactPressed: false,
    sitTogglePressed: false,
    jumpPressed: false,
    jumpHeld: false,
    crouchTogglePressed: false,
    cameraTogglePressed: false,
    mapTogglePressed: false,
    pausePressed: false,
    resetCameraPressed: false,
    hornHeld: false,
    headlightsTogglePressed: false,
    lookDeltaX: 0,
    lookDeltaY: 0,
    zoomDelta: 0,
    throttleAnalog: 0,
    brakeAnalog: 0,
  };
}

type OneShot =
  | "interact" | "context" | "jump" | "crouch" | "camera" | "map" | "pause" | "resetCamera" | "headlights";
const ONE_SHOT_ACTIONS: ReadonlySet<InputAction> = new Set<InputAction>([
  "interact", "context", "jump", "crouch", "camera", "map", "pause", "resetCamera", "headlights",
]);

/** Minimal structural type for the browser Gamepad API (testable without a DOM). */
export interface GamepadLike {
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value: number }[];
  mapping?: string;
}

const GAMEPAD_DEADZONE = 0.16;
/** Right-stick look speed in "pixels per second" so it shares mouse sensitivity. */
const GAMEPAD_LOOK_SPEED = 900;

// Standard gamepad mapping (https://w3c.github.io/gamepad/#remapping).
const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, LS: 10, RS: 11 } as const;
const PAD_ONE_SHOT: Array<[number, OneShot]> = [
  [PAD.A, "jump"], [PAD.X, "interact"], [PAD.B, "crouch"], [PAD.Y, "camera"],
  [PAD.BACK, "map"], [PAD.START, "pause"], [PAD.RS, "resetCamera"], [PAD.LB, "context"],
];

/**
 * Framework-agnostic input aggregator. Keyboard, mouse, the mobile
 * virtual joystick/touch-look and the Gamepad API all write into the same
 * instance, so gameplay code never branches on device type.
 */
export class InputManager {
  private keysDown = new Set<string>();
  private joystick = { x: 0, y: 0 };
  private mobileRunning = false;
  private pending = new Set<OneShot>();
  private lookDeltaX = 0;
  private lookDeltaY = 0;
  private zoomDelta = 0;
  private suspended = false;
  private codeLookup: Map<string, InputAction[]> = buildCodeLookup(DEFAULT_KEY_BINDINGS);
  private padPrev: boolean[] = [];
  private padState = { x: 0, y: 0, lookX: 0, lookY: 0, sprint: false, jumpHeld: false, rt: 0, lt: 0 };
  private gamepadSource: (() => readonly (GamepadLike | null)[]) | null = null;

  setBindings(bindings: KeyBindings): void {
    this.codeLookup = buildCodeLookup(bindings);
    this.keysDown.clear();
  }

  /** While suspended (pause menu, map, dialogue text entry) movement reads as zero. */
  setSuspended(suspended: boolean): void {
    if (suspended && !this.suspended) {
      this.keysDown.clear();
      this.joystick = { x: 0, y: 0 };
      this.mobileRunning = false;
    }
    this.suspended = suspended;
  }

  isSuspended(): boolean {
    return this.suspended;
  }

  private actionsFor(code: string): InputAction[] {
    return this.codeLookup.get(code) ?? [];
  }

  private isActionHeld(action: InputAction): boolean {
    for (const code of this.keysDown) {
      if (this.actionsFor(code).includes(action)) return true;
    }
    return false;
  }

  handleKeyDown(code: string): void {
    // Ignore OS auto-repeat: holding Space/E/F must not re-fire one-shot
    // actions every repeat tick (reads as a stutter / multi-trigger).
    const alreadyDown = this.keysDown.has(code);
    const actions = this.actionsFor(code);
    // Pause must work even while suspended (it is how you un-suspend).
    if (this.suspended) {
      if (!alreadyDown && actions.includes("pause")) this.pending.add("pause");
      if (!alreadyDown && actions.includes("map")) this.pending.add("map");
      return;
    }
    this.keysDown.add(code);
    if (alreadyDown) return;
    for (const action of actions) {
      if (ONE_SHOT_ACTIONS.has(action)) this.pending.add(action as OneShot);
    }
  }

  handleKeyUp(code: string): void {
    this.keysDown.delete(code);
  }

  /** Mouse wheel: positive deltaY (scroll down) zooms out. */
  addZoomDelta(notches: number): void {
    if (Number.isFinite(notches) && !this.suspended) this.zoomDelta += notches;
  }

  setJoystick(x: number, y: number): void {
    this.joystick.x = Number.isFinite(x) ? clamp(x, -1, 1) : 0;
    this.joystick.y = Number.isFinite(y) ? clamp(y, -1, 1) : 0;
  }

  setMobileRunning(running: boolean): void {
    this.mobileRunning = running;
  }

  triggerInteract(): void {
    this.pending.add("interact");
  }

  triggerSitToggle(): void {
    this.pending.add("context");
  }

  triggerJump(): void {
    this.pending.add("jump");
  }

  triggerCameraToggle(): void {
    this.pending.add("camera");
  }

  triggerCrouch(): void {
    this.pending.add("crouch");
  }

  triggerPause(): void {
    this.pending.add("pause");
  }

  triggerMap(): void {
    this.pending.add("map");
  }

  addLookDelta(dx: number, dy: number): void {
    if (this.suspended || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
    this.lookDeltaX += dx;
    this.lookDeltaY += dy;
  }

  /** Inject a gamepad source (navigator.getGamepads in the browser). */
  setGamepadSource(source: (() => readonly (GamepadLike | null)[]) | null): void {
    this.gamepadSource = source;
    this.padPrev = [];
  }

  /** Reads the first connected standard gamepad. Safe to call every frame. */
  pollGamepad(dt: number): void {
    const pads = this.gamepadSource?.() ?? [];
    const pad = pads.find((p): p is GamepadLike => Boolean(p && p.axes && p.buttons));
    const s = this.padState;
    if (!pad) {
      s.x = s.y = s.lookX = s.lookY = s.rt = s.lt = 0;
      s.sprint = s.jumpHeld = false;
      this.padPrev = [];
      return;
    }
    const [lx, ly] = radialDeadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
    const [rx, ry] = radialDeadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
    s.x = lx;
    s.y = -ly; // stick up is negative on the Gamepad API
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    s.lookX = rx * GAMEPAD_LOOK_SPEED * step;
    s.lookY = ry * GAMEPAD_LOOK_SPEED * step;
    const btn = (i: number) => pad.buttons[i]?.pressed ?? false;
    s.sprint = btn(PAD.LS) || btn(PAD.RB);
    s.jumpHeld = btn(PAD.A);
    s.rt = clamp(pad.buttons[PAD.RT]?.value ?? 0, 0, 1);
    s.lt = clamp(pad.buttons[PAD.LT]?.value ?? 0, 0, 1);
    for (const [index, action] of PAD_ONE_SHOT) {
      const now = btn(index);
      if (now && !this.padPrev[index]) {
        if (!this.suspended || action === "pause" || action === "map") this.pending.add(action);
      }
      this.padPrev[index] = now;
    }
  }

  /**
   * Returns the current frame's InputState and clears one-shot flags and
   * accumulated deltas. Call exactly once per rendered frame.
   */
  consumeFrameState(dt = 0): InputState {
    this.pollGamepad(dt);
    const pad = this.padState;
    let moveX = 0;
    let moveY = 0;
    if (!this.suspended) {
      moveX = this.joystick.x + pad.x;
      moveY = this.joystick.y + pad.y;
      if (this.isActionHeld("right")) moveX += 1;
      if (this.isActionHeld("left")) moveX -= 1;
      if (this.isActionHeld("forward")) moveY += 1;
      if (this.isActionHeld("backward")) moveY -= 1;
    }
    // Normalize diagonals so W+D is not 41% faster than W.
    const length = Math.hypot(moveX, moveY);
    const norm = Math.max(1, length);
    const has = (a: OneShot) => this.pending.has(a);

    const state: InputState = {
      moveX: moveX / norm,
      moveY: moveY / norm,
      running: !this.suspended && (this.isActionHeld("sprint") || this.mobileRunning || pad.sprint),
      walking: !this.suspended && this.isActionHeld("walk"),
      interactPressed: has("interact"),
      sitTogglePressed: has("context"),
      jumpPressed: has("jump"),
      jumpHeld: !this.suspended && (this.isActionHeld("jump") || pad.jumpHeld),
      crouchTogglePressed: has("crouch"),
      cameraTogglePressed: has("camera"),
      mapTogglePressed: has("map"),
      pausePressed: has("pause"),
      resetCameraPressed: has("resetCamera"),
      hornHeld: !this.suspended && this.isActionHeld("horn"),
      headlightsTogglePressed: has("headlights"),
      lookDeltaX: this.suspended ? 0 : this.lookDeltaX + pad.lookX,
      lookDeltaY: this.suspended ? 0 : this.lookDeltaY + pad.lookY,
      zoomDelta: this.zoomDelta,
      throttleAnalog: this.suspended ? 0 : pad.rt,
      brakeAnalog: this.suspended ? 0 : pad.lt,
    };

    this.pending.clear();
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.zoomDelta = 0;
    return state;
  }

  reset(): void {
    this.keysDown.clear();
    this.joystick = { x: 0, y: 0 };
    this.mobileRunning = false;
    this.pending.clear();
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.zoomDelta = 0;
    this.padPrev = [];
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Radial deadzone with rescale, so small stick drift never moves the player. */
export function radialDeadzone(x: number, y: number, deadzone = GAMEPAD_DEADZONE): [number, number] {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return [0, 0];
  const m = Math.hypot(x, y);
  if (m < deadzone) return [0, 0];
  const scaled = Math.min(1, (m - deadzone) / (1 - deadzone));
  return [(x / m) * scaled, (y / m) * scaled];
}

export function emptyInputState(): InputState {
  return createEmptyState();
}
