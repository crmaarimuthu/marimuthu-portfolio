"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { InputState } from "@/engine/input/InputManager";
import { useVehicleStore } from "@/state/useVehicleStore";
import { VEHICLE_MODELS, type VehicleModelId } from "./vehicleConfig";
import type { VehicleState } from "./vehiclePhysics";

/** Small original lighting detail, layered over the existing licensed models. */
export function VehicleSignals({ instanceId, model, getInputState, getMotion }:{
  instanceId: string;
  model: VehicleModelId;
  getInputState: () => InputState;
  getMotion: () => VehicleState | undefined;
}) {
  const length = VEHICLE_MODELS[model].length;
  const halfWidth = model === "motorcycle" ? 0.15 : Math.min(0.85, length * 0.16);
  const height = model === "motorcycle" ? 0.65 : 0.78;
  const lamp = useRef<THREE.PointLight>(null);
  const materialsRef = useRef<{ front: THREE.MeshStandardMaterial; back: THREE.MeshStandardMaterial } | null>(null);
  const front = useMemo(() => new THREE.MeshStandardMaterial({
    color: "#cfe9f4", emissive: "#bbddff", emissiveIntensity: 0.08,
    metalness: 0.12, roughness: 0.24,
  }), []);
  const back = useMemo(() => new THREE.MeshStandardMaterial({
    color: "#9f2229", emissive: "#ff202f", emissiveIntensity: 0.16,
    roughness: 0.28,
  }), []);
  useEffect(() => {
    materialsRef.current = { front, back };
    return () => {
      materialsRef.current = null;
      front.dispose();
      back.dispose();
    };
  }, [front, back]);

  useFrame(() => {
    const active = useVehicleStore.getState().drivingVehicleId === instanceId;
    const state = getMotion();
    const input = getInputState();
    const braking = active && Boolean(state) && state!.speed > 0.2 && input.moveY < -0.12;
    const materials = materialsRef.current;
    if (materials) {
      materials.front.emissiveIntensity = active ? 2.0 : 0.08;
      materials.back.emissiveIntensity = braking ? 3.6 : active ? 0.45 : 0.16;
    }
    if (lamp.current) lamp.current.intensity = active ? 5 : 0;
  });

  return (
    <group>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * halfWidth, height, length * 0.455]} material={front}>
            <boxGeometry args={[model === "motorcycle" ? 0.19 : 0.34, 0.19, 0.08]}/>
          </mesh>
          <mesh position={[side * halfWidth, height, -length * 0.455]} material={back}>
            <boxGeometry args={[model === "motorcycle" ? 0.14 : 0.33, 0.16, 0.09]}/>
          </mesh>
        </group>
      ))}
      <pointLight ref={lamp} color="#d9ebff" position={[0, height, length * 0.53]}
        intensity={0} distance={9} decay={2}/>
    </group>
  );
}
