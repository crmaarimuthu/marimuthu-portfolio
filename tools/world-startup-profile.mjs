/** CPU profile from navigation to shadersReady: top self/inclusive functions and callers of renderer.render. */
import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--enable-gpu","--ignore-gpu-blocklist","--use-angle=default"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
if (process.env.QUALITY) await page.addInitScript((q) => localStorage.setItem("portfolio.qualityOverride", q), process.env.QUALITY);
const cdp = await page.context().newCDPSession(page);
await cdp.send("Profiler.enable");
await cdp.send("Profiler.setSamplingInterval", { interval: 500 });
await cdp.send("Profiler.start");
await page.goto("http://127.0.0.1:3100/city");
await page.waitForFunction(() => window.__WORLD_DEBUG__?.state?.().performance?.shadersReady, null, { timeout: 150000 });
const { profile } = await cdp.send("Profiler.stop");
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const parent = new Map(); for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const self = new Map(), incl = new Map();
const key = (n) => `${n.callFrame.functionName || "(anon)"} ${n.callFrame.url.split("/").pop()}:${n.callFrame.lineNumber}`;
for (let i = 0; i < profile.samples.length; i++) {
  const d = profile.timeDeltas[i] / 1000;
  let n = byId.get(profile.samples[i]);
  self.set(key(n), (self.get(key(n)) ?? 0) + d);
  const seen = new Set();
  for (let id = n.id; id !== undefined; id = parent.get(id)) { const k = key(byId.get(id)); if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) ?? 0) + d); } }
}
const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${v.toFixed(0).padStart(6)} ms  ${k}`).join("\n");
// Caller chains of WebGLRenderer.render (by time).
const chains = new Map();
for (let i = 0; i < profile.samples.length; i++) {
  const d = profile.timeDeltas[i] / 1000;
  const stack = [];
  for (let id = profile.samples[i]; id !== undefined; id = parent.get(id)) stack.push(byId.get(id));
  const idx = stack.findIndex((n) => n.callFrame.functionName === "render" && n.callFrame.lineNumber === 381);
  if (idx < 0) continue;
  const k = stack.slice(idx + 1, idx + 7).map(key).join(" <- ");
  chains.set(k, (chains.get(k) ?? 0) + d);
}
console.log("RENDER CALLERS\n" + [...chains.entries()].sort((a,b)=>b[1]-a[1]).slice(0,6).map(([k,v])=>`${v.toFixed(0)} ms ${k}`).join("\n"));
console.log("SELF\n" + top(self, 22) + "\nINCLUSIVE\n" + top(incl, 45));
await browser.close();
