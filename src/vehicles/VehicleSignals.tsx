"use client";
/* eslint-disable react-hooks/immutability -- R3F render resources (three.js lights, materials, camera, renderer) are imperative objects owned by this component and mutated in useFrame, outside React rendering; this is the documented react-three-fiber pattern. */

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { VEHICLE_MODELS, type VehicleModelId } from "./vehicleConfig";
import type { VehicleState } from "./vehiclePhysics";
import { vehicleRuntime } from "./vehicleRuntime";
import { environmentRuntime } from "@/world/environment/environmentRuntime";

/**
 * Vehicle lamps as emissive HDR materials (toneMapped=false so they exceed
 * 1.0 and feed selective bloom): headlights, tail/brake lights, reverse
 * lights and auto indicators.
 *
 * Deliberately *no* per-vehicle dynamic lights: the previous build gave
 * every parked car a PointLight (intensity 0 when off — but three.js still
 * evaluates every light in every fragment), one of the root causes of the
 * 3–10 FPS baseline. Real illumination comes from one pooled headlight
 * spot for the player's car (PlayerHeadlight) and the world LightPool.
 */
export function VehicleSignals({ instanceId, model, getMotion }: {
  instanceId: string;
  model: VehicleModelId;
  getMotion: () => VehicleState | undefined;
}) {
  const length = VEHICLE_MODELS[model].length;
  const bike = model === "motorcycle";
  const halfWidth = bike ? 0.0 : Math.min(0.72, length * 0.155);
  const height = bike ? 0.95 : 0.72;
  const mats = useMemo(() => ({
    head: new THREE.MeshStandardMaterial({ color: "#e8f2ff", emissive: "#fff3dc", emissiveIntensity: 0, toneMapped: false, roughness: 0.1 }),
    tail: new THREE.MeshStandardMaterial({ color: "#5a0d12", emissive: "#ff1a26", emissiveIntensity: 0.3, toneMapped: false, roughness: 0.3 }),
    reverse: new THREE.MeshStandardMaterial({ color: "#d9d9d9", emissive: "#ffffff", emissiveIntensity: 0, toneMapped: false, roughness: 0.2 }),
    indicatorL: new THREE.MeshStandardMaterial({ color: "#6b3c05", emissive: "#ff9a1a", emissiveIntensity: 0, toneMapped: false }),
    indicatorR: new THREE.MeshStandardMaterial({ color: "#6b3c05", emissive: "#ff9a1a", emissiveIntensity: 0, toneMapped: false }),
  }), []);
  useEffect(() => () => { for (const m of Object.values(mats)) m.dispose(); }, [mats]);

  const groupRef = useRef<THREE.Group>(null);
  useFrame((state) => {
    const active = vehicleRuntime.drivingId === instanceId;
    // The realistic models carry their own (unlit) lamp lenses; the overlay
    // is only drawn on the driven vehicle, where the lamps switch.
    if (groupRef.current) groupRef.current.visible = active;
    if (!active) return;
    const motion = getMotion();
    const night = environmentRuntime.nightFactor;
    const headOn = active ? vehicleRuntime.headlights : false;
    mats.head.emissiveIntensity = headOn ? 6 : active ? 0.6 : 0;
    const braking = active && Boolean(motion?.braking);
    mats.tail.emissiveIntensity = braking ? 9 : (headOn || (active && night > 0.2)) ? 2.2 : active ? 0.8 : 0.12;
    const reversing = active && motion !== undefined && motion.gear < 0 && motion.speed < -0.1;
    mats.reverse.emissiveIntensity = reversing ? 6 : 0;
    // Auto indicators while turning slowly (junctions / parking), 1.5 Hz blink.
    const steer = motion?.steerAngle ?? 0;
    const blink = Math.sin(state.clock.elapsedTime * Math.PI * 3) > 0 ? 7 : 0;
    const signalling = active && Math.abs(motion?.speed ?? 0) < 9 && Math.abs(steer) > 0.18;
    mats.indicatorL.emissiveIntensity = signalling && steer < 0 ? blink : 0;
    mats.indicatorR.emissiveIntensity = signalling && steer > 0 ? blink : 0;
  });

  // Just proud of the measured bumpers (models are authored at real size).
  const frontZ = length * 0.5 - 0.06;
  const backZ = -length * 0.5 + 0.06;
  // Group space: forward +Z, vehicle right is −X.
  const sides = bike ? [0] : [-1, 1];
  return (
    <group ref={groupRef} visible={false}>
      {sides.map((side) => (
        <group key={side}>
          <mesh position={[side * halfWidth, height, frontZ]} material={mats.head}>
            <boxGeometry args={[bike ? 0.16 : 0.32, bike ? 0.12 : 0.13, 0.05]} />
          </mesh>
          <mesh position={[side * halfWidth, height + 0.05, backZ]} material={mats.tail}>
            <boxGeometry args={[bike ? 0.12 : 0.3, 0.11, 0.05]} />
          </mesh>
          {!bike && (
            <mesh position={[side * (halfWidth - 0.24), height + 0.05, backZ - 0.005]} material={mats.reverse}>
              <boxGeometry args={[0.09, 0.07, 0.05]} />
            </mesh>
          )}
          {!bike && (
            <mesh position={[side * (halfWidth + 0.13), height - 0.02, frontZ - 0.02]} material={side > 0 ? mats.indicatorL : mats.indicatorR}>
              <boxGeometry args={[0.08, 0.06, 0.05]} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}
