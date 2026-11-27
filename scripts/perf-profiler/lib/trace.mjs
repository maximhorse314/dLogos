// Chrome DevTools trace parser. Input = the traceEvents array from a CDP/Playwright
// performance trace. We only trust window-INDEPENDENT metrics here (p95 frame time,
// % frames over budget) because totals scale with trace length and lie in an A/B.
//
// Frame budget = 16.7ms (60fps). BeginMainFrame lives in the `cc` trace category --
// if the trace was captured without `cc`, frames will be empty.

const FRAME_BUDGET_MS = 16.7;

// Trace event names we bucket into human-readable cost categories. A single flame
// chart has hundreds of event names; these are the ones that actually explain where
// main-thread time goes on a React/Next page.
const COST_BUCKETS = {
  scripting: [
    "FunctionCall", "EvaluateScript", "v8.compile", "V8.CompileCode",
    "MinorGC", "MajorGC", "V8.GCFinalizeMC", "RunMicrotasks", "TimerFire",
    "XHRReadyStateChange", "FireIdleCallback", "RunTask",
  ],
  style_layout: [
    "UpdateLayoutTree", "Layout", "UpdateLayout", "RecalcStyles",
    "ScheduleStyleRecalculation", "InvalidateLayout", "Layerize",
  ],
  paint_raster: [
    "Paint", "PaintImage", "RasterTask", "CompositeLayers", "UpdateLayer",
    "UpdateLayerTree", "Rasterize", "DecodeImage", "ResizeImage", "Draw LazyPixelRef",
  ],
  parsing: [
    "ParseHTML", "ParseAuthorStyleSheet", "HTMLDocumentParser::PumpTokenizer",
  ],
};

function bucketFor(name) {
  for (const [bucket, names] of Object.entries(COST_BUCKETS)) {
    if (names.includes(name)) return bucket;
  }
  return null;
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[idx];
}

export function parseTrace(events) {
  // (pid,tid) -> thread name, from the metadata events.
  const threadNames = {};
  for (const e of events) {
    if (e.name === "thread_name" && e.args && e.args.name) {
      threadNames[e.pid + ":" + e.tid] = e.args.name;
    }
  }

  // Complete events (ph:"X") NEST -- a parent's dur INCLUDES its children, so naively
  // summing dur double-counts. Compute SELF time (exclusive) per event with a per-thread
  // stack, the way DevTools does, so busy-ms and cost buckets are real numbers.
  const byTid = {};
  for (const e of events) {
    if (e.ph !== "X" || typeof e.dur !== "number") continue;
    const key = e.pid + ":" + e.tid;
    (byTid[key] || (byTid[key] = [])).push(e);
  }

  const frames = [];       // BeginMainFrame durations (ms) on the renderer main thread
  const byThread = {};     // thread name -> total self us
  const byEvent = {};      // "thread name" -> total self us
  const byBucket = {};     // cost bucket -> total self us (main thread only)
  const longTasks = [];    // main-thread top-level tasks > 50ms
  let mainThreadBusyUs = 0;

  for (const key of Object.keys(byTid)) {
    const evs = byTid[key];
    const thread = threadNames[key] || "?";
    // Parent precedes child: earlier ts first; on a tie, the longer (enclosing) first.
    evs.sort((a, b) => a.ts - b.ts || b.dur - a.dur);
    const stack = []; // { end, e } for events currently open
    for (const e of evs) {
      e._self = e.dur;
      while (stack.length && stack[stack.length - 1].end <= e.ts) stack.pop();
      if (stack.length) stack[stack.length - 1].e._self -= e.dur; // child time isn't parent's own
      const topLevel = stack.length === 0;
      stack.push({ end: e.ts + e.dur, e });

      if (thread === "CrRendererMain") {
        if (e.name === "ProxyMain::BeginMainFrame") frames.push(e.dur / 1000);
        if (topLevel && (e.name === "RunTask" || e.name === "ThreadControllerImpl::RunTask") && e.dur / 1000 > 50) {
          longTasks.push({ durMs: +(e.dur / 1000).toFixed(1), ts: e.ts });
        }
      }
    }
    for (const e of evs) {
      const self = Math.max(0, e._self);
      byThread[thread] = (byThread[thread] || 0) + self;
      byEvent[thread + " " + e.name] = (byEvent[thread + " " + e.name] || 0) + self;
      if (thread === "CrRendererMain") {
        mainThreadBusyUs += self;
        const bucket = bucketFor(e.name);
        if (bucket) byBucket[bucket] = (byBucket[bucket] || 0) + self;
      }
    }
  }

  frames.sort((a, b) => a - b);
  const nFrames = frames.length;
  const over = frames.filter((f) => f > FRAME_BUDGET_MS).length;

  const topEvents = Object.entries(byEvent)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([k, us]) => {
      const sp = k.indexOf(" ");
      return { thread: k.slice(0, sp), name: k.slice(sp + 1), ms: +(us / 1000).toFixed(1) };
    });

  longTasks.sort((a, b) => b.durMs - a.durMs);

  return {
    frames: {
      count: nFrames,
      pctOverBudget: nFrames ? +((100 * over) / nFrames).toFixed(1) : 0,
      p50Ms: +percentile(frames, 0.5).toFixed(1),
      p95Ms: +percentile(frames, 0.95).toFixed(1),
      maxMs: nFrames ? +frames[nFrames - 1].toFixed(1) : 0,
    },
    mainThreadBusyMs: +(mainThreadBusyUs / 1000).toFixed(1),
    costBuckets: Object.fromEntries(
      Object.entries(byBucket).map(([k, us]) => [k, +(us / 1000).toFixed(1)]),
    ),
    byThreadMs: Object.fromEntries(
      Object.entries(byThread)
        .sort((a, b) => b[1] - a[1])
        .map(([k, us]) => [k, +(us / 1000).toFixed(1)]),
    ),
    topEvents,
    longTasks: {
      count: longTasks.length,
      totalMs: +longTasks.reduce((s, t) => s + t.durMs, 0).toFixed(1),
      worst: longTasks.slice(0, 8),
    },
  };
}
