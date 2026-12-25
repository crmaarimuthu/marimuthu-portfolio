import { describe, expect, it } from "vitest";
import { isPointBlocked } from "@/world/office/collision";
import { buildCityCollisionWalls } from "@/world/city/cityLayout";
import { PLAYER_RADIUS } from "@/player/PlayerConfig";
import { CITY_DESTINATIONS, useCityTravelStore } from "./useCityTravelStore";

describe("city quick travel", () => {
  it("places every entry point outside locked skyline buildings", () => {
    const walls=buildCityCollisionWalls();
    for(const dest of CITY_DESTINATIONS) {
      expect(Number.isFinite(dest.position.x+dest.position.z+dest.position.heading)).toBe(true);
      expect(isPointBlocked(dest.position,PLAYER_RADIUS,walls)).toBe(false);
    }
  });
  it("consumes each travel once", () => {
    const store=useCityTravelStore.getState();
    expect(store.requestTravel("riverside-home")).toBe(true);
    const teleport=useCityTravelStore.getState().consumeTravel();
    expect(teleport?.x).toBe(-24);
    expect(useCityTravelStore.getState().consumeTravel()).toBeNull();
    expect(store.requestTravel("not-a-real-place")).toBe(false);
  });
});
