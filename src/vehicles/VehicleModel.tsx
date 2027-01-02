"use client";

import { useEffect, useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { CAR_FAR_LOD_DISTANCE, VEHICLE_MODELS, type VehicleModelId } from "./vehicleConfig";
import { buildCarPrototype, instantiateCar } from "./realisticCar";

/**
 * buildCarPrototype faces every model along local −Z, while this project's
 * heading convention is forward = (sin h, cos h) (+Z at heading 0) — so
 * every model is yawed 180° inside its instance group.
 */
const MODEL_FORWARD_OFFSET = Math.PI;

/** Animated parts exposed to the drive loop. */
export interface VehicleRig {
  frontWheels: THREE.Object3D[];
  rearWheels: THREE.Object3D[];
  /** Pitch/roll targets (one per LOD level for realistic models). */
  bodies: THREE.Object3D[];
  /** Driver's door pivots (one per LOD level that has the door). */
  doors: THREE.Object3D[];
  /** Steering wheel pivots (close meshes only). */
  steering: THREE.Object3D[];
}

export function VehicleModel({
  model,
  onRig,
  paint,
  hero = false,
  lowDetail = false,
}: {
  model: VehicleModelId;
  onRig?: (rig: VehicleRig | null) => void;
  /** Body colour. Omitted (or a livery model): keep the authored paint. */
  paint?: string;
  /** Use the full-detail mesh up close (player car on HIGH/ULTRA). */
  hero?: boolean;
  /** LOW preset: draw only the far mesh (28k triangles) at every distance. */
  lowDetail?: boolean;
}) {
  const definition = VEHICLE_MODELS[model];
  return <RealisticVehicle model={model} onRig={onRig} paint={definition.livery ? undefined : paint} hero={hero} lowDetail={lowDetail} />;
}

/**
 * Realistic car: near/mid mesh up close, far LOD beyond CAR_FAR_LOD_DISTANCE.
 * On LOW the far mesh is the only level: the 79k-triangle mid mesh right in
 * front of the chase camera cost LOW about a third of its driving frame rate.
 */
function RealisticVehicle({ model, onRig, paint, hero, lowDetail }: { model: VehicleModelId; onRig?: (rig: VehicleRig | null) => void; paint: string | undefined; hero: boolean; lowDetail: boolean }) {
  const lods = VEHICLE_MODELS[model].lods;
  const close = useGLTF(lowDetail ? lods.far : hero ? lods.near : lods.mid);
  const far = useGLTF(lods.far);
  const { lod, rig, owned } = useMemo(() => {
    const a = instantiateCar(buildCarPrototype(close.scene), paint);
    const b = lowDetail ? null : instantiateCar(buildCarPrototype(far.scene), paint);
    const lodObject = new THREE.LOD();
    lodObject.userData.vehicleModel = model;
    lodObject.addLevel(a.root, 0);
    if (b) lodObject.addLevel(b.root, CAR_FAR_LOD_DISTANCE);
    const levels = b ? [a, b] : [a];
    const bodies = levels.map((l) => l.body).filter((x): x is THREE.Object3D => x !== null);
    return {
      lod: lodObject,
      rig: {
        frontWheels: levels.flatMap((l) => l.frontWheels),
        rearWheels: levels.flatMap((l) => l.rearWheels),
        bodies,
        doors: levels.map((l) => l.door).filter((x): x is THREE.Object3D => x !== null),
        steering: levels.map((l) => l.steering).filter((x): x is THREE.Object3D => x !== null),
      } as VehicleRig,
      owned: levels.flatMap((l) => l.owned),
    };
  }, [close, far, paint, lowDetail, model]);

  useEffect(() => {
    onRig?.(rig);
    return () => {
      onRig?.(null);
      for (const m of owned) m.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rig, owned]);

  return (
    <group rotation={[0, MODEL_FORWARD_OFFSET, 0]}>
      <primitive object={lod} />
    </group>
  );
}

/** Start downloading the meshes a preset will draw (LOW draws only the far LODs). */
export function preloadVehicleModels(lowDetail = false): void {
  for (const def of Object.values(VEHICLE_MODELS)) {
    if (!lowDetail) useGLTF.preload(def.lods.mid);
    useGLTF.preload(def.lods.far);
  }
}
