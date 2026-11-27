// Per-scenario data collection over CDP. One scenario = navigate to a start URL,
// settle, take a baseline, run the real interaction while a DevTools trace + heap
// samples record, then diff everything against the baseline.
//
// We combine three signal sources, each best at one thing:
//   - DevTools trace  -> frame budget (jank) + where main-thread time goes
//   - Performance.getMetrics deltas -> layout/style RECALC COUNTS (thrash), node &
//     listener growth (leaks) -- cheaper and more exact than digging it out of the trace
//   - in-page PerformanceObserver -> long tasks, LCP/FCP/CLS, DOM churn (re-render proxy)

import { parseTrace } from "./trace.mjs";

// cc = has BeginMainFrame. Drop it and the trace has zero frames.
const TRACE_CATEGORIES = [
  "disabled-by-default-devtools.timeline",
  "disabled-by-default-devtools.timeline.frame",
  "devtools.timeline",
  "cc",
  "viz",
  "blink",
  "toplevel",
  "gpu",
];

const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

// Injected before any page script, on every document. window.__perf survives a
// client-side route change (same document) which is exactly the See-Nomination case.
const INIT_SCRIPT = `
(() => {
  if (window.__perf) return;
  window.__perf = { longTasks: [], lcp: 0, fcp: 0, cls: 0, domMutations: 0 };
  const P = window.__perf;
  const obs = (type, cb) => { try { new PerformanceObserver(cb).observe({ type, buffered: true }); } catch (e) {} };
  obs("longtask", (l) => { for (const e of l.getEntries()) P.longTasks.push({ start: e.startTime, dur: e.duration }); });
  obs("largest-contentful-paint", (l) => { const es = l.getEntries(); if (es.length) P.lcp = es[es.length - 1].startTime; });
  obs("paint", (l) => { for (const e of l.getEntries()) if (e.name === "first-contentful-paint") P.fcp = e.startTime; });
  obs("layout-shift", (l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) P.cls += e.value; });
  const startMO = () => {
    try {
      const mo = new MutationObserver((muts) => { for (const m of muts) P.domMutations += 1 + m.addedNodes.length; });
      mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    } catch (e) {}
  };
  if (document.readyState !== "loading") startMO();
  else document.addEventListener("DOMContentLoaded", startMO);
})();
`;

function trackNetwork(cdp) {
  const meta = new Map(); // requestId -> { url, type, status }
  let records = [];
  cdp.on("Network.responseReceived", (e) => {
    meta.set(e.requestId, { url: e.response.url, type: e.type, status: e.response.status });
  });
  cdp.on("Network.loadingFinished", (e) => {
    const m = meta.get(e.requestId);
    if (m) records.push({ ...m, bytes: e.encodedDataLength || 0 });
  });
  return {
    reset() { records = []; },
    summary() {
      const byType = {};
      let totalBytes = 0;
      const pathCounts = {};
      for (const r of records) {
        byType[r.type] = byType[r.type] || { count: 0, bytes: 0 };
        byType[r.type].count++;
        byType[r.type].bytes += r.bytes;
        totalBytes += r.bytes;
        // Normalize path for N+1 detection: drop query, collapse id-ish segments.
        if (r.type === "Fetch" || r.type === "XHR") {
          let path = r.url;
          try { path = new URL(r.url).pathname; } catch {}
          path = path
            .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "/:uuid")
            .replace(/\/\d+/g, "/:n")
            .replace(/\/@?[\w.-]{20,}/g, "/:long");
          pathCounts[path] = (pathCounts[path] || 0) + 1;
        }
      }
      const topByBytes = [...records]
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, 10)
        .map((r) => ({ kb: +(r.bytes / 1024).toFixed(1), type: r.type, url: shortUrl(r.url) }));
      const repeated = Object.entries(pathCounts)
        .filter(([, n]) => n > 1)
        .sort((a, b) => b[1] - a[1])
        .map(([path, n]) => ({ path, count: n }));
      return {
        totalRequests: records.length,
        totalKB: +(totalBytes / 1024).toFixed(1),
        byType: Object.fromEntries(
          Object.entries(byType).map(([k, v]) => [k, { count: v.count, kb: +(v.bytes / 1024).toFixed(1) }]),
        ),
        topByBytes,
        repeatedEndpoints: repeated,
      };
    },
  };
}

function shortUrl(u) {
  try {
    const url = new URL(u);
    return url.pathname + (url.search ? "?" + url.search.slice(0, 40) : "");
  } catch {
    return u.slice(0, 100);
  }
}

async function getMetrics(cdp) {
  const { metrics } = await cdp.send("Performance.getMetrics");
  const out = {};
  for (const m of metrics) out[m.name] = m.value;
  return out;
}

async function heapSize(cdp) {
  // Runtime.getHeapUsage is precise (bytes), unlike the bucketed performance.memory.
  // usedSize includes not-yet-collected garbage, so a leak shows as an upward trend
  // across samples rather than a clean monotonic line -- read the slope, not one point.
  try {
    const { usedSize } = await cdp.send("Runtime.getHeapUsage");
    return usedSize || 0;
  } catch {
    return 0;
  }
}

export async function runScenario(browser, scn, opts) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    userAgent: DESKTOP_UA,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.addInitScript(INIT_SCRIPT);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: opts.cpuThrottle });
  await cdp.send("Performance.enable");
  await cdp.send("Network.enable");
  const net = trackNetwork(cdp);

  // scn.url == null means "start blank" -- used by cold-load scenarios that do the
  // real navigation INSIDE the measured window.
  const startUrl = scn.url == null ? "about:blank" : opts.baseUrl + scn.url;
  await page.goto(startUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
  if (scn.url != null) {
    try {
      await page.waitForLoadState("networkidle", { timeout: 15000 });
    } catch {
      // networkidle can never arrive if the page polls; that's fine, settle by time.
    }
    await page.waitForTimeout(scn.preSettleMs ?? 2500);
  }

  // Baseline everything, then measure the interaction window.
  net.reset();
  const m0 = await getMetrics(cdp);
  const heap0 = await heapSize(cdp);
  const t0 = await page.evaluate(() => performance.now());
  const dom0 = await page.evaluate(() => window.__perf?.domMutations || 0);

  const heapSamples = [{ t: 0, mb: +(heap0 / 1048576).toFixed(1) }];
  const startTs = Date.now();
  const sampler = setInterval(async () => {
    try {
      const mb = +((await heapSize(cdp)) / 1048576).toFixed(1);
      heapSamples.push({ t: Date.now() - startTs, mb });
    } catch {}
  }, 2000);

  await browser.startTracing(page, { screenshots: false, categories: TRACE_CATEGORIES });
  const actionInfo = (await scn.action(page, cdp)) || {};
  let traceParsed = { frames: { count: 0 } };
  try {
    const buf = await browser.stopTracing();
    traceParsed = parseTrace(JSON.parse(buf.toString()).traceEvents);
  } catch (e) {
    actionInfo.traceError = String(e).slice(0, 200);
  }
  clearInterval(sampler);

  const m1 = await getMetrics(cdp);
  const heap1 = await heapSize(cdp);
  const inPage = await page.evaluate((tStart) => {
    const p = window.__perf || {};
    const lts = (p.longTasks || []).filter((x) => x.start >= tStart);
    return {
      lcp: +(p.lcp || 0).toFixed(0),
      fcp: +(p.fcp || 0).toFixed(0),
      cls: +(p.cls || 0).toFixed(3),
      observedLongTasks: lts.length,
      observedLongTaskMs: +lts.reduce((s, x) => s + x.dur, 0).toFixed(0),
      domMutations: p.domMutations || 0,
    };
  }, t0);

  const wallMs = Date.now() - startTs;
  const result = {
    name: scn.name,
    description: scn.description,
    url: scn.url,
    wallMs,
    action: actionInfo,
    web_vitals: { lcpMs: inPage.lcp, fcpMs: inPage.fcp, cls: inPage.cls },
    jank: traceParsed.frames,
    mainThreadBusyMs: traceParsed.mainThreadBusyMs,
    costBucketsMs: traceParsed.costBuckets,
    longTasks: {
      // Prefer the in-page longtask observer (spec-accurate) over trace RunTask heuristic.
      count: inPage.observedLongTasks,
      totalMs: inPage.observedLongTaskMs,
      worstFromTrace: traceParsed.longTasks?.worst ?? [],
    },
    layout_thrash: {
      recalcStyleCount: Math.round((m1.RecalcStyleCount || 0) - (m0.RecalcStyleCount || 0)),
      layoutCount: Math.round((m1.LayoutCount || 0) - (m0.LayoutCount || 0)),
      layoutDurationMs: +(((m1.LayoutDuration || 0) - (m0.LayoutDuration || 0)) * 1000).toFixed(1),
      recalcStyleDurationMs: +(((m1.RecalcStyleDuration || 0) - (m0.RecalcStyleDuration || 0)) * 1000).toFixed(1),
    },
    dom_and_listeners: {
      nodesStart: Math.round(m0.Nodes || 0),
      nodesEnd: Math.round(m1.Nodes || 0),
      nodesGrowth: Math.round((m1.Nodes || 0) - (m0.Nodes || 0)),
      listenersStart: Math.round(m0.JSEventListeners || 0),
      listenersEnd: Math.round(m1.JSEventListeners || 0),
      listenersGrowth: Math.round((m1.JSEventListeners || 0) - (m0.JSEventListeners || 0)),
      domMutationsInWindow: inPage.domMutations - dom0,
    },
    memory: {
      startMB: +(heap0 / 1048576).toFixed(1),
      endMB: +(heap1 / 1048576).toFixed(1),
      growthMB: +((heap1 - heap0) / 1048576).toFixed(1),
      growthPerMinMB: wallMs > 0 ? +(((heap1 - heap0) / 1048576 / (wallMs / 60000))).toFixed(1) : 0,
      samples: heapSamples,
    },
    topEvents: traceParsed.topEvents,
    threadBusyMs: traceParsed.byThreadMs,
    network: net.summary(),
  };

  await context.close();
  return result;
}
