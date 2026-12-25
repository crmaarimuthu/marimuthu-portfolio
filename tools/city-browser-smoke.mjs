/**
 * Browser smoke test for the REAL Next.js /city route.
 * No Playwright/Puppeteer dependency: uses installed Chrome and Node 24 CDP.
 * Collects a screenshot, WebGL availability, JS exceptions and 120 RAF frames.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const origin = process.env.CITY_URL || "http://127.0.0.1:3000/city";
const browserNames = [process.env.CHROME_BIN, "google-chrome", "google-chrome-stable", "chromium", "chromium-browser"].filter(Boolean);
const chromeBin = browserNames.find((name) => spawnSync("which", [name], { encoding: "utf8" }).status === 0);
if (!chromeBin) throw new Error("Chrome/Chromium missing: cannot perform browser QA.");

const chrome = spawn(chromeBin, [
  "--headless=new", "--no-sandbox", "--disable-dev-shm-usage",
  "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader",
  "--remote-debugging-port=9222", "--user-data-dir=/tmp/marimuthu-city-smoke-chrome",
  "--window-size=1400,900", "about:blank",
], { stdio: "ignore" });
chrome.on("error", (error) => { console.error("Chrome process error:", error); });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let ws;

try {
  let target;
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const response = await fetch("http://127.0.0.1:9222/json/list");
      const pages = await response.json();
      target = pages.find((page) => page.type === "page" && page.webSocketDebuggerUrl);
      if (target) break;
    } catch { /* Chrome still launching. */ }
    await pause(250);
  }
  if (!target) throw new Error("Chrome DevTools never became reachable.");
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("CDP connection timeout")), 10000);
    ws.addEventListener("open", () => { clearTimeout(timeout); resolve(); }, { once: true });
    ws.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("CDP socket error")); }, { once: true });
  });

  let nextId = 0;
  const pending = new Map();
  const exceptions = [];
  ws.addEventListener("message", (event) => {
    const data = JSON.parse(String(event.data));
    if (data.id && pending.has(data.id)) {
      const request = pending.get(data.id);
      clearTimeout(request.timer);
      pending.delete(data.id);
      if (data.error) request.reject(new Error(JSON.stringify(data.error)));
      else request.resolve(data.result);
    }
    if (data.method === "Runtime.exceptionThrown") {
      const info = data.params?.exceptionDetails;
      exceptions.push(info?.exception?.description || info?.text || "Unspecified JS exception");
    }
  });
  const cdp = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error("CDP timed out: " + method)); }, 30000);
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error("Browser evaluation failed: " + result.exceptionDetails.text);
    return result.result.value;
  };
  await cdp("Page.enable");
  await cdp("Runtime.enable");
  await cdp("Page.navigate", { url: origin });

  let canvas = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    canvas = await evaluate("Boolean(document.querySelector('canvas'))");
    if (canvas) break;
    await pause(250);
  }
  if (!canvas) throw new Error("The /city route never mounted a WebGL canvas.");
  await pause(7000);

  const metrics = await evaluate([
    "(async function () {",
    "const canvas=document.querySelector('canvas');",
    "const gl=canvas && (canvas.getContext('webgl2') || canvas.getContext('webgl'));",
    "const samples=await new Promise(resolve=>{",
    "const steps=[];let previous=0;let finished=false;",
    "const done=()=>{if(!finished){finished=true;resolve(steps);}};",
    "const raf=t=>{if(finished)return;if(previous)steps.push(t-previous);previous=t;",
    "if(steps.length>=120)done();else requestAnimationFrame(raf);};",
    "requestAnimationFrame(raf);setTimeout(done,10000);",
    "});",
    "const total=samples.reduce((a,b)=>a+b,0);",
    "const avg=samples.length?total/samples.length:0;",
    "const sorted=[...samples].sort((a,b)=>a-b);",
    "return {url:location.pathname,webgl:Boolean(gl),canvasWidth:canvas?.width||0,",
    "canvasHeight:canvas?.height||0,frames:samples.length,",
    "fps:avg>0?Number((1000/avg).toFixed(1)):0,",
    "frameP95ms:sorted.length?Number(sorted[Math.min(sorted.length-1,Math.floor(sorted.length*.95))].toFixed(1)):0,",
    "over33ms:samples.filter(d=>d>33.3).length,",
    "loadingScreen:document.body.innerText.includes('Entering the office')};",
    "})()",
  ].join(""));

  mkdirSync("artifacts", { recursive: true });
  const screenshot = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync("artifacts/city-browser.png", Buffer.from(screenshot.data, "base64"));
  writeFileSync("artifacts/city-metrics.json", JSON.stringify({ ...metrics, exceptions }, null, 2));
  // Exercise an actual browser UI navigation and capture an interior scene.
  const travelResult = await evaluate([
    "(() => {",
    "const toggle=document.querySelector('.city-fast-travel-toggle');",
    "if(!toggle)return 'missing fast-travel menu';",
    "toggle.click();",
    "return 'menu opened';",
    "})()",
  ].join(""));
  for (let retry = 0; retry < 25; retry++) {
    if (await evaluate("document.querySelectorAll(\u0027.city-destination\u0027).length > 0")) break;
    await pause(400);
  }
  const travelSelection = await evaluate([
    "(() => {",
    "const buttons=[...document.querySelectorAll('.city-destination')];",
    "const home=buttons.find(el=>el.textContent?.includes('Walkable House'));",
    "if(!home)return 'missing house destination';",
    "home.click();",
    "return 'home selected';",
    "})()",
  ].join(""));
  await pause(5200); // SwiftShader can take several seconds for a rendered frame.
  const residenceScreenshot = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync("artifacts/city-residential-view.png", Buffer.from(residenceScreenshot.data, "base64"));
  const arrived = await evaluate("document.querySelector('.city-location strong')?.textContent?.trim() || ''");
  console.log("Fast travel:", travelResult, travelSelection, "location:", arrived);
  if (travelResult !== "menu opened" || travelSelection !== "home selected") {
    throw new Error("Fast travel UI smoke failed.");
  }

  console.log(JSON.stringify({ ...metrics, exceptions }, null, 2));

  if (!metrics.webgl || metrics.canvasWidth < 200 || metrics.frames < 1 || metrics.loadingScreen) {
    throw new Error("Browser smoke failed: WebGL scene absent, no animation frames or stuck loading.");
  }
  if (metrics.frames < 60 || metrics.fps < 20) {
    console.warn("Software-rendering performance is below interactive target. This is a diagnostic, not evidence of GPU-device FPS.");
  }
  if (exceptions.length) throw new Error("Browser encountered uncaught JavaScript exceptions.");
} finally {
  ws?.close();
  chrome.kill("SIGTERM");
}
