import fs from "node:fs";
import path from "node:path";
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import { renderCardJpeg, createImageLoader, initNodeRenderer, loadImageResult, type ImageResult } from "@/services/shareCards/draw/render";
import { drawCandidate, loadCandidateImages, PHOTO_SLOTS } from "@/lib/share-templates/render";
import type { PhotoAsk } from "@/lib/share-templates/shared/images";
import { SHARE_IMAGES, SHARE_IMAGE_KEYS, type ShareImageKey } from "@/lib/share-templates/registry";
import { buildShareImage, type NominationFanFacts, type ShareFactsByPage } from "@/lib/share-templates/builders";
import { candidateAvailability } from "@/lib/share-templates/shared/availability";
import type { CandidateData } from "@/lib/share-templates/shared/types";
import { PROD_SNAPSHOT } from "@/lib/share-templates/fixtures/prodSnapshot";

/**
 * EVERY REGISTRY ENTRY DRAWS ON THE SERVER, WITH EVERY PHOTO IN ITS FRAME.
 *
 * Each entry is built from rich facts in which every photo slot (guest, show,
 * voters, quotes, prior shows, backers, logos, thumbnails, the fan) names its own
 * photo, and drawn on @napi-rs/canvas in each theme it has, through the server
 * loader (`loadImageResult`): fonts and art from public/, photos "fetched" from
 * the small real images in ./fixtures (JPEG, PNG, WebP, AVIF, TIFF, SVG, so the
 * conversion path is drawn too). Three things are pinned per entry:
 *
 *  1. the stored JPEG decodes at 1200x630 (`renderCardJpeg`, which refuses a card
 *     whose photos did not load);
 *  2. every photo the card asks for is visible: swapping that one photo for a
 *     flat grey changes a region of the card, and that region holds the photo's
 *     detail in the real draw (luminance spread), never an empty frame;
 *  3. every font the draw sets is a face the renderer registered;
 *  4. every photo is asked for in a slot its template classifies (`PHOTO_SLOTS`),
 *     and every classified slot is asked for on some card.
 *
 * A stub that drew the cream card field as every photo passed the old size check
 * while every frame looked empty; check 2 is what fails it.
 * With SHARE_DRAW_OUT=<dir>, the JPEGs are written there to look at.
 */

const FIXTURES = path.join(__dirname, "fixtures");
const PHOTOS = ["face.jpg", "show.png", "fan.webp", "art.avif", "thumb.tiff", "logo.svg"];
const PHOTO_HOST = "https://photos.test/";

/** Every photo field of the facts gets its own URL (`?slot=n`), cycling through the fixture files; `SLOT_OF` names its field. */
const SLOT_OF = new Map<string, string>();
function withPhotos<T>(value: T, at = ""): T {
  if (Array.isArray(value)) return value.map((v, i) => withPhotos(v, `${at}[${i}]`)) as T;
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => {
      if (!/^(imageUrl|artworkUrl|logoUrl|thumbnailUrl)$/.test(k)) return [k, withPhotos(v, `${at}.${k}`)];
      if (typeof v === "string" && SLOT_OF.has(v)) return [k, v];
      const url = `${PHOTO_HOST}${PHOTOS[SLOT_OF.size % PHOTOS.length]}?slot=${SLOT_OF.size}`;
      SLOT_OF.set(url, `${at}.${k}`);
      return [k, url];
    }),
  ) as T;
}

const S = PROD_SNAPSHOT;
const VOTERS = ["Ana P.", "Ben T.", "Cy D.", "Di E.", "Ed F."].map((name) => ({ name, imageUrl: null }));
const GUESTS = ["A One", "B Two", "C Three", "D Four", "E Five", "F Six"].map((name, i) => ({ guest: { name, imageUrl: null }, votes: 120 - i * 10 }));
const FACTS: ShareFactsByPage = withPhotos({
  nomination: {
    card: { ...S.nomination, votes: 333, recentVoters: VOTERS.slice(0, 4) },
    customTitle: null,
    quotes: S.voices.quotes,
    question: { question: S.question.question, asker: S.question.asker, wantCount: S.question.wantCount },
    catalyst: { catalyst: S.catalyst.catalyst, descriptor: S.catalyst.descriptor },
    confirmedOn: "2026-10-01",
    episode: { episodeTitle: "Bitcoin and the long game", thumbnailUrl: null },
    video: { thumbnailUrl: null, fan: { name: "Jo K.", imageUrl: null } },
    priorShows: [S.podcast.podcast, { name: "Lex Fridman Podcast", imageUrl: null }, { name: "Modern Wisdom", imageUrl: null }],
    pledge: { totalAmountCents: 125_000, backerCount: 12, backers: VOTERS.slice(0, 3), privateBackerCount: 3, beneficiary: { name: "GiveDirectly", logoUrl: null } },
    pledgeBacker: { amountLabel: "$100", backerName: "Sarah K." },
    pitch: { headline: "The long game", body: "Twelve years of conviction, one table." },
  },
  podcast: { card: S.podcast },
  speaker: { card: S.speaker, momentum: S.saylorMomentum },
  episode: { moment: { episodeTitle: "#2134 - Michael Saylor on the long game", podcastName: "The Joe Rogan Experience", artworkUrl: null, seconds: 4321 } },
  poll: { card: { question: "Who should Joe have on next to talk about energy?", subject: "Michael Saylor", room: "The Joe Rogan Experience", options: ["Yes", "No", "Later"], votes: 1284 } },
} satisfies ShareFactsByPage);
const FAN: NominationFanFacts = withPhotos({
  fan: { name: "Jo K.", imageUrl: null },
  comment: "He would bring the receipts.",
  voterNumber: 47,
  pledge: { amountCents: 2500, beneficiary: { name: "GiveDirectly", logoUrl: null } },
  boostAmountCents: 1000,
} satisfies NominationFanFacts);
/** Facts for the families that state a fact the shared set does not (an early board, no pledge yet, a crowd). */
const FACTS_FOR: Partial<Record<ShareImageKey, ShareFactsByPage[keyof ShareFactsByPage]>> = withPhotos({
  "nomination.first-movers": { ...FACTS.nomination, card: { ...FACTS.nomination.card, votes: 3, recentVoters: FACTS.nomination.card.recentVoters!.slice(0, 3) } },
  "nomination.pledge-founding": { ...FACTS.nomination, pledge: { ...FACTS.nomination.pledge!, backerCount: null, totalAmountCents: null } },
  "nomination.catalyst-card": {
    ...FACTS.nomination,
    catalystCard: {
      catalyst: { name: "Nora Quinn", handle: "@noraquinn", imageUrl: null, slug: "nora-quinn-d3c001" },
      number: "No. 002",
      quote: "Sam Altman back on Lex, but this time three hours on what happens to jobs and who decides. I would listen to every minute.",
      stats: [
        { value: "1,284", label: "votes" },
        { value: "12", label: "via Nora", tone: "teal" },
        { value: "Sep 2", label: "asked" },
      ],
      pageLabel: "dlogos.xyz/c/noraquinn",
    },
  },
  "podcast.wall": { card: { ...FACTS.podcast.card, topGuests: GUESTS } },
  "podcast.crowd": { card: { ...FACTS.podcast.card, recentVoters: VOTERS } },
  "speaker.crowd": { card: { ...FACTS.speaker.card, recentVoters: VOTERS }, momentum: FACTS.speaker.momentum },
});
/** The one entry with no photo slot at all (the poll card is type only). */
const NO_PHOTOS = new Set<ShareImageKey>(["poll.default"]);

/** The fixture photos, served by a stubbed fetch the way a CDN would (the slot query ignored). */
const realFetch = global.fetch;
beforeAll(() => {
  global.fetch = (async (input: string | URL) => {
    const url = String(input);
    const file = url.startsWith(PHOTO_HOST) ? path.join(FIXTURES, url.slice(PHOTO_HOST.length).split("?")[0]) : null;
    if (!file || !fs.existsSync(file)) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    const bytes = fs.readFileSync(file);
    return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
  }) as unknown as typeof fetch;
});
afterAll(() => {
  global.fetch = realFetch;
});

/** Every font string the draws set on any 2D context (after the renderer's family aliasing). */
const fontsSet = new Set<string>();
beforeAll(() => {
  initNodeRenderer();
  let proto = Object.getPrototypeOf(createCanvas(1, 1).getContext("2d"));
  while (proto && !Object.getOwnPropertyDescriptor(proto, "font")) proto = Object.getPrototypeOf(proto);
  const font = Object.getOwnPropertyDescriptor(proto, "font")!;
  Object.defineProperty(proto, "font", {
    ...font,
    set(this: unknown, value: string) {
      fontsSet.add(value);
      font.set!.call(this, value);
    },
  });
});

const OUT = process.env.SHARE_DRAW_OUT;
if (OUT) fs.mkdirSync(OUT, { recursive: true });

const cases = SHARE_IMAGE_KEYS.flatMap((key) =>
  (SHARE_IMAGES[key].dark ? (["light", "dark"] as const) : (["light"] as const)).map((theme) => [key, theme] as [ShareImageKey, "light" | "dark"]),
);

type Pixels = Uint8ClampedArray;
type Load = (url: string, photo?: PhotoAsk) => Promise<HTMLImageElement | null>;

async function drawPixels(item: CandidateData, theme: "light" | "dark", load: Load): Promise<Pixels> {
  const canvas = createCanvas(1200, 630);
  const ctx = canvas.getContext("2d") as unknown as CanvasRenderingContext2D;
  drawCandidate(ctx, item, theme, await loadCandidateImages(item, theme, { loadImage: load }));
  return ctx.getImageData(0, 0, 1200, 630).data;
}

const luma = (p: Pixels, i: number) => 0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2];

/** Where swapping one photo changed the card, and how much detail the real draw has there. */
function photoRegion(real: Pixels, swapped: Pixels): { pixels: number; spread: number } {
  const values: number[] = [];
  for (let i = 0; i < real.length; i += 4) {
    if (Math.abs(real[i] - swapped[i]) + Math.abs(real[i + 1] - swapped[i + 1]) + Math.abs(real[i + 2] - swapped[i + 2]) > 24) values.push(luma(real, i));
  }
  if (!values.length) return { pixels: 0, spread: 0 };
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return { pixels: values.length, spread: Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / values.length) };
}

/**
 * A photo swapped out must change at least this many pixels (the smallest is a voter hex), and
 * the real draw there must spread at least this far in luminance: the fixtures measure 40+, the
 * cream card field drawn as a "photo" (the old stub) measured under 3 in a guest or show frame and
 * under 20 in a voter hex.
 */
const MIN_PHOTO_PIXELS = 300;
const MIN_PHOTO_SPREAD = 25;

jest.setTimeout(300_000);

describe("every registry entry draws on the server with its photos", () => {
  const loader = createImageLoader(loadImageResult, 0, 0);
  const asked = new Set<string>();
  /** `kind.slot` for every photo asked for; `unclassified` for one asked outside its template's `PHOTO_SLOTS` row. */
  const slotsAsked = new Set<string>();
  const unclassified = new Set<string>();
  let grey: HTMLImageElement;
  beforeAll(async () => {
    const flat = createCanvas(64, 64);
    const g = flat.getContext("2d");
    g.fillStyle = "#808080";
    g.fillRect(0, 0, 64, 64);
    grey = (await loadImage(flat.toBuffer("image/png"))) as unknown as HTMLImageElement;
  });

  it.each(cases)("%s (%s)", async (key, theme) => {
    const item = buildShareImage(key, (FACTS_FOR[key] ?? FACTS[SHARE_IMAGES[key].page]) as never, FAN);
    expect(candidateAvailability(item)).toEqual({ available: true });

    const jpeg = await renderCardJpeg(item, {}, loader, theme);
    const img = await loadImage(jpeg);
    expect([img.width, img.height]).toEqual([1200, 630]);
    if (OUT) fs.writeFileSync(path.join(OUT, `${key}.${theme}.jpg`), jpeg);

    const photos = new Set<string>();
    const real: Load = async (url, photo) => {
      if (url.startsWith(PHOTO_HOST)) {
        photos.add(url);
        const declared: Partial<Record<string, string>> = PHOTO_SLOTS[item.kind];
        if (!photo || !declared[photo.slot]) unclassified.add(`${item.kind}: ${SLOT_OF.get(url)} as ${photo?.slot ?? "no slot"}`);
        else slotsAsked.add(`${item.kind}.${photo.slot}`);
      }
      const r: ImageResult = await loader(url);
      return r.kind === "ok" ? r.img : null;
    };
    const base = await drawPixels(item, theme, real);
    if (NO_PHOTOS.has(key)) expect(Array.from(photos)).toEqual([]);
    else expect(photos.size).toBeGreaterThan(0);

    const blank: string[] = [];
    for (const photo of Array.from(photos)) {
      asked.add(photo);
      const swapped = await drawPixels(item, theme, async (url, ask) => (url === photo ? grey : real(url, ask)));
      const region = photoRegion(base, swapped);
      if (region.pixels < MIN_PHOTO_PIXELS || region.spread < MIN_PHOTO_SPREAD) blank.push(`${SLOT_OF.get(photo)}: ${region.pixels} px, spread ${region.spread.toFixed(1)}`);
    }
    expect(blank).toEqual([]);
  });

  it("draws every photo the facts name on some card (a builder that drops one fails here)", () => {
    // The question card names its asker in the copy; no card pictures them.
    const notPictured = new Set([".nomination.question.asker.imageUrl"]);
    const unused = Array.from(SLOT_OF).filter(([url, field]) => !asked.has(url) && !notPictured.has(field)).map(([, field]) => field);
    expect(unused).toEqual([]);
  });

  it("asks for every photo in a slot its template classifies, and each classified slot on some card", () => {
    expect(Array.from(unclassified)).toEqual([]);
    const drawn = new Set(SHARE_IMAGE_KEYS.map((key) => SHARE_IMAGES[key].template));
    const never = Array.from(drawn).flatMap((kind) => Object.keys(PHOTO_SLOTS[kind]).map((slot) => `${kind}.${slot}`)).filter((s) => !slotsAsked.has(s));
    expect(never).toEqual([]);
  });

  it("sets only fonts the renderer registered (each weight's face: renderFont.test.ts)", () => {
    const registered = new Set(GlobalFonts.families.map((f) => f.family));
    const missing = Array.from(fontsSet).filter((font) => {
      const family = /^(?:(?:italic|normal|oblique)\s+)?\d{3}\s+[\d.]+px\s+"([^"]+)"/.exec(font)?.[1];
      return !family || !registered.has(family);
    });
    expect(Array.from(fontsSet).some((f) => f.includes("\"AuthorShare"))).toBe(true);
    expect(missing).toEqual([]);
  });
});
