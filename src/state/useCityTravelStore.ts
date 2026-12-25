import { create } from "zustand";
import type { PlayerTransform } from "@/player/playerMovement";
import { WALKABLE_PROPERTIES } from "@/world/city/walkableLayout";

export interface CityDestination {
  id: string;
  label: string;
  position: PlayerTransform;
}

export const CITY_DESTINATIONS: CityDestination[] = [
  { id: "office", label: "Engineering Office", position: { x: 0, z: -8, heading: Math.PI } },
  { id: "plaza", label: "City Landmark Plaza", position: { x: 0, z: 76, heading: 0 } },
  ...WALKABLE_PROPERTIES.map((property) => ({
    id: property.id,
    label: property.kind === "home" ? "Walkable House" :
      property.kind === "cafe" ? "Coffee Shop" : "Maker Studio",
    position: { x: property.x, z: property.z - 9, heading: 0 },
  })),
];

interface CityTravelStore {
  pending: PlayerTransform | null;
  currentProperty: string | null;
  requestTravel: (destinationId: string) => boolean;
  consumeTravel: () => PlayerTransform | null;
  setCurrentProperty: (location: string | null) => void;
}

export const useCityTravelStore = create<CityTravelStore>((set, get) => ({
  pending: null,
  currentProperty: null,
  requestTravel: (id) => {
    const target = CITY_DESTINATIONS.find((destination) => destination.id === id);
    if (!target) return false;
    set({ pending: { ...target.position } });
    return true;
  },
  consumeTravel: () => {
    const pending = get().pending;
    if (pending) set({ pending: null });
    return pending;
  },
  setCurrentProperty: (location) => set({ currentProperty: location }),
}));
