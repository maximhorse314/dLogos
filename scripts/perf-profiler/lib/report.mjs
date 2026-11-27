// Turns raw scenario results into a readable markdown report and diffs a run against a
// committed baseline for regression gating.

// Metrics that define a regression, with the direction "higher = worse" and the
// threshold to flag (must be worse by BOTH the relative and absolute amount, so tiny
// noisy runs don't trip it).
const REGRESSION_METRICS = [
  { path: "jank.p95Ms", label: "frame p95 (ms)", rel: 0.2, abs: 4 },
  { path: "jank.pctOverBudget", label: "% frames over budget", rel: 0.2, abs: 5 },
  { path: "longTasks.totalMs", label: "long-task total (ms)", rel: 0.25, abs: 100 },
  { path: "memory.growthPerMinMB", label: "heap growth (MB/min)", rel: 0.3, abs: 2 },
  { path: "layout_thrash.recalcStyleCount", label: "style recalcs", rel: 0.3, abs: 50 },
  { path: "network.totalKB", label: "network payload (KB)", rel: 0.2, abs: 100 },
  { path: "web_vitals.lcpMs", label: "LCP (ms)", rel: 0.2, abs: 300 },
];

function dig(obj, path) {
  return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

export function diffBaseline(current, baseline) {
  const regressions = [];
  const baseByName = Object.fromEntries((baseline?.scenarios || []).map((s) => [s.name, s]));
  for (const scn of current.scenarios) {
    const base = baseByName[scn.name];
    if (!base) continue;
    for (const m of REGRESSION_METRICS) {
      const cur = dig(scn, m.path);
      const prev = dig(base, m.path);
      if (typeof cur !== "number" || typeof prev !== "number") continue;
      const delta = cur - prev;
      if (delta > m.abs && delta > prev * m.rel) {
        regressions.push({
          scenario: scn.name,
          metric: m.label,
          from: prev,
          to: cur,
          deltaPct: prev ? Math.round((delta / prev) * 100) : 100,
        });
      }
    }
  }
  return regressions;
}

const n = (v, d = 0) => (typeof v === "number" ? v.toFixed(d) : "-");
const sgn = (v, d = 0) => (typeof v === "number" ? (v >= 0 ? "+" : "") + v.toFixed(d) : "-");

export function renderMarkdown(run) {
  const L = [];
  L.push(`# Frontend performance profile`);
  L.push("");
  L.push(`- Target: \`${run.meta.baseUrl}\`  (${run.meta.mode})`);
  L.push(`- CPU throttle: ${run.meta.cpuThrottle}x  |  Viewport: 1440x900`);
  L.push(`- Run: ${run.meta.startedAt}`);
  L.push("");

  // Summary table
  L.push(`## Summary`);
  L.push("");
  L.push(
    "| Scenario | frame p95 (ms) | % over 16.7ms | worst frame | long tasks | LCP (ms) | heap +/min | style recalcs | net req / KB |",
  );
  L.push("|---|---|---|---|---|---|---|---|---|");
  for (const s of run.scenarios) {
    L.push(
      `| ${s.name} | ${n(s.jank?.p95Ms, 1)} | ${n(s.jank?.pctOverBudget, 1)}% | ${n(s.jank?.maxMs, 0)} | ${
        s.longTasks?.count ?? "-"
      } (${n(s.longTasks?.totalMs, 0)}ms) | ${n(s.web_vitals?.lcpMs, 0)} | ${n(
        s.memory?.growthPerMinMB,
        1,
      )}MB | ${s.layout_thrash?.recalcStyleCount ?? "-"} | ${s.network?.totalRequests ?? "-"} / ${n(
        s.network?.totalKB,
        0,
      )} |`,
    );
  }
  L.push("");
  L.push(
    "> frame p95 / % over budget = jank (60fps budget is 16.7ms). heap +/min = memory growth rate " +
      "during the window (leak signal when idle). style recalcs = layout/style thrash in the window.",
  );
  L.push("");

  // Per-scenario detail
  for (const s of run.scenarios) {
    L.push(`## ${s.name}`);
    L.push(`_${s.description}_`);
    L.push("");
    if (s.action && Object.keys(s.action).length) {
      L.push("```");
      L.push(JSON.stringify(s.action));
      L.push("```");
    }
    L.push(
      `- **Jank:** p95 frame ${n(s.jank?.p95Ms, 1)}ms, ${n(s.jank?.pctOverBudget, 1)}% of ${
        s.jank?.count ?? 0
      } frames over budget, worst ${n(s.jank?.maxMs, 0)}ms`,
    );
    L.push(
      `- **Long tasks (>50ms):** ${s.longTasks?.count ?? 0}, totalling ${n(s.longTasks?.totalMs, 0)}ms of blocked main thread`,
    );
    L.push(`- **Web vitals:** LCP ${n(s.web_vitals?.lcpMs, 0)}ms, FCP ${n(s.web_vitals?.fcpMs, 0)}ms, CLS ${n(s.web_vitals?.cls, 3)}`);
    L.push(
      `- **Layout/style thrash:** ${s.layout_thrash?.recalcStyleCount ?? 0} style recalcs (${n(
        s.layout_thrash?.recalcStyleDurationMs,
        1,
      )}ms), ${s.layout_thrash?.layoutCount ?? 0} layouts (${n(s.layout_thrash?.layoutDurationMs, 1)}ms)`,
    );
    L.push(
      `- **DOM / listeners:** nodes ${s.dom_and_listeners?.nodesStart}->${s.dom_and_listeners?.nodesEnd} (${sgn(s.dom_and_listeners?.nodesGrowth)}), listeners ${s.dom_and_listeners?.listenersStart}->${s.dom_and_listeners?.listenersEnd} (${sgn(s.dom_and_listeners?.listenersGrowth)}), ${s.dom_and_listeners?.domMutationsInWindow} DOM mutations`,
    );
    L.push(
      `- **Memory:** ${n(s.memory?.startMB, 1)} -> ${n(s.memory?.endMB, 1)} MB (${sgn(s.memory?.growthMB, 1)} MB, ${sgn(
        s.memory?.growthPerMinMB,
        1,
      )} MB/min over ${(s.wallMs / 1000).toFixed(0)}s)`,
    );
    L.push(
      `- **Main-thread cost:** ${n(s.mainThreadBusyMs, 0)}ms busy` +
        (s.costBucketsMs
          ? ` (scripting ${n(s.costBucketsMs.scripting, 0)}, style/layout ${n(s.costBucketsMs.style_layout, 0)}, paint/raster ${n(
              s.costBucketsMs.paint_raster,
              0,
            )}, parsing ${n(s.costBucketsMs.parsing, 0)})`
          : ""),
    );

    if (s.topEvents?.length) {
      L.push("");
      L.push("Top main-thread costs:");
      L.push("");
      L.push("| ms | thread | event |");
      L.push("|---|---|---|");
      for (const e of s.topEvents.slice(0, 10)) L.push(`| ${n(e.ms, 1)} | ${e.thread} | ${e.name} |`);
    }

    if (s.longTasks?.worstFromTrace?.length) {
      L.push("");
      L.push(`Worst tasks (from trace): ${s.longTasks.worstFromTrace.map((t) => `${t.durMs}ms`).join(", ")}`);
    }

    if (s.network?.repeatedEndpoints?.length) {
      L.push("");
      L.push("Repeated fetch/XHR endpoints in window (possible N+1):");
      L.push("");
      for (const r of s.network.repeatedEndpoints.slice(0, 12)) L.push(`- ${r.count}x  \`${r.path}\``);
    }
    if (s.network?.topByBytes?.length) {
      L.push("");
      L.push("Biggest payloads:");
      L.push("");
      for (const r of s.network.topByBytes.slice(0, 8)) L.push(`- ${n(r.kb, 1)} KB  ${r.type}  \`${r.url}\``);
    }

    if (s.memory?.samples?.length > 2) {
      L.push("");
      L.push(`Heap samples (s:MB): ${s.memory.samples.map((x) => `${Math.round(x.t / 1000)}:${x.mb}`).join("  ")}`);
    }
    L.push("");
  }

  return L.join("\n");
}
