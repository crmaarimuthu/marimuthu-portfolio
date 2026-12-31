import { create } from "zustand";
import {
  cloneBindings,
  DEFAULT_KEY_BINDINGS,
  persistBindings,
  readPersistedBindings,
  rebind,
  type InputAction,
  type KeyBindings,
} from "@/engine/input/keyBindings";

/** Per-effect graphics toggles layered on top of the LOW..ULTRA preset. */
export interface GraphicsToggles {
  ambientOcclusion: boolean;
  bloom: boolean;
  depthOfField: boolean;
  motionBlur: boolean;
  clouds: boolean;
  softShadows: boolean;
  dynamicResolution: boolean;
  /** Light shafts + sun in-scattering (HIGH/ULTRA presets). */
  volumetricLight: boolean;
  /** Planar water reflections (HIGH/ULTRA presets). */
  reflections: boolean;
  /** Contact-hardening soft shadows (HIGH/ULTRA presets). */
  pcss: boolean;
  /** Ray-marched volumetric clouds (HIGH/ULTRA presets). */
  volumetricClouds: boolean;
  /** Dust, spray and mist particles (MEDIUM and above). */
  particles: boolean;
  /** Shader-bevelled building edges (all presets). */
  edgeBevel: boolean;
  /** Flow-mapped surf-zone water (all presets with waves). */
  waterFlow: boolean;
}

export interface PlayerSettings {
  mouseSensitivity: number; // multiplier, 1 = default
  invertY: boolean;
  fieldOfView: number; // degrees (on-foot vertical FOV)
  masterVolume: number; // 0..1
  muted: boolean;
  /** Real seconds per in-game hour. */
  secondsPerGameHour: number;
  showFps: boolean;
  graphics: GraphicsToggles;
}

/** `null` toggles mean "follow the preset default". */
export const DEFAULT_SETTINGS: PlayerSettings = {
  mouseSensitivity: 1,
  invertY: false,
  fieldOfView: 60,
  masterVolume: 0.7,
  muted: false,
  secondsPerGameHour: 60,
  showFps: false,
  graphics: {
    ambientOcclusion: true,
    bloom: true,
    depthOfField: false,
    motionBlur: false,
    clouds: true,
    softShadows: false,
    dynamicResolution: true,
    volumetricLight: true,
    reflections: true,
    pcss: true,
    volumetricClouds: true,
    particles: true,
    edgeBevel: true,
    waterFlow: true,
  },
};

const STORAGE_KEY = "portfolio.playerSettings.v1";

function readSettings(): PlayerSettings {
  if (typeof window === "undefined") return structuredCloneSettings(DEFAULT_SETTINGS);
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredCloneSettings(DEFAULT_SETTINGS);
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return structuredCloneSettings(DEFAULT_SETTINGS);
  }
}

function structuredCloneSettings(s: PlayerSettings): PlayerSettings {
  return { ...s, graphics: { ...s.graphics } };
}

const num = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);

export function sanitizeSettings(value: unknown): PlayerSettings {
  const d = DEFAULT_SETTINGS;
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const g = (v.graphics && typeof v.graphics === "object" ? v.graphics : {}) as Record<string, unknown>;
  return {
    mouseSensitivity: num(v.mouseSensitivity, 0.2, 3, d.mouseSensitivity),
    invertY: bool(v.invertY, d.invertY),
    fieldOfView: num(v.fieldOfView, 45, 90, d.fieldOfView),
    masterVolume: num(v.masterVolume, 0, 1, d.masterVolume),
    muted: bool(v.muted, d.muted),
    secondsPerGameHour: num(v.secondsPerGameHour, 5, 3600, d.secondsPerGameHour),
    showFps: bool(v.showFps, d.showFps),
    graphics: Object.fromEntries(
      (Object.keys(d.graphics) as (keyof GraphicsToggles)[]).map((k) => [k, bool(g[k], d.graphics[k])]),
    ) as unknown as GraphicsToggles,
  };
}

interface SettingsStore extends PlayerSettings {
  bindings: KeyBindings;
  hydrated: boolean;
  hydrate: () => void;
  update: (patch: Partial<Omit<PlayerSettings, "graphics">>) => void;
  setGraphicsToggle: (key: keyof GraphicsToggles, value: boolean) => void;
  rebindAction: (action: InputAction, code: string) => void;
  resetBindings: () => void;
  resetAll: () => void;
}

function persist(state: PlayerSettings): void {
  if (typeof window === "undefined") return;
  try {
    const { mouseSensitivity, invertY, fieldOfView, masterVolume, muted, secondsPerGameHour, showFps, graphics } = state;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ mouseSensitivity, invertY, fieldOfView, masterVolume, muted, secondsPerGameHour, showFps, graphics }));
  } catch {
    // non-fatal
  }
}

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  ...structuredCloneSettings(DEFAULT_SETTINGS),
  bindings: cloneBindings(DEFAULT_KEY_BINDINGS),
  hydrated: false,
  hydrate: () => {
    if (get().hydrated) return;
    set({ ...readSettings(), bindings: readPersistedBindings(), hydrated: true });
  },
  update: (patch) => {
    set(patch);
    persist(get());
  },
  setGraphicsToggle: (key, value) => {
    set({ graphics: { ...get().graphics, [key]: value } });
    persist(get());
  },
  rebindAction: (action, code) => {
    const bindings = rebind(get().bindings, action, code);
    persistBindings(bindings);
    set({ bindings });
  },
  resetBindings: () => {
    const bindings = cloneBindings(DEFAULT_KEY_BINDINGS);
    persistBindings(bindings);
    set({ bindings });
  },
  resetAll: () => {
    const fresh = structuredCloneSettings(DEFAULT_SETTINGS);
    set(fresh);
    persist(fresh);
  },
}));
