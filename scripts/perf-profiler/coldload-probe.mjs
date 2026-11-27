// Deterministic cold-load probe for the nomination page. The scenario runner's
// networkidle-based window is noisy for cold-load (the page polls, LCP images vary),
// so this uses a FIXED settle and measures the stable things that the lazy-mount work
// actually moves: total DOM nodes built, hydration long-task time, LCP/FCP, and frame
// budget during load. Runs N times and prints each + the median.
//
// Usage: node coldload-probe.mjs <baseUrl> <nomPath> [runs] [cpuRate] [settleMs]

import { chromium } from "playwright";
import { parseTrace } from "./lib/trace.mjs";

const [baseUrl, nomPath, runsArg, cpuArg, settleArg] = process.argv.slice(2);
const RUNS = Number(runsArg || 3);
const CPU = Number(cpuArg || 4);
const SETTLE = Number(settleArg || 7000);
const URL = baseUrl + nomPath;

const CATS = ["disabled-by-default-devtools.timeline", "disabled-by-default-devtools.timeline.frame",
  "devtools.timeline", "cc", "viz", "blink", "toplevel", "gpu"];

const INIT = `(()=>{window.__p={lt:[],lcp:0,fcp:0};
  const o=(t,cb)=>{try{new PerformanceObserver(cb).observe({type:t,buffered:true})}catch(e){}};
  o("longtask",l=>{for(const e of l.getEntries())window.__p.lt.push(e.duration)});
  o("largest-contentful-paint",l=>{const es=l.getEntries();if(es.length)window.__p.lcp=es[es.length-1].startTime});
  o("paint",l=>{for(const e of l.getEntries())if(e.name==="first-contentful-paint")window.__p.fcp=e.startTime});
})();`;

function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

async function oneRun(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  // Staging (testnet) is password-protected via middleware; this cookie is the same
  // "granted" bypass the /password-login flow sets, so pages render instead of 307ing.
  await ctx.addCookies([{ name: "site-access", value: "granted", domain: "localhost", path: "/" }]);
  const pg = await ctx.newPage();
  await pg.addInitScript(INIT);
  const cdp = await ctx.newCDPSession(pg);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
  await cdp.send("Performance.enable");

  await browser.startTracing(pg, { screenshots: false, categories: CATS });
  await pg.goto(URL, { waitUntil: "domcontentloaded", timeout: 60000 });
  await pg.waitForTimeout(SETTLE); // fixed settle -> deterministic, not networkidle-dependent
  let frames = { pctOverBudget: 0, p95Ms: 0 };
  try {
    const buf = await browser.stopTracing();
    frames = parseTrace(JSON.parse(buf.toString()).traceEvents).frames;
  } catch {}

  const { metrics } = await cdp.send("Performance.getMetrics");
  const M = Object.fromEntries(metrics.map((m) => [m.name, m.value]));
  const inpage = await pg.evaluate(() => ({
    nodes: document.querySelectorAll("*").length,
    lt: window.__p.lt.length,
    ltMs: Math.round(window.__p.lt.reduce((a, b) => a + b, 0)),
    lcp: Math.round(window.__p.lcp),
    fcp: Math.round(window.__p.fcp),
  }));
  await ctx.close();
  return {
    domNodes: inpage.nodes,
    perfNodes: Math.round(M.Nodes || 0),
    jsListeners: Math.round(M.JSEventListeners || 0),
    hydrationLongTasks: inpage.lt,
    hydrationLongTaskMs: inpage.ltMs,
    lcpMs: inpage.lcp,
    fcpMs: inpage.fcp,
    pctOverBudget: frames.pctOverBudget,
    frameP95Ms: frames.p95Ms,
  };
}

const browser = await chromium.launch({ headless: true });
const results = [];
for (let i = 0; i < RUNS; i++) {
  const r = await oneRun(browser);
  results.push(r);
  console.log(`run ${i + 1}: ${JSON.stringify(r)}`);
}
await browser.close();

const keys = Object.keys(results[0]);
const med = {};
for (const k of keys) med[k] = median(results.map((r) => r[k]));
console.log(`MEDIAN: ${JSON.stringify(med)}`);
