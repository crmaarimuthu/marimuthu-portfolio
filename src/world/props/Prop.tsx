"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { mergeScene } from "@/engine/assets/mergeModel";

/**
 * Poly Haven CC0 props (tools/fetch-polyhaven-models.mjs,
 * public/models/props/manifest.json). Each model is merged to one mesh per
 * material; props are meant to sit inside a StreamedRegion so they download
 * and compile only when the player is near.
 */
export type PropId =
  | "Sofa_01" | "ArmChair_01" | "modern_coffee_table_01" | "dining_table" | "Television_01" | "Shelf_01"
  | "potted_plant_04" | "Ottoman_01" | "hanging_picture_frame_01" | "CoffeeCart_01" | "bar_chair_round_01"
  | "WoodenTable_02" | "CashRegister_01" | "ceramic_vase_01" | "metal_office_desk" | "modern_arm_chair_01"
  | "classic_laptop" | "office_notepads" | "steel_frame_shelves_01" | "metal_trash_can" | "planter_box_01"
  | "exterior_aircon_unit";

export const propUrl = (id: PropId) => `/models/props/${id}.glb`;

export function Prop({ id, position, rotationY = 0, scale = 1, shadows = true }: {
  id: PropId;
  position: [number, number, number];
  rotationY?: number;
  scale?: number;
  shadows?: boolean;
}) {
  const gltf = useGLTF(propUrl(id));
  const merged = useMemo(() => mergeScene(gltf.scene), [gltf]);
  return (
    <group position={position} rotation={[0, rotationY, 0]} scale={scale}>
      {merged.parts.map((p, i) => (
        <mesh key={i} geometry={p.geometry} material={p.material} castShadow={shadows} receiveShadow />
      ))}
    </group>
  );
}

/** Many copies of one prop: one InstancedMesh (one draw call) per material. */
export function InstancedProp({ id, transforms, shadows = true }: {
  id: PropId;
  transforms: Array<{ x: number; y?: number; z: number; rotationY?: number; scale?: number }>;
  shadows?: boolean;
}) {
  const gltf = useGLTF(propUrl(id));
  const merged = useMemo(() => mergeScene(gltf.scene), [gltf]);
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const mesh of refs.current) {
      if (!mesh) continue;
      transforms.forEach((t, i) => {
        const s = t.scale ?? 1;
        m.compose(new THREE.Vector3(t.x, t.y ?? 0, t.z), q.setFromAxisAngle(up, t.rotationY ?? 0), new THREE.Vector3(s, s, s));
        mesh.setMatrixAt(i, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [transforms, merged]);
  return (
    <group>
      {merged.parts.map((p, i) => (
        <instancedMesh key={i} ref={(r) => { refs.current[i] = r; }} args={[p.geometry, p.material, transforms.length]} castShadow={shadows} receiveShadow />
      ))}
    </group>
  );
}
