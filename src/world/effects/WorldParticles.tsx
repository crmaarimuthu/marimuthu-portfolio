"use client";
/* eslint-disable react-hooks/immutability -- the particle pool, material uniforms and points object are imperative three.js resources mutated in useFrame (the react-three-fiber pattern used across the world). */

import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ParticlePool, PARTICLE_KIND, createParticleMaterial } from "./particlePool";
import { vehicleRuntime } from "@/vehicles/vehicleRuntime";
import { environmentRuntime } from "@/world/environment/environmentRuntime";
import { BEACH_SLOPE, BEACH_START_Z, WATER_LEVEL, distanceOutsidePlateau, groundHeightAt } from "@/world/terrain/terrain";
import { useSettingsStore } from "@/state/useSettingsStore";

/** Where the still-water line meets the beach. */
const SHORE_Z = BEACH_START_Z + -WATER_LEVEL / BEACH_SLOPE;

export const particleStats = { emitted: 0, alive: 0 };

/**
 * Dust, spray, mist and tyre smoke on one GPU particle pool:
 * - dust behind the driven vehicle on sand and off-road ground,
 * - road spray from the tyres when surfaces are wet,
 * - tyre smoke under heavy wheel slip,
 * - sea spray and drifting mist along the breaking shoreline near the camera.
 */
export function WorldParticles({ budget }: { budget: number }) {
  const { camera, size, gl } = useThree();
  const pool = useMemo(() => new ParticlePool(budget), [budget]);
  const material = useMemo(() => createParticleMaterial(), []);
  const points = useMemo(() => {
    const p = new THREE.Points(pool.geometry, material);
    p.frustumCulled = false;
    p.name = "layer:particles";
    p.renderOrder = 2;
    return p;
  }, [pool, material]);
  useEffect(() => () => { pool.dispose(); material.dispose(); }, [pool, material]);

  const acc = useMemo(() => ({ vehicle: 0, shore: 0, stats: 0, rng: 1 }), []);
  const rand = () => {
    acc.rng = (acc.rng * 16807) % 2147483647;
    return acc.rng / 2147483647;
  };

  useFrame((state, dt) => {
    const enabled = useSettingsStore.getState().graphics.particles;
    points.visible = enabled;
    if (!enabled || dt <= 0) return;
    const time = state.clock.elapsedTime;
    const u = material.uniforms;
    u.uTime.value = time;
    const e = environmentRuntime;
    const day = 1 - e.nightFactor;
    u.uLight.value.setRGB(0.12 + 0.88 * day, 0.13 + 0.85 * day, 0.17 + 0.8 * day);
    // Wind blows roughly along +x / -z (matches the cloud drift).
    u.uWind.value.set(0.8 + 2.2 * e.wind, 0, -0.4 - 1.2 * e.wind);
    u.uPixelScale.value = (size.height * gl.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov / 2)));

    // --- Vehicle: dust / spray / smoke from the rear wheels.
    const v = vehicleRuntime;
    if (v.drivingId) {
      const speed = Math.abs(v.speed);
      const offRoad = distanceOutsidePlateau(v.x, v.z) > 2 || v.z > BEACH_START_Z - 3;
      const wet = e.wetness > 0.25 && !offRoad;
      const slip = v.tireSlip;
      let rate = 0;
      let kind: number = PARTICLE_KIND.dust;
      if (slip > 0.35 && speed > 1.5) { rate = 60 * Math.min(1, slip); kind = PARTICLE_KIND.smoke; }
      else if (offRoad && speed > 2.5) { rate = Math.min(90, speed * 6); kind = PARTICLE_KIND.dust; }
      else if (wet && speed > 6) { rate = Math.min(120, speed * 5 * e.wetness); kind = PARTICLE_KIND.spray; }
      acc.vehicle += rate * dt;
      const h = v.heading;
      const fx = Math.sin(h), fz = Math.cos(h);
      const rx = -fz, rz = fx;
      while (acc.vehicle >= 1) {
        acc.vehicle -= 1;
        const side = rand() < 0.5 ? -0.8 : 0.8;
        const bx = v.x - fx * 1.35 + rx * side;
        const bz = v.z - fz * 1.35 + rz * side;
        const back = kind === PARTICLE_KIND.spray ? 0.35 : 0.15;
        pool.emit({
          x: bx + (rand() - 0.5) * 0.3, y: groundHeightAt(bx, bz) + 0.15, z: bz + (rand() - 0.5) * 0.3,
          vx: -fx * speed * back + (rand() - 0.5) * 1.2, vy: kind === PARTICLE_KIND.spray ? 1.6 + rand() : 0.6 + rand() * 0.8, vz: -fz * speed * back + (rand() - 0.5) * 1.2,
          life: kind === PARTICLE_KIND.spray ? 0.9 : kind === PARTICLE_KIND.smoke ? 2.4 : 2.0 + rand(),
          size: kind === PARTICLE_KIND.spray ? 0.35 : kind === PARTICLE_KIND.smoke ? 1.0 : 0.9,
          kind: kind as 0 | 1 | 2 | 3,
        }, time);
      }
    }

    // --- Shoreline sea spray + mist near the camera.
    const cz = camera.position.z;
    if (Math.abs(cz - SHORE_Z) < 220) {
      acc.shore += (14 + 26 * e.wind) * dt;
      while (acc.shore >= 1) {
        acc.shore -= 1;
        const x = camera.position.x + (rand() - 0.5) * 140;
        const z = SHORE_Z + rand() * 7;
        const mist = rand() < 0.45;
        pool.emit({
          x, y: WATER_LEVEL + 0.1, z,
          vx: (rand() - 0.5) * 0.6, vy: mist ? 0.25 + rand() * 0.3 : 1.2 + rand() * 1.6, vz: -0.4 - rand() * 0.6,
          life: mist ? 6 + rand() * 3 : 1.1 + rand() * 0.6,
          size: mist ? 3.5 + rand() * 3 : 0.8 + rand() * 0.6,
          kind: mist ? PARTICLE_KIND.mist : PARTICLE_KIND.spray,
        }, time);
      }
    }
    pool.flush();

    acc.stats += dt;
    if (acc.stats > 1) {
      acc.stats = 0;
      particleStats.emitted = pool.emitted;
      particleStats.alive = pool.aliveAt(time);
    }
  });

  return <primitive object={points} />;
}
