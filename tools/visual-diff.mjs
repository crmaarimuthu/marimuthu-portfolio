/**
 * Pixel difference between same-named frames in two folders.
 *
 * Frames are reduced to 320×180 grey (sharp) and compared per pixel:
 * mean absolute difference (0-255) and the share of pixels that changed
 * by more than 24 levels. Live frames always differ a little (traffic,
 * pedestrians, water), so this flags large unintended changes; it is not
 * a pass/fail gate.
 *
 * Usage: node tools/visual-diff.mjs <dirBefore> <dirAfter> [out.json]
 */
import sharp from "sharp";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [a, b, out] = process.argv.slice(2);
if (!a || !b) throw new Error("usage: node tools/visual-diff.mjs <dirBefore> <dirAfter> [out.json]");
const grey = (file) => sharp(file).resize(320, 180, { fit: "fill" }).greyscale().raw().toBuffer();
const names = readdirSync(a).filter((n) => /\.(jpe?g|png)$/i.test(n) && readdirSync(b).includes(n)).sort();
const rows = [];
for (const name of names) {
  const [pa, pb] = await Promise.all([grey(join(a, name)), grey(join(b, name))]);
  let sum = 0, changed = 0, lumA = 0, lumB = 0;
  for (let i = 0; i < pa.length; i++) {
    const d = Math.abs(pa[i] - pb[i]);
    sum += d; if (d > 24) changed++;
    lumA += pa[i]; lumB += pb[i];
  }
  const n = pa.length;
  rows.push({ name, meanAbsDiff: +(sum / n).toFixed(1), changedPct: +(100 * changed / n).toFixed(1), lumBefore: +(lumA / n).toFixed(1), lumAfter: +(lumB / n).toFixed(1) });
}
for (const r of rows) console.log(`${r.name.padEnd(34)} diff ${String(r.meanAbsDiff).padStart(5)}  changed ${String(r.changedPct).padStart(5)} %  lum ${r.lumBefore} → ${r.lumAfter}`);
if (out) writeFileSync(out, JSON.stringify({ before: a, after: b, rows }, null, 2));
