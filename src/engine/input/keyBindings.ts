/**
 * Rebindable action map. Values are `KeyboardEvent.code` strings (layout-
 * independent physical keys, so AZERTY users still get W/A/S/D positions).
 */
export type InputAction =
  | "forward"
  | "backward"
  | "left"
  | "right"
  | "sprint"
  | "walk"
  | "jump"
  | "crouch"
  | "interact"
  | "context"
  | "camera"
  | "map"
  | "pause"
  | "resetCamera"
  | "horn"
  | "headlights";

export type KeyBindings = Record<InputAction, string[]>;

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  forward: ["KeyW", "ArrowUp"],
  backward: ["KeyS", "ArrowDown"],
  left: ["KeyA", "ArrowLeft"],
  right: ["KeyD", "ArrowRight"],
  sprint: ["ShiftLeft", "ShiftRight"],
  walk: ["AltLeft"],
  jump: ["Space"],
  crouch: ["KeyC"],
  interact: ["KeyE"],
  context: ["KeyF"],
  camera: ["KeyV"],
  map: ["KeyM"],
  pause: ["Escape", "KeyP"],
  resetCamera: ["KeyR"],
  horn: ["KeyH"],
  headlights: ["KeyL"],
};

/** Human-readable labels for the controls screen. */
export const ACTION_LABELS: Record<InputAction, string> = {
  forward: "Move forward / accelerate",
  backward: "Move backward / brake & reverse",
  left: "Move left / steer left",
  right: "Move right / steer right",
  sprint: "Sprint",
  walk: "Walk (hold)",
  jump: "Jump / handbrake",
  crouch: "Crouch (toggle)",
  interact: "Interact · enter / exit vehicle",
  context: "Context action (sit / stand)",
  camera: "Change camera",
  map: "World map",
  pause: "Pause menu",
  resetCamera: "Reset camera",
  horn: "Horn",
  headlights: "Headlights",
};

const STORAGE_KEY = "portfolio.keyBindings.v1";

export function readPersistedBindings(): KeyBindings {
  if (typeof window === "undefined") return cloneBindings(DEFAULT_KEY_BINDINGS);
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return cloneBindings(DEFAULT_KEY_BINDINGS);
    return sanitizeBindings(JSON.parse(raw));
  } catch {
    return cloneBindings(DEFAULT_KEY_BINDINGS);
  }
}

export function persistBindings(bindings: KeyBindings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings));
  } catch {
    // storage unavailable: bindings stay for the session only
  }
}

export function cloneBindings(b: KeyBindings): KeyBindings {
  return Object.fromEntries(Object.entries(b).map(([k, v]) => [k, [...v]])) as KeyBindings;
}

/** Unknown/missing actions fall back to defaults; non-string codes are dropped. */
export function sanitizeBindings(value: unknown): KeyBindings {
  const result = cloneBindings(DEFAULT_KEY_BINDINGS);
  if (!value || typeof value !== "object") return result;
  for (const action of Object.keys(DEFAULT_KEY_BINDINGS) as InputAction[]) {
    const codes = (value as Record<string, unknown>)[action];
    if (Array.isArray(codes)) {
      const valid = codes.filter((c): c is string => typeof c === "string" && c.length > 0 && c.length < 32);
      if (valid.length) result[action] = valid.slice(0, 3);
    }
  }
  return result;
}

/**
 * Rebinds `action` to a single `code`, removing that code from any other
 * action so one physical key never drives two actions at once.
 */
export function rebind(bindings: KeyBindings, action: InputAction, code: string): KeyBindings {
  const next = cloneBindings(bindings);
  const freed = bindings[action].filter((c) => c !== code);
  for (const a of Object.keys(next) as InputAction[]) {
    next[a] = next[a].filter((c) => c !== code);
  }
  next[action] = [code];
  // Never leave an action unbound. An action whose only key was stolen
  // takes the rebound action's previous key (a swap). If there is none,
  // it falls back to an unused default.
  const used = () => new Set(Object.values(next).flat());
  for (const a of Object.keys(next) as InputAction[]) {
    if (next[a].length > 0) continue;
    const taken = used();
    const spare = freed.find((c) => !taken.has(c))
      ?? DEFAULT_KEY_BINDINGS[a].find((c) => !taken.has(c));
    if (spare) next[a] = [spare];
  }
  return next;
}

export function buildCodeLookup(bindings: KeyBindings): Map<string, InputAction[]> {
  const map = new Map<string, InputAction[]>();
  for (const action of Object.keys(bindings) as InputAction[]) {
    for (const code of bindings[action]) {
      const list = map.get(code) ?? [];
      list.push(action);
      map.set(code, list);
    }
  }
  return map;
}

/** Short on-screen key name for a KeyboardEvent.code. */
export function keyLabel(code: string): string {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Arrow")) return { ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→" }[code] ?? code;
  if (code === "ShiftLeft" || code === "ShiftRight") return "Shift";
  if (code === "AltLeft" || code === "AltRight") return "Alt";
  if (code === "ControlLeft" || code === "ControlRight") return "Ctrl";
  if (code === "Escape") return "Esc";
  return code;
}
