"use client";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { StreamedRegion } from "@/engine/streaming/StreamedRegion";
import { InstancedProp, Prop, preloadProps } from "@/world/props/Prop";
import { getSurfaceMaterial } from "@/engine/materials/materialLibrary";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { PlayerTransform } from "@/player/playerMovement";
import {
  WALKABLE_PROPERTIES,
  CEILING_FIXTURES,
  EXTERIOR_PROPS,
  FURNITURE_FOOTPRINTS,
  INTERIOR_PROPS,
  INTERIOR_CEILING_Y,
  isInsideProperty,
  isNearPropertyEntrance,
  setPropertyDoorTravel,
  type PropertyKind,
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

/** Box list in the property frame: [position, size]. */
type Box = readonly [readonly [number, number, number], readonly [number, number, number]];

/**
 * Many static boxes sharing one material, merged into ONE geometry (one
 * draw call). The PBR surface shader maps textures in world space, so the
 * merged faces still tile at real-world scale.
 */
function MergedBoxes({ boxes, material, castShadow = false, name }: {
  boxes: readonly Box[];
  material: THREE.Material;
  castShadow?: boolean;
  name?: string;
}) {
  const geometry = useMemo(() => {
    const parts = boxes.map(([pos, size]) => new THREE.BoxGeometry(size[0], size[1], size[2]).translate(pos[0], pos[1], pos[2]));
    const merged = mergeGeometries(parts, false);
    parts.forEach((g) => g.dispose());
    return merged;
  }, [boxes]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh name={name} geometry={geometry} material={material} castShadow={castShadow} receiveShadow />;
}

/*
 * Interiors use Poly Haven CC0 furniture and lamps (public/models/props),
 * streamed in when the player is within 45 m (StreamedRegion). Local
 * frame: the door is in the -z wall, the back wall at z = +5, side walls
 * at x = +/-5.9. Poly Haven models face +z, so pieces against the back
 * wall turn by pi. Collision boxes: FURNITURE_FOOTPRINTS (same numbers).
 */
const WARM_LAMP = "#ffcf8a";

function HomeFurniture() {
  return (
    <>
      <Piece position={[-1.6, 0.078, 2.4]} size={[5.6, 0.012, 3.6]} color="#b9ab92" roughness={0.95} />
      <Prop id="Sofa_01" position={[-2.6, 0.08, 3.9]} rotationY={Math.PI} />
      <Prop id="side_table_01" position={[-3.95, 0.08, 4.35]} />
      <Prop id="standing_picture_frame_01" position={[-3.95, 0.63, 4.4]} rotationY={Math.PI} shadows={false} />
      <Prop id="modern_coffee_table_01" position={[-2.6, 0.08, 2.5]} />
      <Prop id="ArmChair_01" position={[-0.6, 0.08, 2.5]} rotationY={-Math.PI / 2} />
      <Prop id="Ottoman_01" position={[-4.7, 0.08, 2.4]} />
      <Piece position={[-2.6, 0.3, 0.9]} size={[1.3, 0.48, 0.45]} color="#3c3a37" />
      <Prop id="Television_01" position={[-2.6, 0.54, 0.9]} />
      <Prop id="Shelf_01" position={[1.6, 0.06, 4.6]} rotationY={Math.PI} />
      <Prop id="wooden_bookshelf_worn" position={[-5.45, 0.06, -3.5]} rotationY={Math.PI / 2} />
      <Prop id="dining_table" position={[3.4, 0.06, 1.2]} rotationY={Math.PI / 2} />
      <InstancedProp id="painted_wooden_chair_02" transforms={[
        { x: 2.45, y: 0.06, z: 0.65, rotationY: Math.PI / 2 }, { x: 2.45, y: 0.06, z: 1.75, rotationY: Math.PI / 2 },
        { x: 4.35, y: 0.06, z: 0.65, rotationY: -Math.PI / 2 }, { x: 4.35, y: 0.06, z: 1.75, rotationY: -Math.PI / 2 },
      ]} />
      <Prop id="potted_plant_04" position={[3.4, 0.94, 1.2]} shadows={false} />
      <Prop id="hanging_picture_frame_01" position={[-2.6, 1.45, 4.85]} rotationY={Math.PI} shadows={false} />
      <Prop id="potted_plant_04" position={[5.3, 0.06, 4.4]} scale={2.4} />
    </>
  );
}

const CAFE_TABLES = FURNITURE_FOOTPRINTS.cafe.filter((f) => f.id.startsWith("table-"));
const CAFE_COUNTER: Box[] = [[[-3.2, 0.57, 2.6], [2.8, 1.02, 1.3]]];
const CAFE_WORKTOP: Box[] = [[[-3.2, 1.14, 2.6], [2.9, 0.08, 1.35]]];

function CafeFurniture() {
  return (
    <>
      <Prop id="CashRegister_01" position={[-2.4, 1.18, 2.6]} rotationY={Math.PI} />
      <Prop id="CoffeeCart_01" position={[-3.4, 0.06, 4.28]} rotationY={Math.PI} />
      <InstancedProp id="round_wooden_table_02" transforms={CAFE_TABLES.map((t) => ({ x: t.x, y: 0.06, z: t.z }))} />
      <InstancedProp id="ceramic_vase_01" shadows={false} transforms={CAFE_TABLES.map((t) => ({ x: t.x, y: 0.81, z: t.z, scale: 0.6 }))} />
      <InstancedProp id="bar_chair_round_01" transforms={CAFE_TABLES.flatMap((t) => [
        { x: t.x + 0.62, y: 0.06, z: t.z + 0.2, rotationY: -1.9 },
        { x: t.x - 0.62, y: 0.06, z: t.z - 0.2, rotationY: 1.2 },
      ])} />
      <Prop id="wall_clock" position={[1.8, 2.2, 4.84]} rotationY={Math.PI} shadows={false} />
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
      <InstancedProp id="desk_lamp_arm_01" glow={WARM_LAMP} shadows={false}
        transforms={[{ x: -2.05, y: 0.85, z: 4.05, rotationY: Math.PI, scale: 0.8 }, { x: 3.15, y: 0.85, z: 4.05, rotationY: Math.PI, scale: 0.8 }]} />
      <Prop id="steel_frame_shelves_01" position={[-5.4, 0.06, 0.2]} rotationY={Math.PI / 2} />
      <Prop id="drawer_cabinet" position={[5.5, 0.06, -3.2]} rotationY={-Math.PI / 2} />
      <Prop id="mid_century_lounge_chair" position={[3.6, 0.06, -1.2]} rotationY={-Math.PI / 2} />
      <Prop id="side_table_01" position={[3.6, 0.06, -2.35]} />
      <Prop id="potted_plant_04" position={[4.4, 0.06, -4.3]} scale={2.4} />
      <Prop id="potted_plant_04" position={[5.2, 0.06, 4.4]} scale={2.4} />
      <Prop id="wall_clock" position={[-0.2, 2.2, 4.84]} rotationY={Math.PI} shadows={false} />
      <Piece position={[3.1, 1.83, 4.82]} size={[1.45, 0.8, 0.06]} color="#192b39" emissive="#1a536e" />
    </>
  );
}

/** Exterior slab colour, seen through the door before the interior streams in. */
const FLOOR_COLOR: Record<PropertyKind, string> = { home: "#7d5f45", cafe: "#8f5a43", studio: "#7b7d7c" };

interface InteriorMaterials {
  wall: THREE.Material;
  floor: THREE.Material;
  ceiling: THREE.Material;
  trim: THREE.Material;
  joinery: THREE.Material;
  worktop: THREE.Material;
  panel: THREE.Material;
}

const WALL_TINT: Record<PropertyKind, string> = { home: "#fbf4e8", cafe: "#f3e3cf", studio: "#eef1f3" };
let trimMaterial: THREE.MeshStandardMaterial | null = null;
let panelMaterial: THREE.MeshStandardMaterial | null = null;

/**
 * Poly Haven CC0 PBR finishes (materialLibrary): painted plaster walls and
 * ceilings, oak boards (home), brick pavers (cafe), power-floated concrete
 * (studio). None is wettable, so they all share one shader program, and
 * they only exist inside the streamed region (compiled off-screen by
 * StreamedRegion before they are shown).
 */
function interiorMaterials(kind: PropertyKind): InteriorMaterials {
  trimMaterial ??= new THREE.MeshStandardMaterial({ color: "#4b3a2b", roughness: 0.48, name: "interior-trim" });
  panelMaterial ??= new THREE.MeshStandardMaterial({ color: "#fffaf0", emissive: "#fff1dc", emissiveIntensity: 2.4, roughness: 0.6, name: "led-panel" });
  return {
    wall: getSurfaceMaterial("plaster", { tileMeters: 2.5, tint: WALL_TINT[kind], normalScale: 0.35, macroVariation: 0.05 }),
    floor: kind === "home"
      ? getSurfaceMaterial("wood_floor", { tileMeters: 2, tint: "#d9c4a8", macroVariation: 0.18 })
      : kind === "cafe"
        ? getSurfaceMaterial("brick", { tileMeters: 1.6, tint: "#c99d83", roughnessBias: -0.1 })
        // Smooth power-floated screed: the fine plaster grain, darkened and
        // sealed (lower roughness), reads better than the aggregate concrete scan.
        : getSurfaceMaterial("plaster", { tileMeters: 4, tint: "#8f9498", normalScale: 0.25, roughnessBias: -0.3, macroVariation: 0.1 }),
    ceiling: getSurfaceMaterial("plaster", { tileMeters: 3, tint: "#fffdf8", normalScale: 0.15, macroVariation: 0.03 }),
    trim: trimMaterial,
    joinery: getSurfaceMaterial("wood_floor", { tileMeters: 1.2, tint: "#a07a5b" }),
    worktop: getSurfaceMaterial("concrete", { tileMeters: 1.5, tint: "#dcd9d2", roughnessBias: -0.3 }),
    panel: panelMaterial,
  };
}

/** Interior linings over the structural shell (which keeps its flat exterior colour). */
const WALL_LININGS: Box[] = [
  [[0, 1.6, 4.845], [11.5, 3.1, 0.02]],
  [[-3.78, 1.6, -4.845], [3.96, 3.1, 0.02]],
  [[3.78, 1.6, -4.845], [3.96, 3.1, 0.02]],
  [[0, 2.83, -4.83], [3.6, 0.74, 0.02]],
  ...[-1, 1].flatMap((s): Box[] => [
    [[s * 5.745, 1.6, 3.42], [0.02, 3.1, 2.84]],
    [[s * 5.745, 1.6, -3.42], [0.02, 3.1, 2.84]],
    [[s * 5.745, 0.585, 0], [0.02, 1.07, 4]],
    [[s * 5.745, 2.975, 0], [0.02, 0.35, 4]],
  ]),
];
/** Skirting boards and window boards (one merged mesh). */
const TRIM: Box[] = [
  [[0, 0.11, 4.83], [11.48, 0.09, 0.015]],
  [[-3.78, 0.11, -4.83], [3.96, 0.09, 0.015]],
  [[3.78, 0.11, -4.83], [3.96, 0.09, 0.015]],
  ...[-1, 1].flatMap((s): Box[] => [
    [[s * 5.73, 0.11, 0], [0.015, 0.09, 9.66]],
    [[s * 5.69, 1.135, 0], [0.13, 0.03, 4.02]],
  ]),
];
const FLOOR_FINISH: Box[] = [[[0, 0.066, 0], [11.5, 0.012, 9.7]]];
/** Neutral 4000 K recessed LED panels (emissive; real light comes from the pool). */
const STUDIO_PANELS: Box[] = CEILING_FIXTURES.studio.map((l): Box => [[l.x, INTERIOR_CEILING_Y - 0.02, l.z], [1.2, 0.03, 0.6]]);
const PENDANT: Partial<Record<PropertyKind, { id: "modern_ceiling_lamp_01" | "hanging_industrial_lamp"; height: number; scale: number }>> = {
  home: { id: "modern_ceiling_lamp_01", height: 0.95, scale: 1 },
  cafe: { id: "hanging_industrial_lamp", height: 1.36, scale: 0.8 },
};

/**
 * Things at ceiling level hide whenever the camera rises above the
 * ceiling, so a third-person view from above the room still sees the
 * player (the roof hides indoors for the same reason).
 */
function BelowCeilingOnly({ children, name }: { children: ReactNode; name?: string }) {
  const group = useRef<THREE.Group>(null);
  const camera = useThree((st) => st.camera);
  useFrame(() => {
    if (group.current) group.current.visible = camera.position.y < INTERIOR_CEILING_Y - 0.05;
  });
  return <group ref={group} name={name}>{children}</group>;
}

/**
 * Room shell finishes: no downloads (procedural boxes + the PBR surface
 * textures), so it streams in and compiles well before the furniture.
 * The ceiling plane faces down only and casts no shadow.
 */
function InteriorShell({ id, kind }: { id: string; kind: PropertyKind }) {
  const finish = useMemo(() => interiorMaterials(kind), [kind]);
  return (
    <>
      <MergedBoxes name={`${id}:floor`} material={finish.floor} boxes={FLOOR_FINISH} />
      <MergedBoxes name={`${id}:walls`} material={finish.wall} boxes={WALL_LININGS} />
      <MergedBoxes material={finish.trim} boxes={TRIM} />
      {kind === "cafe" && (
        <>
          {/* Counter: oak front panels under a honed concrete top. */}
          <MergedBoxes material={finish.joinery} castShadow boxes={CAFE_COUNTER} />
          <MergedBoxes material={finish.worktop} castShadow boxes={CAFE_WORKTOP} />
        </>
      )}
      <BelowCeilingOnly name={`${id}:ceiling`}>
        <mesh position={[0, INTERIOR_CEILING_Y, 0]} rotation={[Math.PI / 2, 0, 0]} material={finish.ceiling} receiveShadow>
          <planeGeometry args={[11.5, 9.7]} />
        </mesh>
        {kind === "studio" && <MergedBoxes material={finish.panel} boxes={STUDIO_PANELS} />}
      </BelowCeilingOnly>
    </>
  );
}

/** Poly Haven furniture and light fittings (downloaded on demand, in parallel). */
function InteriorFurniture({ id, kind }: { id: string; kind: PropertyKind }) {
  preloadProps(INTERIOR_PROPS[kind]);
  preloadProps(EXTERIOR_PROPS);
  const lamp = PENDANT[kind];
  const spots = kind === "cafe" ? [...CEILING_FIXTURES.cafe, ...CAFE_TABLES] : CEILING_FIXTURES[kind];
  return (
    <>
      {lamp && (
        <BelowCeilingOnly name={`${id}:pendants`}>
          <InstancedProp id={lamp.id} glow={WARM_LAMP} shadows={false}
            transforms={spots.map((l) => ({ x: l.x, y: INTERIOR_CEILING_Y - lamp.height * lamp.scale, z: l.z, scale: lamp.scale }))} />
        </BelowCeilingOnly>
      )}
      <group name={`${id}:furniture`}>
        {kind === "home" ? <HomeFurniture /> : kind === "cafe" ? <CafeFurniture /> : <StudioFurniture />}
      </group>
    </>
  );
}

/**
 * Glazing manifestation: two opaque bands on each glass leaf at 0.95 m and
 * 1.5 m (the heights building codes ask for), so people with low vision
 * can see the doors.
 */
function DoorManifestation() {
  return (
    <>
      <Piece position={[0, 0.95, 0]} size={[1.8, 0.06, 0.1]} color="#f2f2ee" roughness={0.5} />
      <Piece position={[0, 1.5, 0]} size={[1.8, 0.06, 0.1]} color="#f2f2ee" roughness={0.5} />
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
    <group position={[p.x, 0, p.z]} name={p.id}>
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
      {/* Step-free entrance: the approach is flush with the floor slab, a
          stainless threshold plate spans the 3.6 m doorway and a
          high-contrast strip marks the door line for low-vision visitors. */}
      <Piece position={[0, 0, -6]} size={[4.4, 0.12, 2.0]} color="#aaa497" />
      <Piece position={[0, 0.066, -5.0]} size={[3.6, 0.012, 0.32]} color="#b9bec2" metalness={0.8} roughness={0.35} />
      <Piece position={[0, 0.062, -5.55]} size={[3.6, 0.006, 0.36]} color="#e2b93b" roughness={0.6} />
      <group ref={leftDoor} position={[-0.95, 0, -5]}>
        <Piece position={[0, 1.25, 0]} size={[1.9, 2.5, 0.09]} color="#7bbacb" opacity={0.58} roughness={0.13} />
        <Piece position={[0.68, 1.18, -0.055]} size={[0.07, 0.55, 0.08]} color="#c6d7dd" metalness={0.7} />
        <DoorManifestation />
      </group>
      <group ref={rightDoor} position={[0.95, 0, -5]}>
        <Piece position={[0, 1.25, 0]} size={[1.9, 2.5, 0.09]} color="#7bbacb" opacity={0.58} roughness={0.13} />
        <Piece position={[-0.68, 1.18, -0.055]} size={[0.07, 0.55, 0.08]} color="#c6d7dd" metalness={0.7} />
        <DoorManifestation />
      </group>
      <StreamedRegion id={`interior-shell:${p.id}`} x={p.x} z={p.z} loadRadius={50}>
        <InteriorShell id={p.id} kind={p.kind} />
      </StreamedRegion>
      <StreamedRegion id={`interior:${p.id}`} x={p.x} z={p.z} loadRadius={45}>
        <InteriorFurniture id={p.id} kind={p.kind} />
        <Prop id="planter_box_01" position={[-3.1, 0.06, -6.25]} />
        <Prop id="planter_box_01" position={[3.1, 0.06, -6.25]} />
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
