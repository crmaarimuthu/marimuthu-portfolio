"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { vehicleRuntime } from "@/vehicles/vehicleRuntime";
import { playerRuntime } from "@/player/PlayerCapsule";
import { environmentRuntime } from "@/world/environment/environmentRuntime";
import { cityAgents } from "@/world/city/cityAgents";
import { useSettingsStore } from "@/state/useSettingsStore";
import { useGameStore } from "@/state/useGameStore";
import { useOfficeStore } from "@/state/useOfficeStore";
import { useCityTravelStore } from "@/state/useCityTravelStore";
import { computeMix, masterGain } from "./audioMix";
import { applyMix, ensureStarted, playTrafficHorn, setPlayerHorn, stopAudio } from "./AudioEngine";
import { worldEvents } from "@/engine/core/worldEvents";

function listenerPosition(): { x: number; z: number } {
  if (vehicleRuntime.drivingId) return { x: vehicleRuntime.x, z: vehicleRuntime.z };
  const l = playerRuntime.locomotion;
  return { x: l.x, z: l.z };
}

/**
 * Feeds world state into the procedural audio engine at ~30 Hz. The audio
 * context starts on the first pointer or key press (autoplay policy).
 */
export function WorldAudio() {
  const clock = useRef(0);
  useEffect(() => {
    const start = () => ensureStarted();
    window.addEventListener("pointerdown", start);
    window.addEventListener("keydown", start);
    const offHorn = worldEvents.on("horn", ({ active }) => setPlayerHorn(active));
    const offTrafficHorn = worldEvents.on("traffic-horn", ({ x, z }) => {
      const l = listenerPosition();
      playTrafficHorn(Math.hypot(x - l.x, z - l.z));
    });
    return () => {
      window.removeEventListener("pointerdown", start);
      window.removeEventListener("keydown", start);
      offHorn();
      offTrafficHorn();
      stopAudio();
    };
  }, []);

  useFrame((_, dt) => {
    clock.current += dt;
    if (clock.current < 1 / 30) return;
    const step = clock.current;
    clock.current = 0;
    const settings = useSettingsStore.getState();
    const paused = useGameStore.getState().paused;
    const driving = vehicleRuntime.drivingId !== null;
    const l = playerRuntime.locomotion;
    const px = driving ? vehicleRuntime.x : l.x;
    const pz = driving ? vehicleRuntime.z : l.z;
    let nearest = Infinity;
    let nearestSpeed = 0;
    for (const c of cityAgents.cars) {
      const d = Math.hypot(c.x - px, c.z - pz);
      if (d < nearest) {
        nearest = d;
        nearestSpeed = Math.hypot(c.vx, c.vz);
      }
    }
    const zone = useOfficeStore.getState().zone;
    const mix = computeMix({
      driving,
      rpm: vehicleRuntime.rpm,
      idleRpm: vehicleRuntime.idleRpm,
      redlineRpm: vehicleRuntime.redlineRpm,
      throttle: vehicleRuntime.throttle,
      speed: driving ? Math.abs(vehicleRuntime.speed) : playerRuntime.speed,
      tireSlip: vehicleRuntime.tireSlip,
      rain: environmentRuntime.rain,
      wind: environmentRuntime.wind,
      nightFactor: environmentRuntime.nightFactor,
      nearestTraffic: nearest,
      nearestTrafficSpeed: nearestSpeed,
      onFootSpeed: driving ? 0 : playerRuntime.speed,
      grounded: l.grounded,
      indoors: zone !== "exterior" || useCityTravelStore.getState().currentProperty !== null,
    });
    applyMix(mix, masterGain(settings.masterVolume, settings.muted, paused), step);
  });
  return null;
}
