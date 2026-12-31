/** Startup timeline probe: long tasks, ready time, warm-up breakdown, large resources. QUALITY=LOW node tools/world-startup-probe.mjs */
import { chromium } from "playwright-core";
const quality = process.env.QUALITY || null;
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--enable-gpu","--ignore-gpu-blocklist","--use-angle=default"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await page.addInitScript((q) => {
  if (q) localStorage.setItem("portfolio.qualityOverride", q);
  window.__LT__ = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__LT__.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: "longtask", buffered: true });
  window.__MARKS__ = {};
  const iv = setInterval(() => {
    const t = Math.round(performance.now());
    if (!window.__MARKS__.canvas && document.querySelector("canvas")) window.__MARKS__.canvas = t;
    if (!window.__MARKS__.loaded && document.querySelector("canvas") && !document.querySelector("[data-loading-screen]")) window.__MARKS__.loaded = t;
    if (window.__WORLD_DEBUG__?.state?.().performance?.shadersReady) { window.__MARKS__.ready = t; clearInterval(iv); }
  }, 50);
}, quality);

await page.goto("http://127.0.0.1:3100/city");
await page.waitForFunction(() => window.__MARKS__?.ready, null, { timeout: 150000 });
await page.waitForTimeout(3000);
const r = await page.evaluate(() => ({ marks: window.__MARKS__, lt: window.__LT__.filter(x=>x[1]>200), perf: window.__WORLD_DEBUG__.state().performance, res: performance.getEntriesByType("resource").filter(e=>e.transferSize>100000).map(e=>[e.name.split("/").slice(-2).join("/"), Math.round(e.transferSize/1024)+"KB", Math.round(e.responseEnd)]) }));
console.log(JSON.stringify(r, null, 1));
await browser.close();
