#!/usr/bin/env node
/**
 * Asset compression for glTF/GLB models (docs/architecture/ASSET_PIPELINE.md).
 *
 *   node tools/compress-models.mjs inspect <in.glb>
 *   node tools/compress-models.mjs compress <in.glb> <out.glb> [--tex 1024] [--simplify 0.5] [--error 0.001]
 *        [--drop-anim] [--keep-nodes] [--no-quantize]
 *
 * Pipeline: dedup → prune → weld → optional simplify (meshoptimizer) →
 * resample animation → textures re-encoded to WebP and capped at --tex px →
 * EXT_meshopt_compression with quantised attributes. three's GLTFLoader
 * decodes both (MeshoptDecoder + EXT_texture_webp), drei's useGLTF wires
 * the decoder by default.
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import {
  dedup, prune, weld, simplify, resample, textureCompress, meshopt, inspect as inspectDoc, quantize,
} from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import fs from "node:fs";

const [, , mode, input, output, ...rest] = process.argv;
const opt = (name, def) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : def;
};
const flag = (name) => rest.includes(`--${name}`);

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

function summary(doc) {
  const report = inspectDoc(doc);
  const tris = report.meshes.properties.reduce((s, m) => s + (m.glPrimitives ?? 0), 0);
  const verts = report.meshes.properties.reduce((s, m) => s + (m.vertices ?? 0), 0);
  return {
    meshes: report.meshes.properties.length,
    triangles: tris,
    vertices: verts,
    materials: report.materials.properties.map((m) => m.name),
    textures: report.textures.properties.map((t) => `${t.name || t.uri} ${t.resolution} ${t.mimeType} ${(t.size / 1024).toFixed(0)}KB`),
    animations: report.animations.properties.map((a) => `${a.name} ${a.duration?.toFixed?.(2)}s ch=${a.channels}`),
    skins: doc.getRoot().listSkins().map((s) => `${s.getName()} joints=${s.listJoints().length}`),
    scenes: report.scenes.properties.map((s) => `${s.name} bbox=${JSON.stringify(s.bboxMin)}..${JSON.stringify(s.bboxMax)}`),
  };
}

if (mode === "inspect") {
  const doc = await io.read(input);
  console.log(JSON.stringify(summary(doc), null, 2));
  process.exit(0);
}

if (mode !== "compress" || !input || !output) {
  console.error("usage: compress-models.mjs inspect <in> | compress <in> <out> [--tex N] [--simplify R]");
  process.exit(2);
}

const doc = await io.read(input);
const before = fs.statSync(input).size;
const texSize = Number(opt("tex", 1024));
const ratio = Number(opt("simplify", 1));
const error = Number(opt("error", 0.001));

if (flag("drop-anim")) for (const a of doc.getRoot().listAnimations()) a.dispose();

const steps = [dedup(), prune({ keepLeaves: flag("keep-nodes") }), weld()];
if (ratio < 1) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio, error }));
steps.push(
  resample(),
  textureCompress({ encoder: sharp, targetFormat: "webp", resize: [texSize, texSize], quality: 82 }),
);
if (!flag("no-quantize")) steps.push(quantize());
steps.push(meshopt({ encoder: MeshoptEncoder, level: "medium" }));
await doc.transform(...steps);
await io.write(output, doc);
const after = fs.statSync(output).size;
console.log(JSON.stringify({ input, output, beforeKB: Math.round(before / 1024), afterKB: Math.round(after / 1024), ...summary(doc) }, null, 2));
