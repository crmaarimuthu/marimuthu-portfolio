#!/usr/bin/env node
/**
 * Prepares the Khronos "CarConcept" sample (CC-BY 4.0, Eric Chadwick /
 * Darmstadt Graphics Group, from a CC0 model by Unity Fan) for the city.
 * See assets/ASSET_LICENSES.md.
 *
 *   node tools/prepare-car-model.mjs <CarConcept.glb> <out-dir>
 *
 * 1. Removes trademarks: the licence plate and the tyre sidewall carry the
 *    Khronos and 3D Commerce logos (trademarks, not covered by CC-BY).
 *    The plate gets a plain generated plate; the sidewall logos are painted
 *    over with the sidewall's own rubber colour.
 * 2. Drops the KHR_materials_variants extension and the unused variant
 *    materials (paint colours are set at runtime instead).
 * 3. Writes two compressed files: full detail and a simplified LOD.
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, weld, simplify, resample, textureCompress, meshopt, quantize } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";

const [, , input, outDir] = process.argv;
if (!input || !outDir) {
  console.error("usage: prepare-car-model.mjs <CarConcept.glb> <out-dir>");
  process.exit(2);
}
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });

async function build(lodRatio, outName, texSize, { error = 0.002, dropInterior = false } = {}) {
  const doc = await io.read(input);
  const root = doc.getRoot();

  // The far LOD is seen through tinted glass at 40 m+: the cabin and engine are invisible.
  if (dropInterior) {
    for (const n of root.listNodes()) {
      if (/^(Interior|Engine)/.test(n.getName())) {
        n.getMesh()?.dispose();
        n.setMesh(null);
      }
    }
  }

  // Variants: keep the default (Carmine) mapping only.
  for (const ext of root.listExtensionsUsed()) {
    if (ext.extensionName === "KHR_materials_variants") ext.dispose();
  }

  const plate = root.listMaterials().find((m) => m.getName() === "License");
  const plateTex = plate?.getBaseColorTexture();
  // Other materials reference the logo texture as an emissive map; detach it.
  for (const m of root.listMaterials()) {
    if (m !== plate && m.getEmissiveTexture() === plateTex) {
      m.setEmissiveTexture(null);
      m.setEmissiveFactor([0, 0, 0]);
    }
  }
  if (plate && plateTex) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="128">
      <rect width="512" height="128" fill="#f2f2ee"/>
      <rect x="6" y="6" width="500" height="116" rx="10" fill="none" stroke="#1c1c1c" stroke-width="6"/>
      <text x="256" y="90" font-family="Arial, Helvetica, sans-serif" font-size="70" font-weight="700"
        text-anchor="middle" fill="#1c1c1c" letter-spacing="8">MR 2026</text></svg>`;
    // The texture is used with its own UV layout; a full-frame plate matches it.
    const png = await sharp(Buffer.from(svg)).png().toBuffer();
    const fresh = doc.createTexture("plate").setImage(png).setMimeType("image/png");
    plate.setBaseColorTexture(fresh);
  }

  const tyre = root.listMaterials().find((m) => m.getName() === "Tireside");
  const tyreTex = tyre?.getBaseColorTexture();
  if (tyreTex) {
    // Logos sit in two narrow bands at the left and right of the 1024² map.
    const img = sharp(Buffer.from(tyreTex.getImage()));
    const { width, height } = await img.metadata();
    const bg = { r: 29, g: 29, b: 29, alpha: 1 };
    const band = (x) => ({ input: { create: { width: Math.round(width * 0.1), height: Math.round(height * 0.3), channels: 4, background: bg } }, left: Math.round(x * width), top: Math.round(height * 0.34) });
    const out = await img.composite([band(0.0), band(0.9)]).png().toBuffer();
    tyreTex.setImage(out);
  }

  const steps = [dedup(), prune(), weld()];
  if (lodRatio < 1) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio: lodRatio, error }));
  steps.push(
    resample(),
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: [texSize, texSize], quality: 85 }),
    quantize(),
    meshopt({ encoder: MeshoptEncoder, level: "medium" }),
  );
  await doc.transform(...steps);
  const out = path.join(outDir, outName);
  await io.write(out, doc);
  const tris = root.listMeshes().flatMap((m) => m.listPrimitives()).reduce((s, p) => s + (p.getIndices()?.getCount() ?? 0) / 3, 0);
  console.log(`${outName}: ${(fs.statSync(out).size / 1024).toFixed(0)} KB, ${Math.round(tris)} triangles, ${root.listMaterials().length} materials`);
}

fs.mkdirSync(outDir, { recursive: true });
await build(1, "concept-car.glb", 1024);
await build(0.3, "concept-car-lod.glb", 512);
await build(0.12, "concept-car-far.glb", 256, { error: 0.02, dropInterior: true });
