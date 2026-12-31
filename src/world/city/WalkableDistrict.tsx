"use client";

import { useRef } from "react";
import { StreamedRegion } from "@/engine/streaming/StreamedRegion";
import { Prop } from "@/world/props/Prop";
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

/*
 * Interiors use Poly Haven CC0 furniture (public/models/props), streamed in
 * when the player is within 45 m (StreamedRegion). Local frame: the door is
 * in the -z wall, the back wall at z = +5, side walls at x = +/-5.9.
 * Poly Haven models face +z, so pieces against the back wall turn by pi.
 */
function HomeFurniture() {
  return (
    <>
      <Piece position={[-1.6, 0.07, 2.4]} size={[5.6, 0.02, 3.6]} color="#b9ab92" />
      <Prop id="Sofa_01" position={[-2.6, 0.08, 3.9]} rotationY={Math.PI} />
      <Prop id="modern_coffee_table_01" position={[-2.6, 0.08, 2.5]} />
      <Prop id="ArmChair_01" position={[-0.6, 0.08, 2.5]} rotationY={-Math.PI / 2} />
      <Prop id="Ottoman_01" position={[-4.7, 0.08, 2.4]} />
      <Piece position={[-2.6, 0.3, 0.9]} size={[1.3, 0.48, 0.45]} color="#3c3a37" />
      <Prop id="Television_01" position={[-2.6, 0.54, 0.9]} />
      <Prop id="Shelf_01" position={[1.6, 0.06, 4.6]} rotationY={Math.PI} />
      <Prop id="dining_table" position={[3.4, 0.06, 1.2]} rotationY={Math.PI / 2} />
      <Prop id="potted_plant_04" position={[3.4, 0.94, 1.2]} shadows={false} />
      <Prop id="hanging_picture_frame_01" position={[-2.6, 1.45, 4.85]} rotationY={Math.PI} shadows={false} />
      <Prop id="potted_plant_04" position={[5.3, 0.06, 4.4]} scale={2.4} />
    </>
  );
}

const CAFE_TABLES: Array<[number, number]> = [[-4, -1.6], [-1.4, -1.6], [1.4, -1.6], [4, -1.6], [1.4, 1.0], [4, 1.0]];

function CafeFurniture() {
  return (
    <>
      <Piece position={[-3.2, 0.55, 2.6]} size={[2.8, 1.1, 1.3]} color="#80604d" />
      <Piece position={[-3.2, 1.14, 2.6]} size={[2.9, 0.12, 1.35]} color="#dfc09c" />
      <Prop id="CashRegister_01" position={[-2.4, 1.2, 2.6]} rotationY={Math.PI} />
      <Prop id="CoffeeCart_01" position={[-3.4, 0.06, 4.4]} rotationY={Math.PI} />
      {CAFE_TABLES.map(([x, z]) => (
        <group key={`${x}:${z}`}>
          <Piece position={[x, 0.38, z]} size={[0.08, 0.64, 0.08]} color="#2f2f30" metalness={0.6} />
          <Piece position={[x, 0.72, z]} size={[0.78, 0.04, 0.78]} color="#e9e3d8" />
          <Prop id="ceramic_vase_01" position={[x, 0.74, z]} scale={0.6} shadows={false} />
          <Prop id="bar_chair_round_01" position={[x + 0.6, 0.06, z + 0.2]} rotationY={-1.9} />
          <Prop id="bar_chair_round_01" position={[x - 0.6, 0.06, z - 0.2]} rotationY={1.2} />
        </group>
      ))}
      <Prop id="WoodenTable_02" position={[-5.2, 0.06, 0.4]} />
      <Prop id="potted_plant_04" position={[-5.2, 0.48, 0.4]} shadows={false} />
    </>
  );
}

function StudioFurniture() {
  return (
    <>
      {[-2.8, 2.4].map((x) => (
        <group key={x}>
          <Prop id="metal_office_desk" position={[x, 0.06, 3.8]} rotationY={Math.PI} />
          <Prop id="classic_laptop" position={[x - 0.3, 0.85, 3.8]} rotationY={Math.PI} scale={0.6} shadows={false} />
          <Prop id="office_notepads" position={[x + 0.5, 0.85, 3.7]} scale={0.5} shadows={false} />
          <Prop id="modern_arm_chair_01" position={[x, 0.06, 2.7]} />
        </group>
      ))}
      <Prop id="steel_frame_shelves_01" position={[-5.4, 0.06, 0.2]} rotationY={Math.PI / 2} />
      <Prop id="potted_plant_04" position={[5.2, 0.06, -3.8]} scale={2.4} />
      <Prop id="potted_plant_04" position={[5.2, 0.06, 4.4]} scale={2.4} />
      <Piece position={[3.1, 1.83, 4.82]} size={[1.45, 0.8, 0.06]} color="#192b39" emissive="#1a536e" />
    </>
  );
}

/** Floor finishes: oak (home), terracotta tile (cafe), sealed concrete (studio). */
const FLOOR_COLOR: Record<WalkableProperty["kind"], string> = { home: "#7d5f45", cafe: "#8f5a43", studio: "#7b7d7c" };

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
      <Piece position={[0, 0, 0]} size={[12, 0.12, 10.3]} color={FLOOR_COLOR[p.kind]} roughness={p.kind === "studio" ? 0.82 : 0.6} />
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
      <StreamedRegion id={`interior:${p.id}`} x={p.x} z={p.z} loadRadius={45}>
        {p.kind === "home" ? <HomeFurniture /> : p.kind === "cafe" ? <CafeFurniture /> : <StudioFurniture />}
        <Prop id="planter_box_01" position={[-3.1, 0.14, -6.25]} />
        <Prop id="planter_box_01" position={[3.1, 0.14, -6.25]} />
        <Prop id="exterior_aircon_unit" position={[6.25, 0, 2.6]} rotationY={Math.PI / 2} />
        <Prop id="metal_trash_can" position={[-3.2, 0, 6.0]} />
      </StreamedRegion>
      <Piece position={[-5.1, 0.8, -7]} size={[0.85, 1.2, 0.85]} color="#54694f" />
      <Piece position={[5.1, 0.8, -7]} size={[0.85, 1.2, 0.85]} color="#54694f" />
      <mesh position={[-5.1, 1.7, -7]} castShadow><sphereGeometry args={[0.62, 12, 10]} /><meshStandardMaterial color="#427652" roughness={0.85} /></mesh>
      <mesh position={[5.1, 1.7, -7]} castShadow><sphereGeometry args={[0.62, 12, 10]} /><meshStandardMaterial color="#427652" roughness={0.85} /></mesh>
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
