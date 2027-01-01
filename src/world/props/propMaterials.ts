import * as THREE from "three";

const glassCache = new Map<string, THREE.Material>();

/**
 * Cheap glass for props. A material with KHR_materials_transmission makes
 * three.js render the whole opaque scene a second time into a
 * transmission target every frame it is visible. One wall clock or
 * pendant lamp cost the cafe 6 FPS on Intel UHD 620 (LOW preset,
 * interior probe). Props get plain alpha-blended glass instead.
 */
export function propMaterial(material: THREE.Material): THREE.Material {
  const phys = material as THREE.MeshPhysicalMaterial;
  if (!phys.isMeshPhysicalMaterial || !(phys.transmission > 0)) return material;
  let hit = glassCache.get(material.uuid);
  if (!hit) {
    const m = phys.clone();
    m.transmission = 0;
    m.thickness = 0;
    m.transparent = true;
    m.opacity = Math.min(m.opacity, 0.3);
    m.depthWrite = false;
    hit = m;
    glassCache.set(material.uuid, hit);
  }
  return hit;
}

/** Lamp parts that emit: glass shades, globes and bulbs. */
const GLOW_RE = /glass|globe|_light$|bulb/i;
const glowCache = new Map<string, THREE.Material>();

/**
 * A lit version of a lamp's shade material: HDR emissive so bloom picks
 * it up. Cached per (material, colour), so every copy of a lamp shares
 * one material and one shader program.
 */
export function glowMaterial(material: THREE.Material, color: string, intensity = 2.2): THREE.Material {
  if (!GLOW_RE.test(material.name) || !(material as THREE.MeshStandardMaterial).isMeshStandardMaterial) return material;
  const key = material.uuid + color + intensity;
  let hit = glowCache.get(key);
  if (!hit) {
    const m = (material as THREE.MeshStandardMaterial).clone();
    m.emissive.set(color);
    m.emissiveIntensity = intensity;
    // Opaque: a lit shade reads as a diffuser, and transparent sorting is
    // not needed for small fixtures.
    m.transparent = false;
    m.opacity = 1;
    m.depthWrite = true;
    if ((m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) (m as THREE.MeshPhysicalMaterial).transmission = 0;
    hit = m;
    glowCache.set(key, hit);
  }
  return hit;
}
