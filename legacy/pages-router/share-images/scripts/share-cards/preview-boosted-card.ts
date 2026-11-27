/**
 * Render the BOOSTED guest card locally for review (boost-led "Option 1").
 * Writes a PNG + index.html to public/preview/boosted-card/. No upload, no DB —
 * sample Saylor × JRE data is inlined so the preview is self-contained.
 *
 * Run:
 *   PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" \
 *     node_modules/.bin/tsx scripts/share-cards/preview-boosted-card.ts
 */

import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import { writeFileSync, mkdirSync } from "node:fs";
import { drawBoostedCard } from "../../lib/canvas-share/draw-boosted";

// Resolve assets relative to this script's repo checkout so the preview works
// from any worktree.
const ROOT = new URL("../..", import.meta.url).pathname.replace(/\/$/, "");
const OUT = `${ROOT}/public/preview/boosted-card`;
const BG = `${ROOT}/public/images/share/boosted_seo_bg_v1.jpg`;
const DLOGOS = `${ROOT}/public/dLogos_full_text_white.png`;
const FONTS = `${ROOT}/public/fonts/Author`;

// Sample data (Saylor × JRE) — preview only; the app passes real props.
const GUEST_NAME = "Michael Saylor";
const PODCAST_NAME = "The Joe Rogan Experience";
const GUEST_IMG = "https://pbs.twimg.com/profile_images/1485632175932383235/8t0DGo6V.jpg";
const POD_IMG =
  "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress";

GlobalFonts.registerFromPath(`${FONTS}/Author-Regular.ttf`, "AuthorShare");
GlobalFonts.registerFromPath(`${FONTS}/Author-Bold.ttf`, "AuthorShare");
function wrapCtx(ctx: any) {
  return new Proxy(ctx, {
    get(t, p) { const v = t[p]; return typeof v === "function" ? v.bind(t) : v; },
    set(t, p, val) {
      if (p === "font" && typeof val === "string") val = val.replace(/Author/g, "AuthorShare");
      (t as any)[p] = val; return true;
    },
  });
}

async function fetchImage(url: string) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return await loadImage(Buffer.from(await res.arrayBuffer()));
  } catch { return null; }
}

(async () => {
  mkdirSync(OUT, { recursive: true });
  const [background, guest, podcast, logo] = await Promise.all([
    loadImage(BG).catch(() => null),
    fetchImage(GUEST_IMG),
    fetchImage(POD_IMG),
    loadImage(DLOGOS).catch(() => null),
  ]);

  const c = createCanvas(1200, 630);
  const ctx = wrapCtx(c.getContext("2d")) as any;
  drawBoostedCard(
    ctx,
    { guestName: GUEST_NAME, podcastName: PODCAST_NAME, boostAmountLabel: "$15", boosterName: "Teskagod", boosterHandle: "mlodyteska" },
    { background, guest, podcast, logo } as any
  );
  writeFileSync(`${OUT}/boosted.png`, c.toBuffer("image/png"));

  const html = `<!doctype html><meta charset="utf-8"><title>Boosted card</title>
<body style="margin:0;background:#0a0a0a;color:#e5e5e5;font:15px system-ui;padding:40px">
<h2 style="font-weight:700">Boosted share card — ${GUEST_NAME} × ${PODCAST_NAME}</h2>
<img src="boosted.png" style="width:100%;max-width:900px;border-radius:14px;border:1px solid #1c1c1c">
</body>`;
  writeFileSync(`${OUT}/index.html`, html);
  console.log(`✓ wrote ${OUT}/boosted.png (logo: ${logo ? "ok" : "MISSING"}, guest: ${guest ? "ok" : "miss"}, pod: ${podcast ? "ok" : "miss"})`);
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
