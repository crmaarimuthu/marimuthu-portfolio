/**
 * CPU profile of the running /city route (real Chrome, CDP Profiler).
 * Prints the top self-time functions so frame-time regressions can be
 * attributed to code rather than guessed.
 *   node tools/world-profile.mjs [url] [seconds]
 */
import { chromium } from "playwright-core";
import { existsSync } from "node:fs";

const url = process.argv[2] || "http://127.0.0.1:3100/city";
const seconds = Number(process.argv[3] || 4);
const exe = [process.env.CHROME_BIN, "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome"].find((p) => p && existsSync(p));
const browser = await chromium.launch({ executablePath: exe, headless: process.env.HEADED !== "1", args: ["--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
if (process.env.QUALITY) await page.addInitScript((q) => localStorage.setItem("portfolio.qualityOverride", q), process.env.QUALITY);
await page.goto(url);
await page.waitForSelector("canvas");
await page.waitForTimeout(9000);
const fps = await page.evaluate(() => new Promise((r) => { let n = 0; const s = performance.now(); const f = () => { n++; if (performance.now() - s < 3000) requestAnimationFrame(f); else r(n / 3); }; requestAnimationFrame(f); }));
const cdp = await page.context().newCDPSession(page);
await cdp.send("Profiler.enable");
await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
await cdp.send("Profiler.start");
await page.waitForTimeout(seconds * 1000);
const { profile } = await cdp.send("Profiler.stop");
const self = new Map();
const dt = profile.timeDeltas;
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
for (let i = 0; i < profile.samples.length; i++) {
  const n = byId.get(profile.samples[i]);
  const cf = n.callFrame;
  const key = `${cf.functionName || "(anon)"} ${cf.url.split("/").pop()}:${cf.lineNumber}`;
  self.set(key, (self.get(key) || 0) + (dt[i] || 0) / 1000);
}
const total = [...self.values()].reduce((a, b) => a + b, 0);
console.log(`fps(before profiling)=${fps.toFixed(1)}  sampled=${total.toFixed(0)}ms`);
for (const [k, v] of [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25)) {
  console.log(`${((v / total) * 100).toFixed(1).padStart(5)}%  ${v.toFixed(0).padStart(6)}ms  ${k}`);
}
await browser.close();
