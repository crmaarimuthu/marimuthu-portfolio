"use client";

import * as THREE from "three";
import { particleStats } from "@/world/effects/WorldParticles";
import { reflectionStats } from "@/world/environment/Ocean";
import { pcssInstalled } from "@/engine/rendering/pcss";
import { streamingRuntime } from "@/engine/streaming/StreamedRegion";
import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { playerRuntime } from "@/player/PlayerCapsule";
import { cameraRuntime } from "@/player/CameraController";
import { vehicleRuntime } from "@/vehicles/vehicleRuntime";
import { vehicleCommands } from "@/vehicles/CityVehicles";
import { environmentRuntime } from "./environment/environmentRuntime";
import { useEnvironmentStore, type WeatherKind } from "@/state/useEnvironmentStore";
import { useGameStore } from "@/state/useGameStore";
import { useSettingsStore, type GraphicsToggles } from "@/state/useSettingsStore";
import { useAppStore } from "@/state/useAppStore";
import { useCityTravelStore } from "@/state/useCityTravelStore";
import { performanceRuntime } from "@/engine/performance/DynamicResolution";
import { audioRuntime } from "@/engine/audio/AudioEngine";
import { trafficRuntime } from "./city/TrafficVehicles";
import { cityAgents } from "./city/cityAgents";
import { avatarRuntime } from "@/characters/avatar/PersonAvatar";

declare global {
  interface Window {
    __WORLD_DEBUG__?: {
      state: () => unknown;
      renderInfo: () => unknown;
      /** For materials compiled into more than one program: the cache-key fields that differ. */
      programVariants: () => Record<string, string[][]>;
      /** Realistic (glTF, LOD) cars currently in the scene. */
      realisticCars: () => number;
      /** Player avatar clip weights (run/jump/crouch mocap verification). */
      playerAnimation: () => (typeof avatarRuntime)[string] | null;
      /** Vehicle model ids in the scene whose realistic LOD is mounted. */
      vehicleModels: () => string[];
      setTimeOfDay: (hours: number) => void;
      setWeather: (w: WeatherKind) => void;
      enterNearestVehicle: (id: string) => boolean;
      /** Move the vehicle being driven to a pose, at rest (scripted driving tests). */
      placeDrivenVehicle: (x: number, z: number, heading?: number) => void;
      setCamera: (mode: "third" | "first") => void;
      setGraphics: (toggles: Partial<GraphicsToggles>) => void;
      setLayerVisible: (name: string, visible: boolean) => boolean;
      setShadowUpdates: (enabled: boolean) => void;
      /** Fixed camera for screenshots; null returns control to the rig. */
      setCameraOverride: (position: [number, number, number] | null, target?: [number, number, number]) => void;
      teleport: (x: number, z: number, heading?: number) => void;
    };
  }
}

/**
 * Read-mostly automation hook used by tools/world-capture.mjs and the
 * browser e2e suite to verify behaviour in the *running* build (player
 * position after a key press, vehicle heading after steering, GPU
 * workload). Exposes no portfolio data and performs no network access.
 */
export function WorldDebugBridge() {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    window.__WORLD_DEBUG__ = {
      state: () => ({
        player: { ...playerRuntime.locomotion, speed: playerRuntime.speed },
        camera: { yaw: cameraRuntime.yaw, pitch: cameraRuntime.pitch, mode: cameraRuntime.mode,
          position: { x: camera.position.x, y: camera.position.y, z: camera.position.z } },
        vehicle: { ...vehicleRuntime },
        environment: { ...environmentRuntime, sunDirection: { ...environmentRuntime.sunDirection } },
        game: { paused: useGameStore.getState().paused, mapOpen: useGameStore.getState().mapOpen, waypoint: useGameStore.getState().waypoint },
        performance: { ...performanceRuntime, quality: useAppStore.getState().qualityLevel },
        audio: { ...audioRuntime },
        streaming: { ...streamingRuntime, active: [...streamingRuntime.active] },
        rendering: { reflectionFrames: reflectionStats.frames, reflectionSkipped: reflectionStats.skipped, pcss: pcssInstalled(), particles: { ...particleStats } },
        ai: { ...cityAgents.stats },
        pedestrians: cityAgents.pedestrians.slice(0, 12).map((p) => ({ x: +p.x.toFixed(2), z: +p.z.toFixed(2) })),
        traffic: trafficRuntime.sim ? trafficRuntime.sim.cars.map((c) => ({ id: c.id, seg: c.seg, v: +c.v.toFixed(2), waiting: +c.waiting.toFixed(1) })) : [],
      }),
      playerAnimation: () => (avatarRuntime.player ? JSON.parse(JSON.stringify(avatarRuntime.player)) : null),
      vehicleModels: () => {
        const urls = new Set<string>();
        scene.traverse((o) => {
          const src = (o.userData as { vehicleModel?: string }).vehicleModel;
          if (src) urls.add(src);
        });
        return [...urls].sort();
      },
      realisticCars: () => {
        let n = 0;
        scene.traverse((o) => {
          if ((o as THREE.LOD).isLOD && o.getObjectByName("body")) n++;
        });
        return n;
      },
      programVariants: () => {
        const groups: Record<string, string[][]> = {};
        for (const p of (gl.info.programs ?? []) as { name?: string; cacheKey?: string }[]) {
          const key = p.name || "unnamed";
          (groups[key] ??= []).push((p.cacheKey ?? "").split(","));
        }
        const out: Record<string, string[][]> = {};
        for (const [name, keys] of Object.entries(groups)) {
          if (keys.length < 2 || name === "unnamed") continue;
          const n = Math.max(...keys.map((k) => k.length));
          const diff: number[] = [];
          for (let i = 0; i < n; i++) if (new Set(keys.map((k) => k[i])).size > 1) diff.push(i);
          out[name] = keys.map((k) => diff.map((i) => `${i}=${(k[i] ?? "").slice(0, 40)}`));
        }
        return out;
      },
      renderInfo: () => ({
        calls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
        programs: gl.info.programs?.length ?? null,
        programsByType: (gl.info.programs ?? []).reduce<Record<string, number>>((acc, p) => {
          const key = (p as { name?: string }).name || "unnamed";
          acc[key] = (acc[key] ?? 0) + 1;
          return acc;
        }, {}),
        pixelRatio: gl.getPixelRatio(),
        size: { w: gl.domElement.width, h: gl.domElement.height },
      }),
      setTimeOfDay: (hours) => useEnvironmentStore.getState().setHours(hours),
      setWeather: (w) => useEnvironmentStore.getState().setWeather(w, true),
      enterNearestVehicle: (id) => {
        vehicleCommands.requestEnter = id;
        return true;
      },
      placeDrivenVehicle: (x, z, heading = 0) => {
        vehicleCommands.place = { x, z, heading };
      },
      setCamera: (mode) => useGameStore.setState({ footCamera: mode }),
      // Measurement controls (tools/world-cost.mjs): per-technique frame cost.
      setGraphics: (toggles) => {
        const store = useSettingsStore.getState();
        for (const [k, v] of Object.entries(toggles)) store.setGraphicsToggle(k as keyof GraphicsToggles, Boolean(v));
      },
      setLayerVisible: (name, visible) => {
        const o = scene.getObjectByName(name);
        if (!o) return false;
        o.visible = visible;
        return true;
      },
      setShadowUpdates: (enabled) => {
        gl.shadowMap.autoUpdate = enabled;
        gl.shadowMap.needsUpdate = true;
      },
      setCameraOverride: (position, target) => {
        cameraRuntime.override = position ? { position, target: target ?? [0, 0, 0] } : null;
      },
      teleport: (x, z, heading = 0) => useCityTravelStore.setState({ pending: { x, z, heading } }),
    };
    return () => {
      delete window.__WORLD_DEBUG__;
    };
  }, [gl, camera, scene]);
  return null;
}
