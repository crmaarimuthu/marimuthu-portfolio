"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { PersonAvatar } from "@/characters/avatar/PersonAvatar";
import { pickTintColor } from "@/characters/avatar/avatarConfig";
import { advanceAlongLoop, roundLoopCorners, type LoopPoint } from "./pathLoop";

/**
 * Ambient city pedestrians walking sidewalk loops, using the same
 * licensed Renderpeople avatars as the office NPCs (see
 * docs/ASSET_PIPELINE.md). Walkers all use the "nathan" variant (its
 * one baked clip is a walk cycle); a few stationary "sophia" instances
 * (idle clip) stand at the plaza/bus-stop spots — mixing variants the
 * other way round would visibly glide, see docs/NPC_SYSTEM.md "Avatar
 * variation".
 */

// Footpaths stay on one side of each roadway instead of cutting
// through traffic lanes at the corner. Keep clear of parked vehicle bays.
const MAIN_SIDEWALK_LOOP: LoopPoint[] = roundLoopCorners([
  { x: -35, z: 8.5 },
  { x: 35, z: 8.5 },
  { x: 35, z: 10.95 },
  { x: -35, z: 10.95 },
], 0.55, 6);

const NORTH_SIDEWALK_LOOP: LoopPoint[] = roundLoopCorners([
  { x: -42, z: 56.7 },
  { x: -12, z: 56.7 },
  { x: -12, z: 58.3 },
  { x: -42, z: 58.3 },
], 0.45, 6);

const WALK_SPEED = 1.5; // m/s, matches a casual walk

interface WalkerDefinition {
  id: string;
  loop: LoopPoint[];
  startOffset: number;
}

const WALKERS: WalkerDefinition[] = [
  { id: "ped-0", loop: MAIN_SIDEWALK_LOOP, startOffset: 0 },
  { id: "ped-1", loop: MAIN_SIDEWALK_LOOP, startOffset: 45 },
  { id: "ped-2", loop: MAIN_SIDEWALK_LOOP, startOffset: 90 },
  { id: "ped-3", loop: MAIN_SIDEWALK_LOOP, startOffset: 150 },
  { id: "ped-4", loop: NORTH_SIDEWALK_LOOP, startOffset: 20 },
  { id: "ped-5", loop: NORTH_SIDEWALK_LOOP, startOffset: 80 },
  { id: "ped-6", loop: NORTH_SIDEWALK_LOOP, startOffset: 140 },
  { id: "ped-7", loop: NORTH_SIDEWALK_LOOP, startOffset: 200 },
];

/** Stationary people (sophia's idle clip) at plaza spots. */
const STANDERS: Array<{ id: string; x: number; z: number; heading: number }> = [
  { id: "stand-0", x: -10, z: -2, heading: Math.PI },
  { id: "stand-1", x: 24, z: 9.8, heading: 0 },
  { id: "stand-2", x: -34, z: 9.8, heading: Math.PI / 3 },
];

export function CityPedestrians({ walkerCount = WALKERS.length }: { walkerCount?: number }) {
  const walkers = WALKERS.slice(0, walkerCount);
  return (
    <group>
      {walkers.map((walker) => (
        <Walker key={walker.id} definition={walker} />
      ))}
      {STANDERS.map((s) => (
        <group key={s.id} position={[s.x, 0, s.z]} rotation={[0, s.heading, 0]}>
          <PersonAvatar variant="sophia" getIsMoving={() => false} tintColor={pickTintColor(s.id)} />
        </group>
      ))}
    </group>
  );
}

function Walker({ definition }: { definition: WalkerDefinition }) {
  const groupRef = useRef<THREE.Group>(null);
  const elapsedRef = useRef(0);
  const initialRef = useRef(false);

  useFrame((_, dt) => {
    const h = Math.min(Math.max(dt, 0), 0.05);
    elapsedRef.current += h;
    const pose = advanceAlongLoop(
      definition.loop,
      definition.startOffset + elapsedRef.current * WALK_SPEED,
    );
    if (groupRef.current) {
      groupRef.current.position.set(pose.x, 0, pose.z);
      if (!initialRef.current) { groupRef.current.rotation.y = pose.heading; initialRef.current = true; }
      const delta = Math.atan2(Math.sin(pose.heading-groupRef.current.rotation.y),Math.cos(pose.heading-groupRef.current.rotation.y));
      groupRef.current.rotation.y += delta * (1 - Math.exp(-10*h));
    }
  });

  return (
    <group ref={groupRef}>
      <PersonAvatar
        variant="nathan"
        getIsMoving={() => true}
        getLocomotionSpeed={() => WALK_SPEED}
        tintColor={pickTintColor(definition.id)}
      />
    </group>
  );
}
