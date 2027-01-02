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
import { safeCameraFraction } from "@/player/cameraCollision";
import { isPointBlocked } from "@/world/office/collision";
import { vehicleRuntime } from "@/vehicles/vehicleRuntime";
import { PARKED_VEHICLE_WALLS, vehicleCommands } from "@/vehicles/CityVehicles";
import { lifecycleRuntime } from "@/vehicles/lifecycleRuntime";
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
      /** What the camera actually sees of named objects (player, vehicle:<id>). */
      visibility: (names: string[]) => Record<string, VisibilityReport | null>;
      /** Active walls overlapping a circle (x, z, radius): what a stuck player is stuck on. */
      wallsNear: (x: number, z: number, radius: number) => string[];
      /** Live pose and body half-extents of a drivable vehicle (from its collision box). */
      vehiclePose: (id: string) => { x: number; z: number; heading: number; halfWidth: number; halfLength: number } | null;
      /** Walls that shorten the current camera boom, nearest first. */
      cameraBlockers: () => { safe: number; blockers: { id: string; fraction: number; height?: number }[] };
    };
  }
}

export interface VisibilityReport {
  /** The object and every ancestor have visible = true. */
  visible: boolean;
  /** Its world bounding box intersects the view frustum. */
  inFrustum: boolean;
  /** The camera lens is inside its bounding box (it would be culled from inside). */
  cameraInside: boolean;
  /** Centre projected to NDC, and whether it lies on screen in front of the lens. */
  ndc: [number, number, number];
  onScreen: boolean;
  /** Fraction of the viewport its projected bounding box covers (clamped to the screen). */
  screenCoverage: number;
  /** Lens to bounding-box centre, metres. */
  distance: number;
  /** First visible mesh a ray from the lens to the centre hits before reaching it, if any. */
  occluder: string | null;
  center: [number, number, number];
  size: [number, number, number];
}

const probeBox = new THREE.Box3();
const probeFrustum = new THREE.Frustum();
const probeMatrix = new THREE.Matrix4();
const probeRay = new THREE.Raycaster();
const probeVec = new THREE.Vector3();
const probeCorner = new THREE.Vector3();

function effectivelyVisible(o: THREE.Object3D | null): boolean {
  for (let n = o; n; n = n.parent) if (!n.visible) return false;
  return true;
}

function isDescendant(o: THREE.Object3D, root: THREE.Object3D): boolean {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) if (n === root) return true;
  return false;
}

function probeVisibility(scene: THREE.Scene, camera: THREE.Camera, name: string): VisibilityReport | null {
  const target = scene.getObjectByName(name);
  if (!target) return null;
  camera.updateMatrixWorld();
  target.updateWorldMatrix(true, true);
  probeBox.makeEmpty();
  // The same meshes boxed in the target's own frame: "camera inside" is tested
  // there. A world-axis box of a turned vehicle reaches well past its body, so
  // a chase camera off a rear corner used to count as inside.
  const localBox = new THREE.Box3();
  const toTarget = new THREE.Matrix4().copy(target.matrixWorld).invert();
  // Only visible meshes count: a hidden LOD level or a hidden player must not widen the box.
  target.traverseVisible((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    let local: THREE.Box3;
    const skinned = mesh as unknown as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh) {
      // Geometry bounds are in bind space; this poses them with the current bones.
      skinned.computeBoundingBox();
      local = skinned.boundingBox!;
    } else {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      local = mesh.geometry.boundingBox!;
    }
    probeBox.union(local.clone().applyMatrix4(mesh.matrixWorld));
    localBox.union(local.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toTarget, mesh.matrixWorld)));
  });
  if (probeBox.isEmpty()) probeBox.setFromObject(target);
  probeMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  probeFrustum.setFromProjectionMatrix(probeMatrix);
  const center = probeBox.getCenter(new THREE.Vector3());
  const size = probeBox.getSize(new THREE.Vector3());
  const ndc = probeVec.copy(center).project(camera);
  const onScreen = Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1 && ndc.z < 1 && ndc.z > -1;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < 8; i++) {
    probeCorner.set(i & 1 ? probeBox.max.x : probeBox.min.x, i & 2 ? probeBox.max.y : probeBox.min.y, i & 4 ? probeBox.max.z : probeBox.min.z).project(camera);
    minX = Math.min(minX, probeCorner.x); maxX = Math.max(maxX, probeCorner.x);
    minY = Math.min(minY, probeCorner.y); maxY = Math.max(maxY, probeCorner.y);
  }
  const cov = Math.max(0, Math.min(1, maxX) - Math.max(-1, minX)) * Math.max(0, Math.min(1, maxY) - Math.max(-1, minY)) / 4;
  const distance = camera.position.distanceTo(center);
  let occluder: string | null = null;
  const dir = center.clone().sub(camera.position);
  if (dir.lengthSq() > 1e-6) {
    probeRay.set(camera.position, dir.normalize());
    probeRay.far = distance;
    probeRay.camera = camera;
    // Only visible, opaque meshes outside the target; one at a time so an
    // exotic object's raycast (lines, sprites) cannot throw into the page.
    let nearest = Infinity;
    const hits: THREE.Intersection[] = [];
    scene.traverseVisible((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || isDescendant(mesh, target)) return;
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!mat || (mat.transparent && mat.opacity < 0.5) || mat.side === THREE.BackSide || !mat.visible) return;
      hits.length = 0;
      try { mesh.raycast(probeRay, hits); } catch { return; }
      for (const h of hits) {
        if (h.distance < nearest && h.distance <= distance) {
          nearest = h.distance;
          const chain = [mesh.name || mesh.type, mesh.parent?.name, mesh.parent?.parent?.name].filter(Boolean).join("<");
          occluder = `${chain}@${h.distance.toFixed(1)}m`;
        }
      }
    });
  }
  return {
    visible: effectivelyVisible(target),
    inFrustum: probeFrustum.intersectsBox(probeBox),
    cameraInside: localBox.isEmpty() ? probeBox.containsPoint(camera.position) : localBox.containsPoint(camera.position.clone().applyMatrix4(toTarget)),
    ndc: [+ndc.x.toFixed(3), +ndc.y.toFixed(3), +ndc.z.toFixed(4)],
    onScreen,
    screenCoverage: +cov.toFixed(4),
    distance: +distance.toFixed(2),
    occluder,
    center: [+center.x.toFixed(2), +center.y.toFixed(2), +center.z.toFixed(2)],
    size: [+size.x.toFixed(2), +size.y.toFixed(2), +size.z.toFixed(2)],
  };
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
      vehiclePose: (id) => {
        const box = PARKED_VEHICLE_WALLS.find((w) => w.id === "parked-" + id)?.oriented;
        return box ? { x: box.cx, z: box.cz, heading: box.angle, halfWidth: box.halfX, halfLength: box.halfZ } : null;
      },
      wallsNear: (x, z, radius) => cameraRuntime.boom.walls.filter((w) => isPointBlocked({ x, z }, radius, [w])).map((w) => w.id),
      cameraBlockers: () => {
        const b = cameraRuntime.boom;
        const blockers = b.walls
          .map((w) => ({ id: w.id, fraction: safeCameraFraction(b.pivot, b.desired, [w]), height: w.height }))
          .filter((w) => w.fraction < 1)
          .sort((p, q) => p.fraction - q.fraction);
        return { safe: b.safe, blockers: blockers.slice(0, 6) };
      },
      state: () => ({
        player: { ...playerRuntime.locomotion, speed: playerRuntime.speed },
        camera: { yaw: cameraRuntime.yaw, pitch: cameraRuntime.pitch, mode: cameraRuntime.mode,
          position: { x: camera.position.x, y: camera.position.y, z: camera.position.z } },
        vehicle: { ...vehicleRuntime },
        lifecycle: { phase: lifecycleRuntime.state.phase, vehicleId: lifecycleRuntime.state.vehicleId, seat: +lifecycleRuntime.pose.seat.toFixed(3), door: +lifecycleRuntime.pose.door.toFixed(3), exitPending: lifecycleRuntime.exitPending, exitBlocked: lifecycleRuntime.exitBlocked, ...lifecycleRuntime.counts },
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
      visibility: (names) => Object.fromEntries(names.map((n) => [n, probeVisibility(scene, camera, n)])),
    };
    return () => {
      delete window.__WORLD_DEBUG__;
    };
  }, [gl, camera, scene]);
  return null;
}
