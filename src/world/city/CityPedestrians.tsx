"use client";

import { useMemo, useRef, useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { PersonAvatar } from "@/characters/avatar/PersonAvatar";
import { pickTintColor, type AvatarVariant } from "@/characters/avatar/avatarConfig";
import { PedestrianSim, type PedState } from "./pedestrianAI";
import { cityAgents, playerAgent } from "./cityAgents";
import { worldEvents } from "@/engine/core/worldEvents";

/**
 * City pedestrians (PedestrianSim, pedestrianAI.ts): sidewalk graph with
 * zebra crossings, gap acceptance before crossing, and local avoidance of
 * each other and the player. Both Renderpeople people walk and idle (their
 * clips are shared, see clipRetarget.ts), so walkers alternate variants.
 */
const STANDERS: Array<{ id: string; x: number; z: number; heading: number; variant: AvatarVariant }> = [
  { id: "stand-0", x: -10, z: -2, heading: Math.PI, variant: "sophia" },
  { id: "stand-1", x: 24, z: 9.8, heading: 0, variant: "nathan" },
  { id: "stand-2", x: -34, z: 9.8, heading: Math.PI / 3, variant: "sophia" },
];

export function CityPedestrians({ walkerCount = 8 }: { walkerCount?: number }) {
  const sim = useMemo(() => new PedestrianSim(walkerCount), [walkerCount]);
  const groups = useRef<Map<string, THREE.Group>>(new Map());
  // Horns startle nearby walkers (the player's is louder, so it reaches further).
  useEffect(() => {
    const offPlayer = worldEvents.on("horn", ({ active, x, z }) => {
      if (active) cityAgents.stats.startles += sim.startle(x, z, 14);
    });
    const offTraffic = worldEvents.on("traffic-horn", ({ x, z }) => {
      cityAgents.stats.startles += sim.startle(x, z, 9);
    });
    return () => { offPlayer(); offTraffic(); };
  }, [sim]);

  useFrame((_, frameDt) => {
    const dt = Math.min(Math.max(frameDt, 0), 0.05);
    const player = playerAgent();
    const cars = player.driving ? [...cityAgents.cars, player] : cityAgents.cars;
    sim.step(dt, cars, player.driving ? null : player);
    cityAgents.stats.alarmed = sim.alarmedCount();
    const out = cityAgents.pedestrians;
    out.length = 0;
    for (const p of sim.peds) {
      const pose = sim.pose(p);
      out.push({ x: pose.x, z: pose.z, vx: Math.sin(pose.heading) * p.speed, vz: Math.cos(pose.heading) * p.speed });
      const g = groups.current.get(p.id);
      if (!g) continue;
      g.position.set(pose.x, 0, pose.z);
      const delta = Math.atan2(Math.sin(pose.heading - g.rotation.y), Math.cos(pose.heading - g.rotation.y));
      // Waiting walkers keep their facing; moving ones turn into the path.
      if (p.speed > 0.1) g.rotation.y += delta * (1 - Math.exp(-8 * dt));
    }
  });

  return (
    <group>
      {sim.peds.map((p, i) => (
        <group key={p.id} ref={(node) => {
          if (node) groups.current.set(p.id, node);
          else groups.current.delete(p.id);
        }}>
          <Walker ped={p} variant={i % 2 === 0 ? "nathan" : "sophia"} />
        </group>
      ))}
      {STANDERS.map((s, i) => (
        <group key={s.id} position={[s.x, 0, s.z]} rotation={[0, s.heading, 0]}>
          <PersonAvatar variant={s.variant} getIsMoving={() => false} tintColor={pickTintColor(s.id)} idlePhase={i * 0.31} />
        </group>
      ))}
    </group>
  );
}

function Walker({ ped, variant }: { ped: PedState; variant: AvatarVariant }) {
  return (
    <PersonAvatar
      variant={variant}
      getIsMoving={() => ped.speed > 0.15}
      getLocomotionSpeed={() => ped.speed}
      tintColor={pickTintColor(ped.id)}
      idlePhase={(ped.rng % 97) / 97}
    />
  );
}
