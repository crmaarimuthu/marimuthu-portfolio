"use client";
/* eslint-disable react-hooks/immutability -- R3F render resources (three.js lights, materials, camera, renderer) are imperative objects owned by this component and mutated in useFrame, outside React rendering; this is the documented react-three-fiber pattern. */

import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CITY_CROSSWALKS, CITY_ROADS, CITY_SIDEWALKS, CITY_STREETLIGHTS, STREETLIGHT_ARM_REACH, streetlightArmYaw } from "./cityLayout";
import { ProceduralBuildings } from "./ProceduralBuildings";
import { getSurfaceMaterial } from "@/engine/materials/materialLibrary";
import { KERB_HEIGHT } from "@/world/terrain/terrain";
import { environmentRuntime } from "@/world/environment/environmentRuntime";

/**
 * The city's built ground layer. Lighting/sky now live in
 * WorldEnvironment; natural ground in Terrain; trees in Vegetation.
 *
 * Draw-call budget (was ~600 individual meshes for markings/sidewalks/
 * buildings): roads 1, sidewalks 1, markings 1, lamps 3, buildings ~6.
 */
export function CityEnvironment() {
  return (
    <group name="layer:city">
      <Roads />
      <Sidewalks />
      <RoadMarkings />
      <StreetLamps />
      <ProceduralBuildings />
      <CityLandmarks />
    </group>
  );
}

/** All road strips merged into one mesh with scanned asphalt (wet-aware). */
function Roads() {
  const geometry = useMemo(() => {
    const parts = CITY_ROADS.map((road) => {
      const b = road.bounds;
      const g = new THREE.PlaneGeometry(b.maxX - b.minX, b.maxZ - b.minZ);
      g.rotateX(-Math.PI / 2);
      g.translate((b.minX + b.maxX) / 2, 0.015, (b.minZ + b.maxZ) / 2);
      return g;
    });
    const merged = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    return merged;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMemo(
    () => getSurfaceMaterial("asphalt", { tileMeters: 5, wettable: true, puddles: 0.85, tint: "#b9bcc0", macroVariation: 0.3 }),
    [],
  );
  return <mesh geometry={geometry} material={material} receiveShadow />;
}

/** Raised kerbed slabs (KERB_HEIGHT matches the player's ground model). */
function Sidewalks() {
  const geometry = useMemo(() => {
    const parts = CITY_SIDEWALKS.map((s) => {
      const g = new THREE.BoxGeometry(s.maxX - s.minX, KERB_HEIGHT, s.maxZ - s.minZ);
      g.translate((s.minX + s.maxX) / 2, KERB_HEIGHT / 2, (s.minZ + s.maxZ) / 2);
      return g;
    });
    const merged = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    return merged;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMemo(() => getSurfaceMaterial("sidewalk", { tileMeters: 2.5, wettable: true, puddles: 0.4 }), []);
  return <mesh geometry={geometry} material={material} receiveShadow />;
}

interface MarkingQuad { x: number; z: number; w: number; d: number; yellow?: boolean }

/** Pure: every lane dash, edge line, stop line and zebra stripe as quads. */
export function buildRoadMarkings(): MarkingQuad[] {
  const quads: MarkingQuad[] = [];
  const inIntersection = (x: number, z: number) =>
    CITY_ROADS.filter((r) => r.bounds.minX - 0.5 <= x && x <= r.bounds.maxX + 0.5 && r.bounds.minZ - 0.5 <= z && z <= r.bounds.maxZ + 0.5).length > 1;
  for (const road of CITY_ROADS) {
    const b = road.bounds;
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    if (road.axis === "x") {
      for (let x = b.minX + 2; x < b.maxX - 2; x += 6) {
        if (!inIntersection(x + 1.5, cz)) quads.push({ x: x + 1.5, z: cz, w: 3, d: 0.15, yellow: true });
      }
      for (const ez of [b.minZ + 0.35, b.maxZ - 0.35]) {
        for (let x = b.minX; x < b.maxX; x += 4) {
          if (!inIntersection(x + 2, ez)) quads.push({ x: x + 2, z: ez, w: 4, d: 0.12 });
        }
      }
    } else {
      for (let z = b.minZ + 2; z < b.maxZ - 2; z += 6) {
        if (!inIntersection(cx, z + 1.5)) quads.push({ x: cx, z: z + 1.5, w: 0.15, d: 3, yellow: true });
      }
      for (const ex of [b.minX + 0.35, b.maxX - 0.35]) {
        for (let z = b.minZ; z < b.maxZ; z += 4) {
          if (!inIntersection(ex, z + 2)) quads.push({ x: ex, z: z + 2, w: 0.12, d: 4 });
        }
      }
    }
  }
  for (const c of CITY_CROSSWALKS) {
    for (let i = 0; i < 7; i++) {
      const o = (i - 3) * 0.8;
      quads.push(c.axis === "z" ? { x: c.x + o, z: c.z, w: 0.45, d: 6.4 } : { x: c.x, z: c.z + o, w: 6.4, d: 0.45 });
    }
    // Stop lines on both approaches.
    if (c.axis === "z") {
      quads.push({ x: c.x - 3.6, z: c.z - 2, w: 0.35, d: 3.6 }, { x: c.x + 3.6, z: c.z + 2, w: 0.35, d: 3.6 });
    } else {
      quads.push({ x: c.x + 2, z: c.z - 3.6, w: 3.6, d: 0.35 }, { x: c.x - 2, z: c.z + 3.6, w: 3.6, d: 0.35 });
    }
  }
  return quads;
}

function RoadMarkings() {
  const mesh = useMemo(() => {
    const quads = buildRoadMarkings();
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: "#ffffff", roughness: 0.55, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const m = new THREE.InstancedMesh(geo, mat, quads.length);
    const dummy = new THREE.Object3D();
    const white = new THREE.Color("#e9e6dc"), yellow = new THREE.Color("#e0b43a");
    quads.forEach((q, i) => {
      dummy.position.set(q.x, 0.022, q.z);
      dummy.scale.set(q.w, 1, q.d);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      m.setColorAt(i, q.yellow ? yellow : white);
    });
    m.receiveShadow = true;
    m.computeBoundingSphere();
    return m;
  }, []);
  useEffect(() => () => { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); }, [mesh]);
  return <primitive object={mesh} />;
}

/**
 * Instanced lamp posts: pole, cantilever arm and an HDR emissive head
 * (bloom). Actual light on the ground comes from the LightPool, which
 * uses the same positions via cityLightEmitters.ts.
 */
function StreetLamps() {
  const { poles, arms, heads, headMat } = useMemo(() => {
    const n = CITY_STREETLIGHTS.length;
    const metal = new THREE.MeshStandardMaterial({ color: "#3a3f45", roughness: 0.45, metalness: 0.85 });
    const headMaterial = new THREE.MeshStandardMaterial({ color: "#f3efe4", emissive: "#ffd9a8", emissiveIntensity: 0, roughness: 0.3 });
    const poleGeo = new THREE.CylinderGeometry(0.07, 0.11, 4.8, 10);
    poleGeo.translate(0, 2.4 + KERB_HEIGHT, 0);
    const armGeo = new THREE.BoxGeometry(0.06, 0.06, 1.2);
    armGeo.translate(0, 4.7 + KERB_HEIGHT, 0.55);
    const headGeo = new THREE.BoxGeometry(0.28, 0.1, 0.55);
    headGeo.translate(0, 4.64 + KERB_HEIGHT, STREETLIGHT_ARM_REACH);
    const p = new THREE.InstancedMesh(poleGeo, metal, n);
    const a = new THREE.InstancedMesh(armGeo, metal, n);
    const h = new THREE.InstancedMesh(headGeo, headMaterial, n);
    const dummy = new THREE.Object3D();
    CITY_STREETLIGHTS.forEach((l, i) => {
      const toRoad = streetlightArmYaw(l.id);
      dummy.position.set(l.x, 0, l.z);
      dummy.rotation.set(0, toRoad, 0);
      dummy.updateMatrix();
      p.setMatrixAt(i, dummy.matrix);
      a.setMatrixAt(i, dummy.matrix);
      h.setMatrixAt(i, dummy.matrix);
    });
    for (const m of [p, a, h]) { m.castShadow = m !== h; m.computeBoundingSphere(); }
    return { poles: p, arms: a, heads: h, headMat: headMaterial };
  }, []);
  useEffect(() => () => {
    for (const m of [poles, arms, heads]) m.geometry.dispose();
    (poles.material as THREE.Material).dispose();
    headMat.dispose();
  }, [poles, arms, heads, headMat]);
  useFrame(() => {
    const on = THREE.MathUtils.smoothstep(environmentRuntime.nightFactor, 0.15, 0.6);
    headMat.emissiveIntensity = on * 9;
  });
  return (
    <group>
      <primitive object={poles} />
      <primitive object={arms} />
      <primitive object={heads} />
    </group>
  );
}

/** Original landmark: plaza monument and EV charging bays (no third-party IP). */
function CityLandmarks() {
  const plaza = useMemo(() => getSurfaceMaterial("concrete", { tileMeters: 3, wettable: true, puddles: 0.3 }), []);
  return (
    <group>
      <group position={[0, 0, 90]}>
        <mesh position={[0, 0.4, 0]} receiveShadow material={plaza}>
          <cylinderGeometry args={[8, 10, 0.8, 48]} />
        </mesh>
        <mesh position={[0, 5.5, 0]} castShadow>
          <cylinderGeometry args={[0.65, 1.1, 10, 24]} />
          <meshPhysicalMaterial color="#c8d8db" metalness={1} roughness={0.22} clearcoat={0.4} />
        </mesh>
        <mesh position={[0, 11.1, 0]} castShadow>
          <icosahedronGeometry args={[2.3, 2]} />
          <meshPhysicalMaterial color="#68efe1" roughness={0.08} metalness={0.1} transmission={0} clearcoat={1}
            emissive="#1e9695" emissiveIntensity={0.6} />
        </mesh>
      </group>
      {[-32, -12, 12, 32].map((x) => (
        <group key={x} position={[x, 0, 84]}>
          <mesh position={[0, 0.22, 0]} receiveShadow material={plaza}>
            <boxGeometry args={[7, 0.44, 3.5]} />
          </mesh>
          <mesh position={[0, 1.0, 0]} castShadow>
            <boxGeometry args={[5.9, 1.25, 1.45]} />
            <meshStandardMaterial color="#254858" roughness={0.35} metalness={0.6} />
          </mesh>
          <mesh position={[0, 1.3, -0.76]}>
            <planeGeometry args={[4.6, 0.32]} />
            <meshStandardMaterial color="#0b1f24" emissive="#6de0d5" emissiveIntensity={2.2} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
