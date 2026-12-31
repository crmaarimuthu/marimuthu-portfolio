"use client";

import { useEffect, useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { CAR_FAR_LOD_DISTANCE, VEHICLE_MODELS, type VehicleModelId } from "./vehicleConfig";
import { buildCarPrototype, instantiateCar } from "./realisticCar";

/**
 * Kenney's vehicle GLBs are authored facing local −Z, while this project's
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
}

/**
 * Physically based material upgrade for the Kenney atlas models:
 *  - body: MeshPhysicalMaterial with an automotive clearcoat layer
 *    (glossy lacquer over the atlas base colour) reflecting the sky IBL,
 *  - wheels: rough rubber (dark, non-metallic).
 * The motorcycle GLB references an external texture that the kit does not
 * ship, so it gets solid paint / chrome / rubber materials instead.
 */
function upgradeMaterials(root: THREE.Object3D, model: VehicleModelId, owned: THREE.Material[]): void {
  const bike = model === "motorcycle";
  const paintColor = new THREE.Color(bike ? "#8f1720" : "#ffffff");
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.castShadow = true;
    child.receiveShadow = true;
    const name = (child.name + " " + (child.parent?.name ?? "")).toLowerCase();
    const src = child.material as THREE.MeshStandardMaterial;
    const isWheel = name.includes("wheel");
    let mat: THREE.Material;
    if (isWheel) {
      mat = new THREE.MeshStandardMaterial({ map: bike ? null : src.map, color: bike ? "#1a1a1c" : "#ffffff", roughness: 0.86, metalness: 0.05 });
    } else if (bike && name.includes("fork")) {
      mat = new THREE.MeshStandardMaterial({ color: "#c9ccd1", metalness: 1, roughness: 0.18 });
    } else {
      mat = new THREE.MeshPhysicalMaterial({
        map: bike ? null : src.map,
        color: paintColor,
        metalness: 0.25,
        roughness: 0.38,
        clearcoat: 1,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.1,
      });
    }
    owned.push(mat);
    child.material = mat;
  });
}

export function VehicleModel({
  model,
  onRig,
  paint = "#8a0e16",
  hero = false,
  lowDetail = false,
}: {
  model: VehicleModelId;
  onRig?: (rig: VehicleRig | null) => void;
  /** Body colour for realistic models. */
  paint?: string;
  /** Use the full-detail mesh up close (player car on HIGH/ULTRA). */
  hero?: boolean;
  /** LOW preset: draw only the far mesh (28k triangles) at every distance. */
  lowDetail?: boolean;
}) {
  if (VEHICLE_MODELS[model].lods) return <RealisticVehicle model={model} onRig={onRig} paint={paint} hero={hero} lowDetail={lowDetail} />;
  return <KenneyVehicle model={model} onRig={onRig} />;
}

/**
 * Realistic car: near/mid mesh up close, far LOD beyond CAR_FAR_LOD_DISTANCE.
 * On LOW the far mesh is the only level: the 79k-triangle mid mesh right in
 * front of the chase camera cost LOW about a third of its driving frame rate.
 */
function RealisticVehicle({ model, onRig, paint, hero, lowDetail }: { model: VehicleModelId; onRig?: (rig: VehicleRig | null) => void; paint: string; hero: boolean; lowDetail: boolean }) {
  const lods = VEHICLE_MODELS[model].lods!;
  const close = useGLTF(lowDetail ? lods.far : hero ? lods.near : lods.mid);
  const far = useGLTF(lods.far);
  const { lod, rig, owned } = useMemo(() => {
    const a = instantiateCar(buildCarPrototype(close.scene), paint);
    const b = lowDetail ? null : instantiateCar(buildCarPrototype(far.scene), paint);
    const lodObject = new THREE.LOD();
    lodObject.addLevel(a.root, 0);
    if (b) lodObject.addLevel(b.root, CAR_FAR_LOD_DISTANCE);
    const levels = b ? [a, b] : [a];
    const bodies = levels.map((l) => l.body).filter((x): x is THREE.Object3D => x !== null);
    return {
      lod: lodObject,
      rig: { frontWheels: levels.flatMap((l) => l.frontWheels), rearWheels: levels.flatMap((l) => l.rearWheels), bodies } as VehicleRig,
      owned: levels.flatMap((l) => l.owned),
    };
  }, [close, far, paint, lowDetail]);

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

function KenneyVehicle({ model, onRig }: { model: VehicleModelId; onRig?: (rig: VehicleRig | null) => void }) {
  const definition = VEHICLE_MODELS[model];
  const gltf = useGLTF(definition.modelUrl);

  const { cloned, scale, yOffset, rig, owned } = useMemo(() => {
    const clonedScene = gltf.scene.clone(true);
    const ownedMaterials: THREE.Material[] = [];
    upgradeMaterials(clonedScene, model, ownedMaterials);
    const box = new THREE.Box3().setFromObject(clonedScene);
    const size = box.getSize(new THREE.Vector3());
    const longest = Math.max(size.x, size.z) || 1;
    const factor = definition.length / longest;
    const frontWheels: THREE.Object3D[] = [];
    const rearWheels: THREE.Object3D[] = [];
    let body: THREE.Object3D | null = null;
    clonedScene.traverse((o) => {
      const n = o.name.toLowerCase();
      if (n.startsWith("wheel-front")) frontWheels.push(o);
      else if (n.startsWith("wheel-back") || n.startsWith("wheel-rear")) rearWheels.push(o);
      else if (n === "body") body = o;
    });
    // The bike's fork carries the front wheel visually; steer the fork.
    if (model === "motorcycle") {
      const fork = clonedScene.getObjectByName("fork");
      if (fork) frontWheels.push(fork);
    }
    return { cloned: clonedScene, scale: factor, yOffset: -box.min.y * factor, rig: { frontWheels, rearWheels, bodies: body ? [body] : [] } as VehicleRig, owned: ownedMaterials };
  }, [gltf, definition.length, model]);

  useEffect(() => {
    onRig?.(rig);
    return () => {
      onRig?.(null);
      for (const m of owned) m.dispose();
    };
    // onRig is an inline callback; rig identity is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rig, owned]);

  return (
    <group rotation={[0, MODEL_FORWARD_OFFSET, 0]}>
      <primitive object={cloned} scale={scale} position={[0, yOffset, 0]} />
    </group>
  );
}

export function preloadVehicleModels(): void {
  for (const def of Object.values(VEHICLE_MODELS)) {
    if (def.lods) {
      useGLTF.preload(def.lods.mid);
      useGLTF.preload(def.lods.far);
    } else {
      useGLTF.preload(def.modelUrl);
    }
  }
}
