"use client";
/* eslint-disable react-hooks/immutability -- R3F render resources (three.js lights, materials, camera, renderer) are imperative objects owned by this component and mutated in useFrame, outside React rendering; this is the documented react-three-fiber pattern. */

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { environmentRuntime } from "@/world/environment/environmentRuntime";

/**
 * Light pooling for forward rendering.
 *
 * three.js evaluates *every* light in the scene for every lit fragment,
 * and changing the light count recompiles all shaders. The previous build
 * kept ~19 point lights alive at all times (one per parked car, two per
 * house, bus shelters, landmark) which made the GPU fragment-bound
 * (≈3–10 FPS on Intel UHD 620 at 1600×900).
 *
 * Instead, light sources register as *emitters* (cheap data), and a
 * constant number K of real PointLights is re-targeted ~5×/s to the K
 * emitters nearest the camera, cross-fading intensity so reassignment is
 * invisible. Everything else glows via emissive HDR materials + bloom.
 */
export interface LightEmitter {
  id: string;
  x: number;
  y: number;
  z: number;
  color: string;
  intensity: number;
  distance: number;
  /** 0..1 activation; default: on at night (streetlights). */
  activation?: () => number;
}

const emitters = new Map<string, LightEmitter>();

export function registerLightEmitter(e: LightEmitter): () => void {
  emitters.set(e.id, e);
  return () => {
    if (emitters.get(e.id) === e) emitters.delete(e.id);
  };
}

export function useLightEmitters(list: LightEmitter[]): void {
  useEffect(() => {
    const offs = list.map(registerLightEmitter);
    return () => offs.forEach((off) => off());
  }, [list]);
}

export const nightActivation = () => THREE.MathUtils.smoothstep(environmentRuntime.nightFactor, 0.15, 0.6);
export const alwaysOn = () => 1;

/** Pure selection, unit-tested: K highest-scoring active emitters near the viewer. */
export function selectEmitters(
  all: Iterable<LightEmitter>,
  viewer: { x: number; y: number; z: number },
  k: number,
): Array<{ emitter: LightEmitter; weight: number }> {
  if (k <= 0) return [];
  const scored: Array<{ emitter: LightEmitter; weight: number; score: number }> = [];
  for (const e of all) {
    const weight = e.activation ? e.activation() : nightActivation();
    if (weight <= 0.01) continue;
    const d = Math.hypot(e.x - viewer.x, e.y - viewer.y, e.z - viewer.z);
    if (d > e.distance + 45) continue;
    scored.push({ emitter: e, weight, score: d / Math.max(0.5, e.distance) });
  }
  scored.sort((a, b) => a.score - b.score);
  return scored.slice(0, k).map(({ emitter, weight }) => ({ emitter, weight }));
}

export function LightPool({ size }: { size: number }) {
  const camera = useThree((s) => s.camera);
  const lights = useMemo(() => Array.from({ length: size }, () => {
    const l = new THREE.PointLight("#ffffff", 0, 10, 2);
    l.castShadow = false;
    return l;
  }), [size]);
  const assigned = useRef<Array<{ id: string | null; target: number; base: number }>>([]);
  const clock = useRef(1);

  useEffect(() => {
    assigned.current = lights.map(() => ({ id: null, target: 0, base: 0 }));
    return () => lights.forEach((l) => l.dispose());
  }, [lights]);

  useFrame((_, dt) => {
    if (!lights.length) return;
    clock.current += dt;
    if (clock.current > 0.2) {
      clock.current = 0;
      const chosen = selectEmitters(emitters.values(), camera.position, lights.length);
      const chosenIds = new Set(chosen.map((c) => c.emitter.id));
      // Keep stable slots for emitters that remain selected; fade others out.
      const slots = assigned.current;
      for (const slot of slots) if (slot.id && !chosenIds.has(slot.id)) slot.target = 0;
      for (const { emitter, weight } of chosen) {
        const existing = slots.findIndex((s) => s.id === emitter.id);
        if (existing >= 0) {
          slots[existing].target = weight * emitter.intensity;
          continue;
        }
        const free = slots.findIndex((s) => s.id === null || (s.target === 0 && lights[slots.indexOf(s)].intensity < 0.05));
        if (free < 0) continue;
        const l = lights[free];
        l.position.set(emitter.x, emitter.y, emitter.z);
        l.color.set(emitter.color);
        l.distance = emitter.distance;
        l.intensity = 0;
        slots[free] = { id: emitter.id, target: weight * emitter.intensity, base: emitter.intensity };
      }
    }
    const k = 1 - Math.exp(-6 * dt);
    lights.forEach((l, i) => {
      const slot = assigned.current[i];
      if (!slot) return;
      l.intensity += (slot.target - l.intensity) * k;
      if (slot.target === 0 && l.intensity < 0.02) {
        l.intensity = 0;
        slot.id = null;
      }
    });
  });

  return (
    <group>
      {lights.map((l, i) => <primitive key={i} object={l} />)}
    </group>
  );
}
