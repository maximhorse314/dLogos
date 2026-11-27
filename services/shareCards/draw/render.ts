/**
 * The candidates register drawn on the server (@napi-rs/canvas, Skia as a native
 * Node addon: no browser): the SAME `drawCandidate` the browser runs, with a
 * Node canvas, Node image loading and the Author faces registered from
 * public/fonts. Pixel-checked against Chromium by scripts/share-cards/parity.ts.
 *
 * Loaded only when a card is actually drawn (`ensure.ts` imports it on demand),
 * so a page that merely checks its cards never loads the native addon.
 *
 * FONT FAMILY ALIAS: an OS-installed "Author" (designers have it) would shadow a
 * registered one, so the files are registered under their own names and every 2D
 * context rewrites "Author" in the font strings it is given. That covers the
 * card's own context and every scratch canvas the draw code makes. Each static
 * face is its own family ("AuthorShare400" ... "AuthorShare700"), because Skia
 * matches by the weight inside the file, not the one the browser registers it at:
 * Regular says 375 and Semibold 596, so one "AuthorShare" family drew 400 as
 * Medium and 600 as Bold. Author's variable font ("AuthorVar" in the browser) is
 * registered as "AuthorShareVar", for the weights only it has (see `shareFont`).
 *
 * Nothing here uploads. The caller decides what to do with the JPEG.
 *
 * Files are read from `process.cwd()/public`: the repo root for the scripts, the
 * function root on Vercel, where output file tracing ships the fonts and wordmarks
 * with every function that can draw (checked in the build's `.nft.json`).
 */
import { logEvent } from "@/lib/errors";
import fs from "node:fs";
import path from "node:path";
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import sharp from "sharp";
import { drawCandidate, loadCandidateImages, type RenderOptions } from "@/lib/share-templates/render";
import { unwrapProxiedImage } from "@/lib/images/renderable";
import { setScratchCanvasFactory } from "@/lib/share-templates/shared/scratch";
import { W, H } from "@/lib/share-templates/shared/draw-shared";
import type { CandidateData, CandidateTheme } from "@/lib/share-templates/shared/types";
import type { PhotoAsk } from "@/lib/share-templates/shared/images";
import type { ShareTheme } from "@/lib/share-templates/registry";
import { BROWSER_UA, serverAppBase } from "@/lib/share-templates/shared/serverFetch";

const PUBLIC_DIR = path.join(process.cwd(), "public");
const FONT_DIR = path.join(PUBLIC_DIR, "fonts/Author");
const FAMILY = "AuthorShare";
/** The static faces by the weight the browser registers each at (`ensureShareFonts`). */
const FACES: Record<number, string> = { 400: "Author-Regular", 500: "Author-Medium", 600: "Author-Semibold", 700: "Author-Bold" };
/** The static face CSS matching picks for a weight: the lightest below 400, the boldest above 700. */
const staticFace = (weight: number) => Math.min(700, Math.max(400, Math.round(weight / 100) * 100));
/**
 * The variable face, for the weights off the hundreds (460, 540) the 2026-10
 * cards set. The browser loads it as "AuthorVar" (lib/canvas-share/candidates/render.ts)
 * and the draw code names that family, so it gets its own alias here too.
 */
const VAR_FAMILY = "AuthorShareVar";
const VAR_FACE = "Author-Variable";
const ARCHIVO = path.join(PUBLIC_DIR, "fonts/ArchivoBlack/ArchivoBlack-Regular.woff2");
/** The theme a stored card is drawn in unless the caller names one (a dark code like "gdh" draws dark). */
export const STORED_CARD_THEME: CandidateTheme = "light";
/** Same quality the browser mint uploaded with. */
const JPEG_QUALITY = 92;

let ready = false;

/**
 * A font string the draw code set, as this renderer needs it: both browser family
 * names swapped for the registered ones. "Author" becomes the one static face for
 * its weight, asked for at 400 so Skia never fakes a bolder cut of it. For the
 * variable face the weight moves into a `wght` variation: Skia's font parser
 * misreads a weight off the hundreds (460 matched no face and measured ten times
 * too wide), and the variable font's default instance is 700, so the weight in
 * the string is rounded for matching and the real one set as the axis value.
 */
export function shareFont(font: string): { font: string; variation: string } {
  const weight = /^\s*(?:(?:italic|normal|oblique)\s+)?(\d{3})\b/.exec(font);
  const w = weight ? Number(weight[1]) : 400;
  const named = font.replace(/"AuthorVar"/g, `"${VAR_FAMILY}"`).replace(/"Author"/g, `"${FAMILY}${staticFace(w)}"`);
  if (!weight || named === font) return { font: named, variation: "normal" };
  if (!named.includes(`"${VAR_FAMILY}"`)) return { font: named.replace(weight[1], "400"), variation: "normal" };
  const rounded = String(Math.min(900, Math.max(100, Math.round(w / 100) * 100)));
  return { font: named.replace(weight[1], rounded), variation: `"wght" ${w}` };
}

export function initNodeRenderer(): void {
  if (ready) return;
  for (const [weight, face] of Object.entries(FACES)) {
    const src = path.join(FONT_DIR, `${face}.woff2`);
    if (!GlobalFonts.registerFromPath(src, `${FAMILY}${weight}`)) throw new Error(`could not register ${src}`);
  }
  const variable = path.join(FONT_DIR, `${VAR_FACE}.woff2`);
  if (!GlobalFonts.registerFromPath(variable, VAR_FAMILY)) throw new Error(`could not register ${variable}`);
  // The voter card's headline face (its own family name; nothing on a server shadows it).
  if (!GlobalFonts.registerFromPath(ARCHIVO, "Archivo Black")) throw new Error(`could not register ${ARCHIVO}`);
  const proto = Object.getPrototypeOf(createCanvas(1, 1)) as { getContext: (...a: unknown[]) => unknown };
  const getContext = proto.getContext;
  proto.getContext = function patched(this: unknown, ...a: unknown[]) {
    const ctx = getContext.apply(this, a) as Record<string | symbol, unknown> | null;
    if (!ctx) return ctx;
    return new Proxy(ctx, {
      get(t, p) {
        const v = t[p];
        return typeof v === "function" ? (v as (...x: unknown[]) => unknown).bind(t) : v;
      },
      set(t, p, value) {
        if (p === "font" && typeof value === "string") {
          const next = shareFont(value);
          t.font = next.font;
          t.fontVariationSettings = next.variation;
        } else {
          t[p] = value;
        }
        return true;
      },
    });
  };
  setScratchCanvasFactory((w, h) => createCanvas(w, h) as unknown as HTMLCanvasElement);
  ready = true;
}

/** A hung host must not stall a worker for the job's whole timeout. */
const FETCH_TIMEOUT_MS = 15_000;

/**
 * One image load, classified. Either miss stops the card (`renderCardJpeg`)
 * unless the image is a secondary avatar, which is drawn as initials. "gone" means the image
 * really is not there (a 400/403/404/410, or bytes that are not an image), so it
 * is not retried; "failed" is a transient miss (429, 5xx, timeout, offline) that
 * the loader retries.
 */
export type ImageResult =
  | { kind: "ok"; img: HTMLImageElement }
  | { kind: "gone"; reason: string }
  | { kind: "failed"; reason: string };

/**
 * Same-origin assets from public/, an old proxied URL unwrapped to its source
 * (Node has no canvas taint to avoid), everything else fetched from its absolute
 * URL: a browser UA, a timeout, redirects followed. Never throws.
 */
export async function loadImageResult(url: string): Promise<ImageResult> {
  let target = unwrapProxiedImage(url);
  try {
    if (target.startsWith("/")) {
      let rel = decodeURIComponent(target.split("?")[0]);
      // Skia's SVG renderer drops an embedded <image> raster, and the wordmark
      // SVGs are exactly that (a PNG inside an SVG, g192): the gold mark would
      // vanish. Their PNG twin (the register's own fallback) draws the same art.
      const png = rel.replace(/\.svg$/i, ".png");
      if (png !== rel && fs.existsSync(path.join(PUBLIC_DIR, png))) rel = png;
      const file = path.join(PUBLIC_DIR, rel);
      if (file.startsWith(PUBLIC_DIR) && fs.existsSync(file)) {
        return decode(fs.readFileSync(file));
      }
      target = `${serverAppBase()}${target}`;
    }
    const res = await fetch(target, {
      headers: { "User-Agent": BROWSER_UA },
      redirect: "follow",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    // 400 and 403 are permanent too: Supabase Storage answers 400 "Object not
    // found" for a missing file, and a 403 is a forbidden link.
    if (res.status === 400 || res.status === 403 || res.status === 404 || res.status === 410) return { kind: "gone", reason: `HTTP ${res.status}` };
    if (!res.ok) return { kind: "failed", reason: `HTTP ${res.status}` };
    return decode(Buffer.from(await res.arrayBuffer()));
  } catch (error) {
    return { kind: "failed", reason: describeFetchError(error) };
  }
}

/**
 * Node's fetch says only "fetch failed" for a network error; the reason (a code
 * like ECONNRESET, ETIMEDOUT or UND_ERR_CONNECT_TIMEOUT) is on `cause`.
 */
function describeFetchError(error: unknown): string {
  const e = error as { message?: string; cause?: { code?: string; message?: string } } | null;
  const message = e?.message ?? String(error);
  const cause = e?.cause?.code ?? e?.cause?.message;
  return cause && !message.includes(cause) ? `${message}: ${cause}` : message;
}

/**
 * The rasters Skia decodes safely, by their magic bytes. Anything else is
 * converted to PNG by sharp first: AVIF/HEIC, SVG (Skia drops an embedded
 * raster), and TIFF, which crashes the canvas addon outright (a segfault, not
 * an error, measured on @napi-rs/canvas 1.0).
 */
const NATIVE_RASTERS: ReadonlyArray<ReadonlyArray<{ at: number; magic: number[] }>> = [
  [{ at: 0, magic: [0x89, 0x50, 0x4e, 0x47] }], // PNG
  [{ at: 0, magic: [0xff, 0xd8, 0xff] }], // JPEG
  [{ at: 0, magic: [0x47, 0x49, 0x46, 0x38] }], // GIF8
  [{ at: 0, magic: [0x52, 0x49, 0x46, 0x46] }, { at: 8, magic: [0x57, 0x45, 0x42, 0x50] }], // RIFF....WEBP
];

function decodesNatively(b: Buffer): boolean {
  return NATIVE_RASTERS.some((parts) => parts.every(({ at, magic }) => magic.every((byte, i) => b[at + i] === byte)));
}

/** Bytes that neither decoder can read are not an image, so retrying will not help. */
async function decode(bytes: Buffer): Promise<ImageResult> {
  try {
    const raster = decodesNatively(bytes) ? bytes : await sharp(bytes).png().toBuffer();
    return { kind: "ok", img: (await loadImage(raster)) as unknown as HTMLImageElement };
  } catch {
    return { kind: "gone", reason: "not an image" };
  }
}

/** The plain loader shape `RenderOptions.loadImage` takes: an image or null. */
export async function nodeLoadImage(url: string): Promise<HTMLImageElement | null> {
  const result = await loadImageResult(url);
  return result.kind === "ok" ? result.img : null;
}

export type ImageLoader = (url: string) => Promise<ImageResult>;

/**
 * A loader for ONE entity: each URL is fetched once however many tones draw it
 * (five nomination tones share the same face and artwork), and a failure is
 * retried up to `retries` times, waiting retryDelayMs, then 3x, then 9x that.
 * On prod these misses are transient, so retrying inside the draw usually saves
 * it. Scoped per draw, so decoded artwork (up to tens of MB each) never piles up.
 */
export function createImageLoader(load: ImageLoader = loadImageResult, retryDelayMs = 1000, retries = 3): ImageLoader {
  const memo = new Map<string, Promise<ImageResult>>();
  return (url) => {
    let hit = memo.get(url);
    if (!hit) {
      hit = (async () => {
        let result = await load(url);
        for (let attempt = 0; attempt < retries && result.kind === "failed"; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs * 3 ** attempt));
          result = await load(url);
        }
        return result;
      })();
      memo.set(url, hit);
    }
    return hit;
  };
}

/** Draw one card onto a fresh 1200x630 Node canvas. A missing image draws its fallback. */
export async function drawCardNode(item: CandidateData, opts: RenderOptions = {}, theme: ShareTheme = STORED_CARD_THEME) {
  initNodeRenderer();
  const canvas = createCanvas(W, H);
  const images = await loadCandidateImages(item, theme, { ...opts, loadImage: opts.loadImage ?? nodeLoadImage });
  drawCandidate(canvas.getContext("2d") as unknown as CanvasRenderingContext2D, item, theme, images);
  return canvas;
}

/**
 * The stored-card JPEG (1200x630, q92, light unless `theme` says dark), same as the browser mint.
 *
 * THROWS INSTEAD OF DRAWING A WORSE CARD: if a primary photo (the card's
 * subject: guest, speaker, show, episode art, `PHOTO_SLOTS`) or one of the card's
 * own assets did not load (a transient miss after the loader's retries, or an
 * image that is gone or not an image), nothing is drawn and nothing is stored, so
 * the good card already in storage stays; the caller logs the reason. A secondary
 * avatar (a fan, voter, backer or asker) that did not load is drawn as the
 * template's initials placeholder, and its link is logged with the profile slug
 * for a re-fetch.
 */
export async function renderCardJpeg(
  item: CandidateData,
  opts: RenderOptions = {},
  loader: ImageLoader = createImageLoader(),
  theme: ShareTheme = STORED_CARD_THEME,
): Promise<Buffer> {
  const missed: string[] = [];
  const loadImage = async (url: string, photo?: PhotoAsk): Promise<HTMLImageElement | null> => {
    const result = await loader(url);
    if (result.kind === "ok") return result.img;
    if (photo?.role === "secondary") logEvent("warn", "share cards: dead avatar, drew initials", { slug: photo.slug || null, url, reason: result.reason });
    else missed.push(`${url} (${result.reason})`);
    return null;
  };
  initNodeRenderer();
  const canvas = createCanvas(W, H);
  const images = await loadCandidateImages(item, theme, { ...opts, loadImage });
  if (missed.length) throw new Error(`image did not load, card not stored: ${missed.join("; ")}`);
  drawCandidate(canvas.getContext("2d") as unknown as CanvasRenderingContext2D, item, theme, images);
  return canvas.toBuffer("image/jpeg", JPEG_QUALITY);
}
