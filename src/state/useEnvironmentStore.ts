import { create } from "zustand";

export type WeatherKind = "clear" | "cloudy" | "rain" | "fog";

/** Target values each weather preset blends toward. */
export const WEATHER_PRESETS: Record<WeatherKind, { cloudCover: number; rain: number; fog: number; wind: number }> = {
  clear: { cloudCover: 0.18, rain: 0, fog: 0.05, wind: 0.25 },
  cloudy: { cloudCover: 0.75, rain: 0, fog: 0.18, wind: 0.5 },
  rain: { cloudCover: 0.95, rain: 1, fog: 0.4, wind: 0.75 },
  fog: { cloudCover: 0.6, rain: 0, fog: 1, wind: 0.1 },
};

interface EnvironmentStore {
  /** Authoritative in-game time 0..24 (advanced by WorldEnvironment). */
  hours: number;
  weather: WeatherKind;
  /** Automatic weather changes over time. */
  dynamicWeather: boolean;
  timeFrozen: boolean;
  /** Bumps when time is set explicitly so systems can snap instead of blend. */
  timeJumpId: number;
  setHours: (hours: number) => void;
  advanceHours: (delta: number) => void;
  setWeather: (weather: WeatherKind, manual?: boolean) => void;
  setDynamicWeather: (on: boolean) => void;
  setTimeFrozen: (frozen: boolean) => void;
}

export function wrapHours(h: number): number {
  if (!Number.isFinite(h)) return 12;
  return ((h % 24) + 24) % 24;
}

export const useEnvironmentStore = create<EnvironmentStore>((set, get) => ({
  hours: 15.5,
  weather: "clear",
  dynamicWeather: true,
  timeFrozen: false,
  timeJumpId: 0,
  setHours: (hours) => set({ hours: wrapHours(hours), timeJumpId: get().timeJumpId + 1 }),
  advanceHours: (delta) => set({ hours: wrapHours(get().hours + delta) }),
  setWeather: (weather, manual = false) => set({ weather, dynamicWeather: manual ? false : get().dynamicWeather }),
  setDynamicWeather: (dynamicWeather) => set({ dynamicWeather }),
  setTimeFrozen: (timeFrozen) => set({ timeFrozen }),
}));
