"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { PlayerTransform } from "@/player/playerMovement";
import {
  WALKABLE_PROPERTIES,
  isInsideProperty,
  isNearPropertyEntrance,
  setPropertyDoorTravel,
  type WalkableProperty,
} from "./walkableLayout";

function Piece({
  position, size, color, metalness = 0, roughness = 0.74, opacity = 1, emissive = "#000000",
}: {
  position: [number, number, number];
  size: [number, number, number];
  color: string;
  metalness?: number;
  roughness?: number;
  opacity?: number;
  emissive?: string;
}) {
  return (
    <mesh position={position} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial
        color={color}
        metalness={metalness}
        roughness={roughness}
        transparent={opacity < 1}
        opacity={opacity}
        depthWrite={opacity === 1}
        emissive={emissive}
        emissiveIntensity={emissive === "#000000" ? 0 : 0.7}
      />
    </mesh>
  );
}

function HomeFurniture() {
  return (
    <>
      <Piece position={[-3.2, 0.42, 2.6]} size={[2.8, 0.84, 1.3]} color="#456c70" />
      <Piece position={[-3.2, 1.03, 3.15]} size={[2.8, 1.0, 0.25]} color="#34545a" />
      <Piece position={[-3.2, 0.36, -0.8]} size={[1.7, 0.72, 0.9]} color="#98765c" />
      <Piece position={[-3.2, 0.73, -0.8]} size={[1.85, 0.08, 1.0]} color="#d2bd9b" />
      <Piece position={[3.1, 0.34, 2.5]} size={[2.7, 0.68, 2.6]} color="#92776c" />
      <Piece position={[3.1, 0.75, 2.5]} size={[2.6, 0.19, 2.6]} color="#d9ded9" />
      <Piece position={[3.1, 0.88, 3.3]} size={[2.2, 0.1, 0.6]} color="#f9f7f1" />
      <Piece position={[3.1, 0.65, 1.6]} size={[2.5, 0.07, 0.9]} color="#668e9e" />
      <Piece position={[0, 0.04, -1.5]} size={[8.8, 0.02, 3]} color="#d0c4ad" />
    </>
  );
}

function CafeFurniture() {
  return (
    <>
      <Piece position={[-3.2, 0.55, 2.6]} size={[2.8, 1.1, 1.3]} color="#80604d" />
      <Piece position={[-3.2, 1.14, 2.6]} size={[2.9, 0.12, 1.35]} color="#dfc09c" />
      <Piece position={[-3.2, 1.62, 3.25]} size={[2.7, 0.8, 0.2]} color="#3f5963" />
      <Piece position={[-3.65, 1.5, 3.09]} size={[0.4, 0.5, 0.2]} color="#c6c9cb" metalness={0.6} />
      <Piece position={[3.1, 0.45, 2.5]} size={[2.7, 0.9, 2.6]} color="#76594b" />
      <Piece position={[3.1, 1.05, 2.5]} size={[2.4, 0.14, 2.2]} color="#d1ad80" />
      <Piece position={[0, 0.04, -1.8]} size={[8.9, 0.02, 2.8]} color="#a89b88" />
      {[-4, -2, 2, 4].map((x) => (
        <group key={x}>
          <Piece position={[x, 0.46, -1.5]} size={[0.72, 0.12, 0.7]} color="#c2a182" />
          <Piece position={[x, 0.2, -1.5]} size={[0.12, 0.4, 0.12]} color="#555b5a" metalness={0.7} />
        </group>
      ))}
    </>
  );
}

function StudioFurniture() {
  return (
    <>
      <Piece position={[-3.2, 0.95, 2.6]} size={[2.8, 1.9, 1.3]} color="#303c48" metalness={0.35} />
      {[-3.7, -2.8].map((x) =>
        [0.6, 1.1, 1.6].map((y) => (
          <Piece key={x + "-" + y} position={[x, y, 1.94]} size={[0.65, 0.12, 0.03]} color="#4ce1d0" emissive="#3a978d" />
        ))
      )}
      <Piece position={[3.1, 0.7, 2.5]} size={[2.7, 1.4, 2.6]} color="#656f7e" />
      <Piece position={[3.1, 1.3, 2.5]} size={[2.6, 0.1, 2.55]} color="#a5b8c5" />
      <Piece position={[3.1, 1.83, 3.25]} size={[1.45, 0.8, 0.12]} color="#192b39" emissive="#1a536e" />
      <Piece position={[3.1, 1.48, 3.2]} size={[1.45, 0.09, 0.35]} color="#a8afb7" />
      <Piece position={[0, 0.04, -1.8]} size={[8.8, 0.02, 3]} color="#89939c" />
    </>
  );
}

function PropertyBuilding({ property: p, getPlayerTransform }: {
  property: WalkableProperty;
  getPlayerTransform: () => PlayerTransform;
}) {
  const leftDoor = useRef<THREE.Group>(null);
  const rightDoor = useRef<THREE.Group>(null);
  const roof = useRef<THREE.Group>(null);
  const slideRef = useRef(0);

  useFrame((_, dt) => {
    const player = getPlayerTransform();
    const inside = isInsideProperty(p.id, player.x, player.z);
    const opening = inside || isNearPropertyEntrance(p.id, player.x, player.z);
    const target = opening ? 1.75 : 0;
    const alpha = 1 - Math.exp(-7 * Math.min(Math.max(dt, 0), 0.05));
    slideRef.current += (target - slideRef.current) * alpha;
    if (leftDoor.current) leftDoor.current.position.x = -0.95 - slideRef.current;
    if (rightDoor.current) rightDoor.current.position.x = 0.95 + slideRef.current;
    setPropertyDoorTravel(p.id, slideRef.current);
    // Keep the facade/roof from obscuring the third-person player indoors.
    if (roof.current) roof.current.visible = !inside;
  });

  const accent = p.accent;
  return (
    <group position={[p.x, 0, p.z]}>
      <Piece position={[0, 0, 0]} size={[12, 0.12, 10.3]} color="#c2b7a9" />
      <Piece position={[-5.9, 0.35, 0]} size={[0.5, 0.7, 10.3]} color="#57616d" />
      <Piece position={[5.9, 0.35, 0]} size={[0.5, 0.7, 10.3]} color="#57616d" />
      {/* Side walls have real transparent window openings rather than flat window stickers. */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 5.9, 0, 0]}>
          <Piece position={[0, 1.6, -3.55]} size={[0.28, 3.2, 3.1]} color="#d6d5d2" />
          <Piece position={[0, 1.6, 3.55]} size={[0.28, 3.2, 3.1]} color="#d6d5d2" />
          <Piece position={[0, 0.56, 0]} size={[0.28, 1.12, 4]} color="#d6d5d2" />
          <Piece position={[0, 3.0, 0]} size={[0.28, 0.4, 4]} color="#d6d5d2" />
          <Piece position={[side * 0.018, 2.05, 0]} size={[0.05, 1.7, 3.4]} color="#8ac4d5" roughness={0.12} opacity={0.4} />
          <Piece position={[side * 0.04, 1.95, 0]} size={[0.08, 0.09, 3.5]} color="#71838b" metalness={0.5} />
        </group>
      ))}
      <Piece position={[0, 1.6, 5]} size={[12, 3.2, 0.28]} color="#d8d6d0" />
      <Piece position={[-3.9, 1.6, -5]} size={[4.2, 3.2, 0.28]} color="#e1dcd2" />
      <Piece position={[3.9, 1.6, -5]} size={[4.2, 3.2, 0.28]} color="#e1dcd2" />
      <Piece position={[0, 2.83, -5]} size={[3.6, 0.74, 0.3]} color={accent} />
      <Piece position={[0, 3.23, -5]} size={[12.5, 0.25, 0.58]} color="#37444d" metalness={0.5} />
      <Piece position={[0, 0.07, -6]} size={[4.4, 0.14, 2.0]} color="#aaa497" />
      <group ref={leftDoor} position={[-0.95, 0, -5]}>
        <Piece position={[0, 1.25, 0]} size={[1.9, 2.5, 0.09]} color="#7bbacb" opacity={0.58} roughness={0.13} />
        <Piece position={[0.68, 1.18, -0.055]} size={[0.07, 0.55, 0.08]} color="#c6d7dd" metalness={0.7} />
      </group>
      <group ref={rightDoor} position={[0.95, 0, -5]}>
        <Piece position={[0, 1.25, 0]} size={[1.9, 2.5, 0.09]} color="#7bbacb" opacity={0.58} roughness={0.13} />
        <Piece position={[-0.68, 1.18, -0.055]} size={[0.07, 0.55, 0.08]} color="#c6d7dd" metalness={0.7} />
      </group>
      {p.kind === "home" ? <HomeFurniture /> : p.kind === "cafe" ? <CafeFurniture /> : <StudioFurniture />}
      <Piece position={[-5.1, 0.8, -7]} size={[0.85, 1.2, 0.85]} color="#54694f" />
      <Piece position={[5.1, 0.8, -7]} size={[0.85, 1.2, 0.85]} color="#54694f" />
      <mesh position={[-5.1, 1.7, -7]} castShadow><sphereGeometry args={[0.62, 12, 10]} /><meshStandardMaterial color="#427652" roughness={0.85} /></mesh>
      <mesh position={[5.1, 1.7, -7]} castShadow><sphereGeometry args={[0.62, 12, 10]} /><meshStandardMaterial color="#427652" roughness={0.85} /></mesh>
      <pointLight position={[0, 2.7, -1]} color="#ffe0b0" intensity={9} distance={11} decay={2} />
      <pointLight position={[-3.2, 2.7, 2.2]} color="#ffe8c9" intensity={6} distance={7} decay={2} />
      <group ref={roof}>
        <Piece position={[0, 3.42, 0]} size={[12.7, 0.35, 11]} color="#394c59" metalness={0.24} roughness={0.66} />
        <Piece position={[0, 3.65, 0]} size={[10.9, 0.13, 9.25]} color="#6e7d83" />
      </group>
    </group>
  );
}

export function WalkableDistrict({ getPlayerTransform }: {
  getPlayerTransform: () => PlayerTransform;
}) {
  return (
    <group>
      {WALKABLE_PROPERTIES.map((p) => (
        <PropertyBuilding key={p.id} property={p} getPlayerTransform={getPlayerTransform} />
      ))}
    </group>
  );
}
