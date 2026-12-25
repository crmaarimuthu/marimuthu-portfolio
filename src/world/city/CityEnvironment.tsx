"use client";

import { useEffect, useMemo } from "react";
import { Sky, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import {
  CITY_BUILDINGS,
  CITY_CROSSWALKS,
  CITY_GROUND_SIZE,
  CITY_ROADS,
  CITY_SIDEWALKS,
  CITY_STREETLIGHTS,
  CITY_TREES,
  type CityBuildingModel as CityBuildingModelId,
  type CityBuildingPlacement,
} from "./cityLayout";

/**
 * The open-world city surrounding the office: ground, asphalt roads
 * with lane markings, sidewalks, Kenney City Kit buildings (CC0 — see
 * docs/ASSET_PIPELINE.md), sidewalk trees, and street lamps. Also owns
 * the scene's sun/ambient lighting (previously in TestEnvironment).
 * All placement data comes from cityLayout.ts (unit-tested, pure).
 */
export function CityEnvironment() {
  return (
    <group>
      <Sky distance={450000} sunPosition={[40, 80, 28]} turbidity={7} rayleigh={1.65} mieCoefficient={0.005} mieDirectionalG={0.8} />
      <color attach="background" args={["#9dc4da"]} />
      <fog attach="fog" args={["#9aadb8", 145, 330]} />
      <hemisphereLight args={["#dff2ff", "#425342", 1.1]} />
      <ambientLight intensity={0.35} />
      <directionalLight position={[40, 80, 28]} intensity={2} castShadow
        shadow-mapSize-width={2048} shadow-mapSize-height={2048}
        shadow-camera-left={-95} shadow-camera-right={95}
        shadow-camera-top={95} shadow-camera-bottom={-95}
        shadow-bias={-0.0003} />

      {/* Ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[CITY_GROUND_SIZE, CITY_GROUND_SIZE]} />
        <meshStandardMaterial color="#506e50" roughness={1} />
      </mesh>

      <CityLandmarks />

      {CITY_ROADS.map((road) => (
        <Road key={road.id} bounds={road.bounds} axis={road.axis} />
      ))}

      {CITY_CROSSWALKS.map((crosswalk) => (
        <Crosswalk key={crosswalk.id} x={crosswalk.x} z={crosswalk.z} axis={crosswalk.axis} />
      ))}

      {CITY_SIDEWALKS.map((sw, i) => (
        <mesh
          key={i}
          position={[(sw.minX + sw.maxX) / 2, 0.02, (sw.minZ + sw.maxZ) / 2]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[sw.maxX - sw.minX, sw.maxZ - sw.minZ]} />
          <meshStandardMaterial color="#b0b5b6" roughness={0.92} />
        </mesh>
      ))}

      {CITY_BUILDINGS.map((building) => (
        <CityBuilding key={building.id} placement={building} />
      ))}

      {CITY_TREES.map((tree) => (
        <CityTreeModel key={tree.id} x={tree.x} z={tree.z} scale={tree.scale} />
      ))}

      {CITY_STREETLIGHTS.map((lamp) => (
        <StreetLamp key={lamp.id} x={lamp.x} z={lamp.z} />
      ))}
    </group>
  );
}

/** Lightweight original landmarks give the existing city a stronger visual
 * identity without importing unlicensed commercial game assets. */
function CityLandmarks() {
  return (
    <group>
      <group position={[0, 0, 90]}>
        <mesh position={[0, 0.4, 0]} receiveShadow>
          <cylinderGeometry args={[8, 10, 0.8, 32]} />
          <meshStandardMaterial color="#9babb3" roughness={0.84} />
        </mesh>
        <mesh position={[0, 5.5, 0]} castShadow>
          <cylinderGeometry args={[0.65, 1.1, 10, 12]} />
          <meshStandardMaterial color="#c8d8db" metalness={0.58} roughness={0.32} />
        </mesh>
        <mesh position={[0, 11.1, 0]} castShadow>
          <icosahedronGeometry args={[2.3, 1]} />
          <meshStandardMaterial color="#68efe1" roughness={0.16} metalness={0.38}
            emissive="#1e9695" emissiveIntensity={0.45} />
        </mesh>
        <pointLight position={[0, 10.5, 0]} color="#73f6e5" intensity={12} distance={22} decay={2} />
      </group>
      {[-32, -12, 12, 32].map((x) => (
        <group key={x} position={[x, 0, 84]}>
          <mesh position={[0, 0.22, 0]} receiveShadow>
            <boxGeometry args={[7, 0.44, 3.5]} />
            <meshStandardMaterial color="#b5c1c6" roughness={0.9} />
          </mesh>
          <mesh position={[0, 1.0, 0]} castShadow>
            <boxGeometry args={[5.9, 1.25, 1.45]} />
            <meshStandardMaterial color="#254858" roughness={0.48} metalness={0.34} />
          </mesh>
          <mesh position={[0, 1.3, -0.76]}>
            <planeGeometry args={[4.6, 0.32]} />
            <meshBasicMaterial color="#6de0d5" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Road({
  bounds,
  axis,
}: {
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  axis: "x" | "z";
}) {
  const width = bounds.maxX - bounds.minX;
  const depth = bounds.maxZ - bounds.minZ;
  // Self-contained deterministic asphalt detail: no paid assets or CDN
  // dependencies; UV frequency follows the real-world road dimensions.
  const asphalt = useMemo(() => {
    const n = 128;
    const pixels = new Uint8Array(n * n * 4);
    let seed = 7331;
    for (let i = 0; i < n * n; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const v = 120 + (seed >>> 27);
      const offset = i * 4;
      pixels[offset] = v;
      pixels[offset + 1] = v;
      pixels[offset + 2] = v + 3;
      pixels[offset + 3] = 255;
    }
    const t = new THREE.DataTexture(pixels, n, n, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(Math.max(1, width / 5), Math.max(1, depth / 5));
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  }, [width, depth]);
  useEffect(() => () => asphalt.dispose(), [asphalt]);
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cz = (bounds.minZ + bounds.maxZ) / 2;

  // Dashed centre line along the road's long axis.
  const dashes = useMemo(() => {
    const length = axis === "x" ? width : depth;
    const positions: number[] = [];
    for (let d = -length / 2 + 2; d < length / 2 - 2; d += 6) {
      positions.push(d);
    }
    return positions;
  }, [axis, width, depth]);

  return (
    <group position={[cx, 0, cz]}>
      <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial color="#75838b" map={asphalt} bumpMap={asphalt} bumpScale={0.014} roughness={0.97} />
      </mesh>
      {dashes.map((d, i) => (
        <mesh
          key={i}
          position={axis === "x" ? [d, 0.02, 0] : [0, 0.02, d]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={axis === "x" ? [3, 0.25] : [0.25, 3]} />
          <meshStandardMaterial color="#f5efce" roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
}

/** Zebra markings are visual guidance only; vehicle AI still follows fixed lanes. */
function Crosswalk({ x, z, axis }: { x: number; z: number; axis: "x" | "z" }) {
  return (
    <group position={[x, 0.035, z]}>
      {Array.from({ length: 6 }, (_, i) => {
        const offset = (i - 2.5) * 0.75;
        return (
          <mesh
            key={i}
            position={axis === "z" ? [offset, 0, 0] : [0, 0, offset]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <planeGeometry args={axis === "z" ? [0.48, 5.5] : [5.5, 0.48]} />
            <meshStandardMaterial color="#dce5e7" roughness={0.86} />
          </mesh>
        );
      })}
    </group>
  );
}

function CityBuilding({ placement }: { placement: CityBuildingPlacement }) {
  const gltf = useGLTF(modelUrl(placement.model));

  const { cloned, scale, yOffset } = useMemo(() => {
    const clonedScene = gltf.scene.clone(true);
    clonedScene.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    // Non-uniform normalisation: footprint drives XZ (matching the
    // collision AABB in cityLayout.ts), target height drives Y.
    const box = new THREE.Box3().setFromObject(clonedScene);
    const size = box.getSize(new THREE.Vector3());
    const horizontal = Math.max(size.x, size.z) || 1;
    const xzScale = placement.footprint / horizontal;
    const yScale = placement.height / (size.y || 1);
    return {
      cloned: clonedScene,
      scale: [xzScale, yScale, xzScale] as [number, number, number],
      yOffset: -box.min.y * yScale,
    };
  }, [gltf, placement.footprint, placement.height]);

  return (
    <group position={[placement.x, 0, placement.z]} rotation={[0, placement.rotationY, 0]}>
      <primitive object={cloned} scale={scale} position={[0, yOffset, 0]} />
    </group>
  );
}

function modelUrl(model: CityBuildingModelId): string {
  return `/models/city/${model}.glb`;
}

const TREE_URL = "/models/city/tree-large.glb";

function CityTreeModel({ x, z, scale }: { x: number; z: number; scale: number }) {
  const gltf = useGLTF(TREE_URL);
  const { cloned, factor, yOffset } = useMemo(() => {
    const clonedScene = gltf.scene.clone(true);
    clonedScene.traverse((child) => {
      if (child instanceof THREE.Mesh) child.castShadow = true;
    });
    const box = new THREE.Box3().setFromObject(clonedScene);
    const size = box.getSize(new THREE.Vector3());
    const targetHeight = 5 * scale;
    const f = targetHeight / (size.y || 1);
    return { cloned: clonedScene, factor: f, yOffset: -box.min.y * f };
  }, [gltf, scale]);

  return <primitive object={cloned} position={[x, yOffset, z]} scale={factor} />;
}

function StreetLamp({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 2.2, 0]} castShadow>
        <cylinderGeometry args={[0.07, 0.09, 4.4, 8]} />
        <meshStandardMaterial color="#3c4148" roughness={0.6} metalness={0.5} />
      </mesh>
      <mesh position={[0, 4.45, 0]}>
        <sphereGeometry args={[0.22, 12, 12]} />
        <meshStandardMaterial color="#ffe9b0" emissive="#ffd980" emissiveIntensity={1.4} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function preloadCityModels(): void {
  const models = new Set(CITY_BUILDINGS.map((b) => modelUrl(b.model)));
  for (const url of models) useGLTF.preload(url);
  useGLTF.preload(TREE_URL);
}
