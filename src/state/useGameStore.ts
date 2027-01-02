import { create } from "zustand";

export type FootCameraMode = "third" | "first";
export type VehicleCameraMode = "chase" | "far" | "hood";

export interface Waypoint {
  x: number;
  z: number;
  label: string;
}

/** Low-frequency HUD telemetry (written ~10 Hz by gameplay systems, never per frame). */
export interface Telemetry {
  speedKmh: number;
  gear: number;
  rpm: number;
  redlineRpm: number;
  heading: number;
  x: number;
  z: number;
}

interface GameStore {
  paused: boolean;
  mapOpen: boolean;
  footCamera: FootCameraMode;
  vehicleCamera: VehicleCameraMode;
  crouching: boolean;
  waypoint: Waypoint | null;
  telemetry: Telemetry;
  setPaused: (paused: boolean) => void;
  togglePaused: () => void;
  setMapOpen: (open: boolean) => void;
  toggleMap: () => void;
  cycleCamera: (driving: boolean) => void;
  setCrouching: (c: boolean) => void;
  setWaypoint: (w: Waypoint | null) => void;
  setTelemetry: (t: Partial<Telemetry>) => void;
}

const VEHICLE_CYCLE: VehicleCameraMode[] = ["chase", "far", "hood"];

export const useGameStore = create<GameStore>((set, get) => ({
  paused: false,
  mapOpen: false,
  footCamera: "third",
  vehicleCamera: "chase",
  crouching: false,
  waypoint: null,
  telemetry: { speedKmh: 0, gear: 1, rpm: 0, redlineRpm: 7000, heading: 0, x: 0, z: 0 },
  setPaused: (paused) => set({ paused, mapOpen: paused ? false : get().mapOpen }),
  togglePaused: () => set({ paused: !get().paused, mapOpen: false }),
  setMapOpen: (mapOpen) => set({ mapOpen, paused: mapOpen ? false : get().paused }),
  toggleMap: () => set({ mapOpen: !get().mapOpen, paused: false }),
  cycleCamera: (driving) => {
    if (driving) {
      const i = VEHICLE_CYCLE.indexOf(get().vehicleCamera);
      set({ vehicleCamera: VEHICLE_CYCLE[(i + 1) % VEHICLE_CYCLE.length] });
    } else {
      set({ footCamera: get().footCamera === "third" ? "first" : "third" });
    }
  },
  setCrouching: (crouching) => set({ crouching }),
  setWaypoint: (waypoint) => set({ waypoint }),
  setTelemetry: (t) => set({ telemetry: { ...get().telemetry, ...t } }),
}));
