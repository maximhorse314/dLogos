/**
 * Pixel parity: the server renderer (services/shareCards/render.ts) against Chromium, on
 * the same cards and the same local images. The release job trusts Node to
 * draw what the browser would; this is the check that it does.
 *
 * Run:
 *   node_modules/.bin/tsx scripts/share-cards/parity.ts --out=<dir>
 *
 * Writes browser.png, node.png and diff.png per fixture to <dir>, prints the
 * mean absolute channel difference (0-255) for each, and exits 1 if any mean
 * exceeds MAX_MEAN. A high mean is usually a font falling back: open diff.png
 * before touching the threshold, since a fallback lights up every glyph.
 *
 * Only tracked files under public/ are drawn, so no network is involved.
 */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { drawCardNode } from "../../services/shareCards/draw/render";
import type { CandidateData } from "../../lib/share-templates/shared/types";

const ROOT = path.resolve(__dirname, "../..");
const PUBLIC = path.join(ROOT, "public");
const MAX_MEAN = 4.0;

const FIXTURES: Array<{ name: string; item: CandidateData }> = [
  {
    name: "vote-card",
    item: {
      kind: "nomination-default",
      data: {
        guest: { name: "Michael Saylor", imageUrl: "/faces/michael_saylor.png" },
        podcast: { name: "The Joe Rogan Experience", imageUrl: "/faces/joe_rogan.jpg" },
        votes: 1031,
        tone: "default",
        cta: { label: "", siteLabel: "dlogos.xyz/d/michael-on-joe-rogan-experience" },
      },
    },
  },
  {
    name: "milestone",
    item: {
      kind: "nomination-milestone",
      data: {
        guest: { name: "Lex Fridman", imageUrl: "/faces/lex_fridman.png" },
        podcast: { name: "All-In", imageUrl: "/podcasts/all_in.jpg" },
        votes: 500,
        cta: { label: "", siteLabel: "dlogos.xyz/d/lex-on-all-in" },
      },
    },
  },
  {
    name: "podcast-default",
    item: {
      kind: "podcast-default",
      data: {
        podcast: { name: "Huberman Lab", imageUrl: "/podcasts/huberman_lab.jpg" },
        nominationsCount: 42,
        votesTotal: 3120,
        topGuests: [
          { guest: { name: "Michael Saylor", imageUrl: "/faces/michael_saylor.png" }, votes: 812 },
          { guest: { name: "Lex Fridman", imageUrl: "/faces/lex_fridman.png" }, votes: 540 },
          { guest: { name: "Joe Rogan", imageUrl: "/faces/joe_rogan.jpg" }, votes: 301 },
        ],
      },
    },
  },
];

function argValue(name: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
}

const TYPES: Record<string, string> = {
  ".js": "text/javascript",
  ".html": "text/html",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
};

async function serve(bundleDir: string): Promise<{ url: string; close: () => void }> {
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    const fromBundle = path.join(bundleDir, pathname === "/" ? "index.html" : pathname);
    const fromPublic = path.join(PUBLIC, pathname);
    const file = [fromBundle, fromPublic].find(
      (f) => (f.startsWith(bundleDir) || f.startsWith(PUBLIC)) && fs.existsSync(f) && fs.statSync(f).isFile(),
    );
    if (!file) {
      res.statusCode = 404;
      res.end();
      return;
    }
    res.setHeader("Content-Type", TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream");
    fs.createReadStream(file).pipe(res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  return { url: `http://127.0.0.1:${port}/`, close: () => server.close() };
}

/** Mean absolute RGB difference, plus a heat map of where it is. */
async function compare(a: Buffer, b: Buffer): Promise<{ mean: number; heat: Buffer }> {
  const [ia, ib] = await Promise.all([loadImage(a), loadImage(b)]);
  const w = ia.width;
  const h = ia.height;
  if (ib.width !== w || ib.height !== h) throw new Error(`size mismatch: ${w}x${h} vs ${ib.width}x${ib.height}`);
  const read = (img: typeof ia) => {
    const c = createCanvas(w, h);
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, w, h).data;
  };
  const da = read(ia);
  const db = read(ib);
  const heatCanvas = createCanvas(w, h);
  const hctx = heatCanvas.getContext("2d");
  const heat = hctx.createImageData(w, h);
  let total = 0;
  for (let i = 0; i < da.length; i += 4) {
    const d = (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2])) / 3;
    total += d;
    heat.data[i] = Math.min(255, d * 6);
    heat.data[i + 1] = 0;
    heat.data[i + 2] = 0;
    heat.data[i + 3] = 255;
  }
  hctx.putImageData(heat, 0, 0);
  return { mean: total / (w * h), heat: heatCanvas.toBuffer("image/png") };
}

async function main() {
  const out = path.resolve(argValue("out") ?? path.join(os.tmpdir(), "share-parity"));
  fs.mkdirSync(out, { recursive: true });
  const bundleDir = fs.mkdtempSync(path.join(os.tmpdir(), "share-parity-bundle-"));

  await build({
    entryPoints: [path.join(__dirname, "parity/browserEntry.ts")],
    bundle: true,
    format: "iife",
    outfile: path.join(bundleDir, "bundle.js"),
    tsconfig: path.join(ROOT, "tsconfig.json"),
    define: { "process.env": "{}", "process.env.NODE_ENV": JSON.stringify("production") },
    logLevel: "error",
  });
  const html = "<!doctype html><html><body><script src=\"/bundle.js\"></script></body></html>";
  fs.writeFileSync(path.join(bundleDir, "index.html"), html);

  const server = await serve(bundleDir);
  const browser = await chromium.launch();
  let failed = false;
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto(server.url);
    await page.waitForFunction(() => typeof (window as unknown as { renderFixture?: unknown }).renderFixture === "function");

    for (const { name, item } of FIXTURES) {
      const dataUrl = await page.evaluate(
        (fixture) => (window as unknown as { renderFixture: (i: unknown) => Promise<string> }).renderFixture(fixture),
        item as unknown,
      );
      const browserPng = Buffer.from(dataUrl.split(",")[1], "base64");
      const nodePng = (await drawCardNode(item)).toBuffer("image/png");
      const { mean, heat } = await compare(browserPng, nodePng);
      const dir = path.join(out, name);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "browser.png"), browserPng);
      fs.writeFileSync(path.join(dir, "node.png"), nodePng);
      fs.writeFileSync(path.join(dir, "diff.png"), heat);
      const ok = mean <= MAX_MEAN;
      if (!ok) failed = true;
      console.log(`${ok ? "ok  " : "FAIL"} ${name.padEnd(16)} mean ${mean.toFixed(2)} / 255  -> ${dir}`);
    }
    if (errors.length) {
      failed = true;
      console.log(`page errors:\n  ${errors.join("\n  ")}`);
    }
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(bundleDir, { recursive: true, force: true });
  }
  if (failed) {
    console.log(`parity FAILED (max mean ${MAX_MEAN})`);
    process.exit(1);
  }
  console.log("parity ok");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
