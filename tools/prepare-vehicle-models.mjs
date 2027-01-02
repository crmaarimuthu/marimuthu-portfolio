#!/usr/bin/env node
/**
 * Prepares the vinish.dev vehicle models (CC BY 4.0, see
 * assets/ASSET_LICENSES.md) for the city.
 *
 *   node tools/prepare-vehicle-models.mjs <source-dir> <out-dir> [id ...]
 *
 * Each source GLB ships three levels of detail as sibling roots
 * (`Body`, `Body_LOD1`, `Body_LOD2`) plus `COL_*` collision hulls and
 * opening-part animations. For every vehicle this writes
 *   <id>.glb      LOD1 (the close-up mesh in the game, ~40–70k triangles)
 *   <id>-far.glb  LOD2 (~10–20k triangles)
 * and, with --near, <id>-near.glb from LOD0 (not shipped by default).
 *
 * Steps per level:
 *  1. keep only that level's root, drop collision hulls, animations and
 *     effect-only meshes (exhaust puffs, light beams);
 *  2. rename the wheels to the names src/vehicles/realisticCar.ts expects
 *     (WheelFrontL … WheelRearR; a bike has WheelFrontC / WheelRearC);
 *  3. draw-call reduction: the sources use 50–80 materials, most of them
 *     untextured factor-only materials (chrome, rubber, trim, engine
 *     parts). Those are bucketed by metalness/roughness/sidedness and their
 *     base colour is baked into a COLOR_0 vertex attribute, so a car body
 *     drops to ~15–25 materials. Textured, emissive, transparent,
 *     clearcoat and `Paint_*` materials are kept as authored;
 *  4. prune/dedup, WebP textures (512 px close, 128 px far), quantisation
 *     and meshopt compression (same pipeline as tools/compress-models.mjs).
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, textureCompress, meshopt, quantize } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";

/** Vehicle id → source file (vinish.dev slug). */
export const VEHICLES = {
  taxi: "city-taxi.glb",
  police: "police-pursuit-saloon.glb",
  suv: "luxury-suv.glb",
  van: "vip-luxury-van.glb",
  delivery: "box-delivery-truck.glb",
  truck: "luxury-crew-cab-pickup.glb",
  sedan: "electric-luxury-fastback.glb",
  motorcycle: "race-sport-bike.glb",
};

const args = process.argv.slice(2);
const near = args.includes("--near");
const [srcDir, outDir, ...only] = args.filter((a) => !a.startsWith("--"));
if (!srcDir || !outDir) {
  console.error("usage: prepare-vehicle-models.mjs <source-dir> <out-dir> [id ...] [--near]");
  process.exit(2);
}

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });

const LOD_SUFFIX = /_LOD(\d)$/;
const levelOf = (name) => Number(LOD_SUFFIX.exec(name)?.[1] ?? 0);

/** Source wheel names → canonical. */
function canonicalWheel(name) {
  const n = name.replace(LOD_SUFFIX, "");
  const table = [
    [/^Wheel_(FL|Front_L|1_Left)$/, "WheelFrontL"],
    [/^Wheel_(FR|Front_R|1_Right)$/, "WheelFrontR"],
    [/^Wheel_(RL|Rear_L|2_Left)$/, "WheelRearL"],
    [/^Wheel_(RR|Rear_R|2_Right)$/, "WheelRearR"],
    [/^Wheel_Front$/, "WheelFrontC"],
    [/^Wheel_Rear$/, "WheelRearC"],
  ];
  for (const [re, out] of table) if (re.test(n)) return out;
  return null;
}

/** Meshes that only exist for effects the game does not play. */
const EFFECT_NODE = /^(Puff_\d+|Beam|Smoke)/;
const EFFECT_MATERIAL = /^(Smoke_Puff|Beam_Light|Collision)$/;

/**
 * Bucket key. Close-up meshes keep 4 roughness steps per metal class; the
 * far mesh only separates metal from non-metal and glossy from rough.
 */
function bucketKey(m, far) {
  const mb = m.getMetallicFactor() < 0.5 ? 0 : 1;
  const r = m.getRoughnessFactor();
  const rb = far ? (r < 0.45 ? 0.3 : 0.75) : Math.min(1, Math.round(r * 4) / 4);
  return `${mb}_${rb.toFixed(2)}_${!far && m.getDoubleSided() ? 2 : 1}`;
}

const hasTexture = (m) => Boolean(m.getBaseColorTexture() || m.getNormalTexture() || m.getMetallicRoughnessTexture() || m.getEmissiveTexture() || m.getOcclusionTexture());

/**
 * Close-up: collapse untextured, opaque, non-emissive, non-paint factor
 * materials. Far: collapse everything opaque except paint (textures are
 * replaced by their average colour; lamps lose their glow, the
 * VehicleSignals overlay lights the driven car).
 */
function isCollapsible(m, far) {
  if (!m) return false;
  if (m.getAlphaMode() === "BLEND") return false;
  if (/^Paint/.test(m.getName())) return false;
  if (far) return true;
  if (m.getAlphaMode() !== "OPAQUE") return false;
  if (m.listExtensions().length > 0) return false; // clearcoat etc.
  if (hasTexture(m)) return false;
  const e = m.getEmissiveFactor();
  if (e[0] + e[1] + e[2] > 0.001) return false;
  return true;
}

/** Cabin and engine-bay parts: invisible through tinted glass at far-LOD distances. */
const INTERIOR_MATERIAL = /^(Seat|Seat_Insert|Carpet|Boot_Carpet|Headliner.*|Screens|Screen_Edge|Pedal|Belt.*|Skin|Piano|Speaker|Bay|Engine_.*|Hose|Reservoir|Fluid_Cap|Radiator|Dials|Switch_.*|Sight|Cable)$/;

const meanColor = new Map();
/** Average linear colour of a base-colour texture (for far-mesh baking). */
async function textureMean(tex) {
  if (meanColor.has(tex)) return meanColor.get(tex);
  const { channels } = await sharp(Buffer.from(tex.getImage())).stats();
  const toLinear = (c) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const mean = [toLinear(channels[0].mean), toLinear(channels[1].mean), toLinear(channels[2].mean)];
  meanColor.set(tex, mean);
  return mean;
}

async function build(id, file, level, outName, texSize, { far = false } = {}) {
  const doc = await io.read(path.join(srcDir, file));
  const root = doc.getRoot();
  for (const a of root.listAnimations()) a.dispose();
  // Sources put each LOD (and the collision hulls) in its own glTF scene;
  // older exports put them side by side in one scene. Handle both.
  let kept = null;
  for (const scene of root.listScenes()) {
    for (const top of scene.listChildren()) {
      const name = top.getName();
      if (name.startsWith("COL_") || levelOf(name) !== level) {
        top.traverse((n) => n.getMesh()?.dispose());
        top.dispose();
      }
    }
    if (scene.listChildren().length > 0 && !kept) kept = scene;
    else scene.dispose();
  }
  if (!kept) throw new Error(`${file}: no scene for LOD${level}`);
  root.setDefaultScene(kept);
  const wheels = [];
  for (const n of root.listNodes()) {
    if (EFFECT_NODE.test(n.getName()) || (far && /^Steering_Wheel/.test(n.getName()))) {
      n.getMesh()?.dispose();
      n.setMesh(null);
      continue;
    }
    const wheel = canonicalWheel(n.getName());
    n.setName(wheel ?? n.getName().replace(LOD_SUFFIX, ""));
    if (wheel) wheels.push(wheel);
  }

  // Draw-call reduction: bake untextured factor materials into vertex colour.
  const buckets = new Map();
  let collapsed = 0;
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial();
      if (mat && (EFFECT_MATERIAL.test(mat.getName()) || (far && INTERIOR_MATERIAL.test(mat.getName())))) {
        mesh.removePrimitive(prim);
        continue;
      }
      if (!isCollapsible(mat, far) || prim.getAttribute("COLOR_0")) continue;
      const key = bucketKey(mat, far);
      let target = buckets.get(key);
      if (!target) {
        const [mb, rb] = key.split("_").map(Number);
        target = doc.createMaterial(`Baked_${key}`)
          .setBaseColorFactor([1, 1, 1, 1])
          .setMetallicFactor(mb)
          .setRoughnessFactor(rb)
          .setDoubleSided(!far && mat.getDoubleSided());
        buckets.set(key, target);
      }
      const pos = prim.getAttribute("POSITION");
      const count = pos.getCount();
      const factor = mat.getBaseColorFactor();
      const tex = mat.getBaseColorTexture();
      const mean = tex ? await textureMean(tex) : [1, 1, 1];
      const e = mat.getEmissiveFactor();
      // A lit lamp should still read bright from afar: add its emission.
      const glow = Math.min(1, (e[0] + e[1] + e[2]) / 3);
      const [r, g, b] = [0, 1, 2].map((i) => Math.min(1, factor[i] * mean[i] * (1 - glow) + e[i] * glow));
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
      const buffer = pos.getBuffer();
      prim.setAttribute("COLOR_0", doc.createAccessor().setType("VEC3").setArray(colors).setBuffer(buffer));
      prim.setMaterial(target);
      // The baked material has no textures: drop the now-unused UVs/tangents.
      if (far) for (const sem of ["TEXCOORD_0", "TEXCOORD_1", "TANGENT"]) prim.setAttribute(sem, null);
      collapsed++;
    }
  }

  await doc.transform(
    prune(),
    dedup(),
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: [texSize, texSize], quality: 85 }),
    quantize(),
    meshopt({ encoder: MeshoptEncoder, level: "medium" }),
  );
  const out = path.join(outDir, outName);
  await io.write(out, doc);
  const prims = root.listMeshes().flatMap((m) => m.listPrimitives());
  const tris = prims.reduce((s, p) => s + (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3, 0);
  const record = {
    id,
    file: outName,
    source: file,
    level,
    bytes: fs.statSync(out).size,
    triangles: Math.round(tris),
    materials: root.listMaterials().length,
    collapsedPrimitives: collapsed,
    wheels: [...new Set(wheels)].sort(),
  };
  console.log(`${outName}: ${(record.bytes / 1024).toFixed(0)} KB, ${record.triangles} tris, ${record.materials} materials, wheels ${record.wheels.join(",")}`);
  return record;
}

fs.mkdirSync(outDir, { recursive: true });
const manifest = [];
for (const [id, file] of Object.entries(VEHICLES)) {
  if (only.length && !only.includes(id)) continue;
  if (near) manifest.push(await build(id, file, 0, `${id}-near.glb`, 1024));
  manifest.push(await build(id, file, 1, `${id}.glb`, 512));
  manifest.push(await build(id, file, 2, `${id}-far.glb`, 128, { far: true }));
}
const manifestPath = path.join(outDir, "vinish-manifest.json");
const previous = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")).files : [];
const merged = [...previous.filter((p) => !manifest.some((m) => m.file === p.file)), ...manifest].sort((a, b) => a.file.localeCompare(b.file));
fs.writeFileSync(manifestPath, JSON.stringify({
  source: "https://vinish.dev/free-3d-models/ (vinish.dev, CC BY 4.0)",
  licence: "https://creativecommons.org/licenses/by/4.0/",
  tool: "tools/prepare-vehicle-models.mjs",
  files: merged,
}, null, 2) + "\n");
