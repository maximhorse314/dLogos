#!/usr/bin/env node
// Automatic frontend performance profiler for the dLogos Next.js app.
// Drives headless Chromium over the Chrome DevTools Protocol, runs a set of real
// interaction scenarios (headline: home -> "See Nomination" click), and emits a
// readable markdown report + JSON. Compares against a committed baseline to flag
// regressions in CI.
//
// Usage:
//   node profile.mjs --target demo [--build] [--dev] [--idle 90000] [--only <name>]
//   node profile.mjs --url https://dlogos.xyz          (profile a live server)
//   node profile.mjs --target demo --update-baseline   (record a new baseline)
//   node profile.mjs --target demo --strict            (exit 1 on regression)

import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getScenarios } from "./lib/scenarios.mjs";
import { runScenario } from "./lib/collect.mjs";
import { renderMarkdown, diffBaseline } from "./lib/report.mjs";
import { startDemoServer } from "./lib/server.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, "..", ".."); // scripts/perf-profiler -> dLogos

function parseArgs(argv) {
  const a = { target: "demo", cpu: 4, port: 3009, idle: 90000, strict: false, build: false, dev: false, update: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const next = () => argv[++i];
    if (k === "--url") a.url = next();
    else if (k === "--target") a.target = next();
    else if (k === "--cpu") a.cpu = Number(next());
    else if (k === "--port") a.port = Number(next());
    else if (k === "--idle") a.idle = Number(next());
    else if (k === "--only") a.only = next();
    else if (k === "--baseline") a.baseline = next();
    else if (k === "--strict") a.strict = true;
    else if (k === "--build") a.build = true;
    else if (k === "--dev") a.dev = true;
    else if (k === "--update-baseline") a.update = true;
  }
  return a;
}

function pad(x) {
  return String(x).padStart(2, "0");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const opts = { cpuThrottle: args.cpu, idleMs: args.idle };

  // 1. Get a base URL -- either a live server we're told about, or boot demo locally.
  let server = null;
  let baseUrl = args.url;
  let mode = "external";
  if (!baseUrl) {
    mode = args.dev ? "demo-dev" : "demo-prod";
    server = await startDemoServer({ cwd: APP_DIR, port: args.port, build: args.build, dev: args.dev });
    baseUrl = server.baseUrl;
  }
  opts.baseUrl = baseUrl;

  const d = new Date();
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

  const run = {
    meta: { baseUrl, mode, cpuThrottle: args.cpu, idleMs: args.idle, startedAt: d.toISOString() },
    scenarios: [],
  };

  let scenarios = getScenarios(opts);
  if (args.only) scenarios = scenarios.filter((s) => s.name === args.only);

  // 2. Drive the scenarios. Each gets a fresh browser context (clean cache/heap).
  const browser = await chromium.launch({ headless: true });
  try {
    for (const scn of scenarios) {
      console.log(`\n[profile] ${scn.name} ...`);
      try {
        const res = await runScenario(browser, scn, opts);
        run.scenarios.push(res);
        console.log(
          `[profile] ${scn.name}: p95 ${res.jank?.p95Ms}ms, ${res.jank?.pctOverBudget}% over, ` +
            `${res.longTasks?.count} long tasks, heap ${res.memory?.growthPerMinMB}MB/min`,
        );
      } catch (e) {
        console.error(`[profile] ${scn.name} FAILED: ${e.message}`);
        run.scenarios.push({ name: scn.name, error: String(e).slice(0, 300) });
      }
    }
  } finally {
    await browser.close();
    if (server) await server.stop();
  }

  // 3. Write outputs.
  const outDir = path.join(HERE, "runs", stamp);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "result.json"), JSON.stringify(run, null, 2));
  const md = renderMarkdown(run);
  fs.writeFileSync(path.join(outDir, "report.md"), md);
  console.log(`\n[profile] report -> ${path.join(outDir, "report.md")}`);

  // 4. Baseline compare / update. Key by target so a local-demo run and a prod run don't
  // clobber each other's baseline. localhost (however reached) == the deterministic demo.
  let baselineKey = "demo";
  if (mode === "external") {
    try {
      const h = new URL(baseUrl).hostname;
      baselineKey = /^(localhost|127\.0\.0\.1)$/.test(h) ? "demo" : h;
    } catch {
      baselineKey = "external";
    }
  }
  const baselinePath = args.baseline || path.join(HERE, "baselines", `${baselineKey}.json`);
  if (args.update) {
    fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
    fs.writeFileSync(baselinePath, JSON.stringify(run, null, 2));
    console.log(`[profile] baseline updated -> ${baselinePath}`);
  } else if (fs.existsSync(baselinePath)) {
    const baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8"));
    const regressions = diffBaseline(run, baseline);
    if (regressions.length) {
      console.log(`\n[profile] REGRESSIONS vs baseline (${path.basename(baselinePath)}):`);
      for (const r of regressions) console.log(`  - ${r.scenario}: ${r.metric} ${r.from} -> ${r.to} (+${r.deltaPct}%)`);
      if (args.strict) process.exitCode = 1;
    } else {
      console.log(`\n[profile] no regressions vs baseline.`);
    }
  } else {
    console.log(`\n[profile] no baseline at ${baselinePath} (run with --update-baseline to create one).`);
  }

  console.log(`\n${md.split("\n").slice(0, 30).join("\n")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
