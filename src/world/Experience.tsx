"use client";

import { WorldParticles } from "@/world/effects/WorldParticles";
import { streamingRuntime } from "@/engine/streaming/StreamedRegion";
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { PlayerCapsule } from "@/player/PlayerCapsule";
import { CameraController } from "@/player/CameraController";
import { MouseLookController } from "@/player/MouseLookController";
import { InteractionController } from "@/player/InteractionController";
import type { PlayerTransform } from "@/player/playerMovement";
import { emptyInputState, type InputManager, type InputState } from "@/engine/input/InputManager";
import { useKeyboardInput } from "@/engine/input/useKeyboardInput";
import { OfficeExterior } from "./office/OfficeExterior";
import { OfficeInterior } from "./office/OfficeInterior";
import { OfficeStructure } from "./office/OfficeStructure";
import { useOfficeMaterials } from "./office/OfficeMaterials";
import { useOfficeCollisionWalls } from "./office/useOfficeRuntime";
import { resolveOfficeZone } from "./office/officeLayout";
import { useOfficeStore } from "@/state/useOfficeStore";
import { useNpcStore } from "@/state/useNpcStore";
import { useVehicleStore } from "@/state/useVehicleStore";
import { OfficeNpcPopulation } from "./office/npc/OfficeNpcPopulation";
import { CityEnvironment } from "./city/CityEnvironment";
import { WalkableDistrict } from "./city/WalkableDistrict";
import { WALKABLE_PROPERTIES, WALKABLE_WALLS, WALKABLE_VEHICLE_BLOCKERS, isInsideProperty } from "./city/walkableLayout";
import { useCityTravelStore } from "@/state/useCityTravelStore";
import { CityPedestrians } from "./city/CityPedestrians";
import { TrafficVehicles, TRAFFIC_COLLISION_WALLS } from "./city/TrafficVehicles";
import { StreetLife, STREET_PROP_WALLS } from "./city/StreetLife";
import { buildCityCollisionWalls } from "./city/cityLayout";
import { CityVehicles, PARKED_VEHICLE_WALLS } from "@/vehicles/CityVehicles";
import type { QualityProfile } from "@/config/quality";
import { useGameStore } from "@/state/useGameStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import { WorldDebugBridge } from "./WorldDebugBridge";
import { WorldAudio } from "@/engine/audio/WorldAudio";
import * as THREE from "three";
import type { CollisionWall } from "./office/collision";
import { WorldEnvironment } from "./environment/WorldEnvironment";
import { Rain } from "./environment/Rain";
import { Ocean } from "./environment/Ocean";
import { Vegetation } from "./environment/Vegetation";
import { Terrain } from "./terrain/TerrainMesh";
import { SEA_WALL_Z } from "./terrain/terrain";
import { CITY_LIGHT_EMITTERS } from "./city/cityLightEmitters";
import { LightPool, useLightEmitters } from "@/engine/rendering/LightPool";
import { environmentRuntime } from "./environment/environmentRuntime";
import { PostFX } from "@/engine/postprocessing/PostFX";
import { DynamicResolution } from "@/engine/performance/DynamicResolution";
import { ShaderWarmup } from "@/engine/rendering/ShaderWarmup";
import { setMaterialAnisotropy } from "@/engine/materials/materialLibrary";

/** Invisible shoreline limit: the player can wade in ankle-deep surf but not swim out. */
const SEA_WALL: CollisionWall = {
  id: "sea-wall",
  bounds: { minX: -400, maxX: 400, minZ: SEA_WALL_Z, maxZ: SEA_WALL_Z + 3 },
  active: true,
  height: 0,
};

const RAIN_BY_LEVEL = { LOW: [1200, 0], MEDIUM: [3500, 0], HIGH: [7000, 160], ULTRA: [12000, 320] } as const;

const EMPTY_INPUT: InputState = emptyInputState();

export function Experience({
  inputManager,
  reducedMotion = false,
  quality,
  baseDpr = 1,
}: {
  inputManager: InputManager;
  reducedMotion?: boolean;
  quality: QualityProfile;
  baseDpr?: number;
}) {
  const gl = useThree((s) => s.gl);
  useKeyboardInput(inputManager, gl.domElement);
  const bindings = useSettingsStore((s) => s.bindings);
  useEffect(() => inputManager.setBindings(bindings), [inputManager, bindings]);
  const paused = useGameStore((s) => s.paused);
  const mapOpen = useGameStore((s) => s.mapOpen);
  useEffect(() => inputManager.setSuspended(paused || mapOpen), [inputManager, paused, mapOpen]);
  const transformRef = useRef<PlayerTransform>({ x: 0, z: 0, heading: 0 });
  const inputStateRef = useRef<InputState>(emptyInputState());
  const lastZoneRef = useRef<string | null>(null);
  const lastPropertyRef = useRef<string | null>(null);
  const cameraYawRef = useRef(0);
  const teleportRef = useRef<PlayerTransform | null>(null);
  const telemetryClock = useRef(0);

  const materials = useOfficeMaterials();
  const officeWalls = useOfficeCollisionWalls();
  const collisionWalls = useMemo(
    () => [...officeWalls, ...buildCityCollisionWalls(), ...WALKABLE_WALLS, ...TRAFFIC_COLLISION_WALLS, ...STREET_PROP_WALLS, ...PARKED_VEHICLE_WALLS, SEA_WALL],
    [officeWalls],
  );
  const vehicleCollisionWalls = useMemo(() => [...collisionWalls, ...WALKABLE_VEHICLE_BLOCKERS], [collisionWalls]);
  useLightEmitters(CITY_LIGHT_EMITTERS);
  useEffect(() => setMaterialAnisotropy(quality.anisotropy), [quality.anisotropy]);
  useEffect(() => { streamingRuntime.halfFloat = quality.postProcessingAllowed; }, [quality.postProcessingAllowed]);
  useEffect(() => { environmentRuntime.streetFill = quality.lightPoolSize === 0 ? 1 : quality.lightPoolSize < 4 ? 0.5 : 0; }, [quality.lightPoolSize]);
  const focusPoint = useRef(new THREE.Vector3());
  const setZone = useOfficeStore((s) => s.setZone);
  const workstationActive = useOfficeStore((s) => s.workstation.mode === "ACTIVE");
  const dialogueActive = useNpcStore((s) => s.dialogue !== null);
  const driving = useVehicleStore((s) => s.drivingVehicleId !== null);

  // Subscribed first (Experience mounts before its children), so this
  // consumes the frame's input state before PlayerCapsule/
  // InteractionController read the cached value below.
  useFrame((_, dt) => {
    const input = inputManager.consumeFrameState(dt);
    inputStateRef.current = input;
    const game = useGameStore.getState();
    if (input.pausePressed) game.togglePaused();
    if (input.mapTogglePressed) game.toggleMap();

    const zone = resolveOfficeZone(transformRef.current.x, transformRef.current.z);
    if (zone !== lastZoneRef.current) {
      lastZoneRef.current = zone;
      setZone(zone);
    }
    // On-foot HUD telemetry at 10 Hz (CityVehicles writes it while driving).
    telemetryClock.current += dt;
    if (!useVehicleStore.getState().drivingVehicleId && telemetryClock.current > 0.1) {
      telemetryClock.current = 0;
      const t = transformRef.current;
      game.setTelemetry({ speedKmh: 0, x: t.x, z: t.z, heading: t.heading });
    }
    const property = WALKABLE_PROPERTIES.find((p) => isInsideProperty(p.id, transformRef.current.x, transformRef.current.z))?.id ?? null;
    environmentRuntime.interiorFill = property && quality.lightPoolSize === 0 ? 1 : 0;
    if (property !== lastPropertyRef.current) {
      lastPropertyRef.current = property;
      useCityTravelStore.getState().setCurrentProperty(property);
    }
  });

  const getInputState = () => inputStateRef.current;
  const getPlayerTransform = () => transformRef.current;

  // City density scales down on the low-end profile (see docs/PERFORMANCE.md).
  const lowQuality = quality.level === "LOW";

  const getFocusPoint = () => focusPoint.current.set(transformRef.current.x, 1.4, transformRef.current.z);
  const [rainCount, splashCount] = RAIN_BY_LEVEL[quality.level];

  return (
    <>
      <WorldEnvironment quality={quality} getFocus={getPlayerTransform} />
      <LightPool size={quality.lightPoolSize} />
      <Terrain segments={lowQuality ? 128 : quality.level === "MEDIUM" ? 192 : 256} />
      <Ocean quality={quality.waterQuality} reflectionScale={quality.reflectionScale} />
      {quality.particleBudget > 0 && <WorldParticles budget={quality.particleBudget} />}
      <Vegetation density={quality.vegetationDensity} nearDistance={lowQuality ? 60 : quality.level === "MEDIUM" ? 85 : 120} farDistance={lowQuality ? 260 : quality.level === "MEDIUM" ? 380 : Infinity} shadows={quality.shadows} />
      <Rain count={rainCount} splashes={splashCount} />
      <CityEnvironment />
      <WalkableDistrict getPlayerTransform={getPlayerTransform} />
      <StreetLife />
      <OfficeExterior materials={materials} />
      <OfficeStructure materials={materials} />
      <OfficeInterior materials={materials} quality={quality} />
      <OfficeNpcPopulation qualityLevel={quality.level} />
      <CityPedestrians walkerCount={quality.pedestrianCount} />
      <TrafficVehicles count={quality.trafficCount} lowDetail={quality.level === "LOW"} />

      {/* Always visible: while driving the player sits in the vehicle
          (CityVehicles attaches it, PersonAvatar solves the seated pose). */}
      <group>
        <PlayerCapsule
          getInputState={driving ? () => EMPTY_INPUT : getInputState}
          getCameraYaw={() => cameraYawRef.current}
          collisionWalls={collisionWalls}
          consumeTeleport={() => {
            const travel = useCityTravelStore.getState().consumeTravel();
            const t = travel ?? teleportRef.current;
            teleportRef.current = null;
            return t;
          }}
          onTransformChange={(t) => {
            if (!driving) transformRef.current = t;
          }}
        />
      </group>
      <CityVehicles
        heroDetail={quality.level === "HIGH" || quality.level === "ULTRA"}
        lowDetail={quality.level === "LOW"}
        getInputState={getInputState}
        getPlayerTransform={getPlayerTransform}
        collisionWalls={vehicleCollisionWalls}
        onDrivingTransform={(t) => {
          transformRef.current = t;
        }}
        requestPlayerTeleport={(t) => {
          teleportRef.current = t;
          transformRef.current = t;
        }}
      />
      {!driving && (
        <InteractionController
          getInputState={getInputState}
          getPlayerTransform={getPlayerTransform}
          collisionWalls={collisionWalls}
        />
      )}
      <CameraController
        getTransform={getPlayerTransform}
        getInputState={getInputState}
        onYawChange={(yaw) => {
          cameraYawRef.current = yaw;
        }}
        reducedMotion={reducedMotion}
        collisionWalls={collisionWalls}
      />
      <MouseLookController inputManager={inputManager} enabled={!workstationActive && !dialogueActive && !paused && !mapOpen}
        onUnexpectedUnlock={() => useGameStore.getState().setPaused(true)} />
      <WorldDebugBridge />
      <WorldAudio />
      <DynamicResolution baseDpr={baseDpr} minScale={quality.minRenderScale} level={quality.level} />
      <PostFX quality={quality} getFocusPoint={getFocusPoint} />
      {/* Last: its effect runs after every sibling has committed. */}
      <ShaderWarmup offscreenHalfFloat={quality.postProcessingAllowed} />
    </>
  );
}
