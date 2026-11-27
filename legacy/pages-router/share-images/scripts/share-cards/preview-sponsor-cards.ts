/**
 * Render the new SPONSOR share cards locally for review — no upload.
 *
 * Reuses the app's own draw functions (drawDefaultTemplate) and overlays the
 * sponsor treatments from lib/canvas-share/draw-sponsor.ts, against the real
 * Saylor × JRE nomination data pulled from Supabase (testnet).
 *
 * Writes 1200×630 PNGs + an index.html to public/preview/sponsor-cards/, so on
 * a running dev server you can review them at:
 *   http://localhost:3000/preview/sponsor-cards/
 *
 * Run:
 *   node_modules/.bin/tsx --env-file=.env.local scripts/share-cards/preview-sponsor-cards.ts
 */

import { createClient } from "@supabase/supabase-js";
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import { writeFileSync, mkdirSync } from "node:fs";
import { drawDefaultTemplate } from "../../lib/canvas-share/draw-default";
import { drawPresentedByTopCard, drawSponsorBackingCard, type SponsorBadge } from "../../lib/canvas-share/draw-sponsor";

const ROOT = "/Users/ankit/code/dLogos";
const OUT = `${ROOT}/public/preview/sponsor-cards`;
const BG = `${ROOT}/public/images/share/nomination_seo_bg_v1.png`;
const FONTS = `${ROOT}/public/fonts/Author`;
const SPONSOR_DIR = `${ROOT}/public/logos/sponsors`;

const SLUG = "the-joe-rogan-experience-684639a4";
const HANDLE = "saylor";

// ─── Fonts (dedicated family so the OS-installed "Author" can't pollute it) ──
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

const die = (m: string) => { console.error(`✗ ${m}`); process.exit(1); };
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
if (!SUPABASE_URL || !SERVICE_KEY) die("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY required");
const supabase = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
const cleanHandle = (h: string) => (h || "").replace(/^@/, "").toLowerCase().trim();

async function fetchImage(url?: string) {
  if (!url) return null;
  try {
    const u = url.replace(/_normal(\.\w+)?(\?|$)/, "_400x400$1$2");
    const res = await fetch(u);
    if (!res.ok) return null;
    return await loadImage(Buffer.from(await res.arrayBuffer()));
  } catch { return null; }
}

// ─── Resolve real Saylor × JRE data ────
async function resolveNomination() {
  const { data: pod, error: pe } = await supabase
    .from("podcasts").select("id, slug, name, image_url").eq("slug", SLUG).single();
  if (pe || !pod) die(`podcast ${SLUG}: ${pe?.message || "not found"}`);

  const { data, error } = await supabase.rpc("get_podcast_nomination_votes", {
    p_podcast_id: pod!.id, p_group_by_x_handle: true, p_include_votes: false,
    p_include_voter: false, p_nominations_per_page: 1000,
  });
  if (error) die(`rpc: ${error.message}`);

  const row = ((data as any[]) || []).find(
    (r) => cleanHandle(r.x_handle || r.nominee?.x_handle) === HANDLE
  );
  const nom = row?.nominee || {};
  const guestName =
    `${nom.first_name ?? ""} ${nom.last_name ?? ""}`.trim() || nom.name || nom.display_name || "Michael Saylor";
  const guestImage = nom.image_url || nom.avatar_url || "";
  return {
    guestName,
    guestImage,
    podcastName: pod!.name || "The Joe Rogan Experience",
    podcastImage: pod!.image_url || "",
  };
}

// ─── Brand colors (from 20260601120000_reseed_saylor_sponsors.sql metadata) ──
// textColor = legible-on-black brand accent for the company name + chip ring.
const SPONSORS = [
  { name: "Strike", file: "strike.png", bgColor: "#FFB800", fgColor: "#0A0A0A", textColor: "#FFB800" },
  { name: "River",  file: "river.png",  bgColor: "#0F2DA8", fgColor: "#F5F4EE", textColor: "#3D6FFF" },
  { name: "Casa",   file: "casa.png",   bgColor: "#0F1F2E", fgColor: "#FFE7C2", textColor: "#F2A765" },
];

function newCanvas() {
  const c = createCanvas(1200, 630);
  return { c, ctx: wrapCtx(c.getContext("2d")) as any };
}

(async () => {
  mkdirSync(OUT, { recursive: true });
  console.log(`Supabase: ${SUPABASE_URL}`);

  const d = await resolveNomination();
  console.log(`Nomination: ${d.guestName} on ${d.podcastName}`);
  console.log(`  guestImage:   ${d.guestImage || "(none)"}`);
  console.log(`  podcastImage: ${d.podcastImage || "(none)"}`);

  const [background, guest, podcast, dlogos] = await Promise.all([
    loadImage(BG), fetchImage(d.guestImage), fetchImage(d.podcastImage),
    loadImage(`${ROOT}/public/dLogos_full_text_white.png`),
  ]);
  const logos = Object.fromEntries(
    await Promise.all(SPONSORS.map(async (s) => [s.name, await loadImage(`${SPONSOR_DIR}/${s.file}`)]))
  );
  const badge = (s: typeof SPONSORS[number]): SponsorBadge => ({
    name: s.name, logo: logos[s.name], bgColor: s.bgColor, fgColor: s.fgColor, textColor: s.textColor,
  });

  const baseData = { guestName: d.guestName, podcastName: d.podcastName, voteCount: 0 } as any;
  const baseImages = { background, guest, podcast, logo: null, sponsorLogo: null } as any;

  function renderBase(ctx: any) {
    drawDefaultTemplate(ctx, baseData, baseImages);
  }

  const cards: { file: string; label: string; draw: (ctx: any) => void }[] = [
    { file: "0-default.png", label: "Current default (no sponsors)", draw: renderBase },
    {
      file: "1-presented-by.png",
      label: "Sponsored default — Presented by Strike · River · Casa",
      draw: (ctx) =>
        drawPresentedByTopCard(
          ctx,
          { guestName: d.guestName, podcastName: d.podcastName },
          { guest, podcast, logo: dlogos } as any,
          SPONSORS.map(badge)
        ),
    },
    ...SPONSORS.map((s, i) => ({
      file: `${i + 2}-${s.name.toLowerCase()}.png`,
      label: `Bespoke — ${s.name} is backing this conversation`,
      draw: (ctx: any) =>
        drawSponsorBackingCard(
          ctx,
          { guestName: d.guestName, podcastName: d.podcastName },
          { background, guest, podcast } as any,
          badge(s)
        ),
    })),
  ];

  for (const card of cards) {
    const { c, ctx } = newCanvas();
    card.draw(ctx);
    writeFileSync(`${OUT}/${card.file}`, c.toBuffer("image/png"));
    console.log(`  ✓ ${card.file}  — ${card.label}`);
  }

  // index.html for browser review
  const html = `<!doctype html><html><head><meta charset="utf-8">
<title>Sponsor share cards — Saylor × JRE</title>
<style>
  body{margin:0;background:#0a0a0a;color:#e5e5e5;font:15px/1.5 -apple-system,system-ui,sans-serif;padding:40px}
  h1{font-size:20px;font-weight:700;margin:0 0 4px}
  p.sub{color:#888;margin:0 0 32px}
  .card{margin:0 0 40px}
  .card h2{font-size:14px;font-weight:600;color:#aaa;margin:0 0 10px;text-transform:uppercase;letter-spacing:.06em}
  img{display:block;width:100%;max-width:900px;border-radius:14px;box-shadow:0 20px 60px -20px rgba(0,0,0,.8);border:1px solid #1c1c1c}
</style></head><body>
<h1>Sponsor share cards</h1>
<p class="sub">${d.guestName} × ${d.podcastName} — 1200×630, rendered locally</p>
${cards.map((c) => `<div class="card"><h2>${c.label}</h2><img src="${c.file}" alt="${c.label}"></div>`).join("\n")}
</body></html>`;
  writeFileSync(`${OUT}/index.html`, html);

  console.log(`\n✓ Wrote ${cards.length} cards + index.html to ${OUT}`);
  console.log(`  Review at: http://localhost:3000/preview/sponsor-cards/`);
})().catch((e) => die(e.stack || e.message));
