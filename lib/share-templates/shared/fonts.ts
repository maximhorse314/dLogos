/**
 * Canvas Share — Font Loading
 *
 * Ensures Author (Bold, Semibold, Medium), Archivo Black and DM Sans fonts are
 * loaded before any canvas drawing begins. Uses the FontFace API with caching.
 *
 * ARCHIVO BLACK IS USED BY EXACTLY ONE TEMPLATE — the voter card's headline,
 * which the authored design sets in it. It is a poster face rather than a text
 * one, so it earns its place only where a single short line carries the card;
 * everything else here is Author. The file is the Google Fonts latin subset
 * (SIL Open Font License 1.1), which covers the headline's fixed words, its
 * typographer's apostrophe and the digits, and nothing else.
 */

const REQUIRED_FONTS: {
  family: string;
  weight: string;
  style?: string;
  src: string;
}[] = [
  {
    family: "Author",
    weight: "400",
    src: "/fonts/Author/Author-Regular.woff2",
  },
  {
    family: "Author",
    weight: "700",
    src: "/fonts/Author/Author-Bold.woff2",
  },
  {
    family: "Author",
    weight: "600",
    src: "/fonts/Author/Author-Semibold.woff2",
  },
  {
    // The voter card's name line. Already on disk; it simply had no caller until now.
    family: "Author",
    weight: "500",
    src: "/fonts/Author/Author-Medium.woff2",
  },
  {
    family: "Archivo Black",
    weight: "400",
    src: "/fonts/ArchivoBlack/ArchivoBlack-Regular.woff2",
  },
];

let fontsLoaded = false;
let loadingPromise: Promise<void> | null = null;

// Font specs the canvas actually requests at draw time. We block on these
// resolving so a usable face exists before fillText runs.
const DRAW_SPECS = [
  "400 58px \"Author\"",
  "500 58px \"Author\"",
  "600 58px \"Author\"",
  "700 58px \"Author\"",
  "400 79px \"Archivo Black\"",
];

/**
 * Load all required share template fonts. Idempotent + concurrency-safe —
 * concurrent callers share one in-flight load. DM Sans is loaded by page CSS.
 */
export function ensureShareFonts(): Promise<void> {
  if (fontsLoaded) return Promise.resolve();
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    // 1. Load our own static-weight FontFaces — do NOT trust
    //    document.fonts.check(). The page registers Author bold only as a
    //    *variable* face ("200 700"), which check() reports as present even
    //    while it's still loading; the canvas then falls back to serif.
    await Promise.all(
      REQUIRED_FONTS.map(async (f) => {
        const style = f.style ?? "normal";
        try {
          const face = new FontFace(f.family, `url(${f.src})`, {
            weight: f.weight,
            style,
          });
          document.fonts.add(await face.load());
        } catch (err) {
          // Non-fatal: a missing optional weight shouldn't block rendering.
          console.warn(`[canvas-share] font load failed: ${f.src}`, err);
        }
      })
    );

    // 2. Block until the exact specs the canvas will request are usable.
    //    This is the canonical guard against the serif-fallback race (FOUT).
    try {
      await Promise.all(DRAW_SPECS.map((spec) => document.fonts.load(spec)));
      await document.fonts.ready;
    } catch (err) {
      console.warn("[canvas-share] document.fonts.load failed", err);
    }

    fontsLoaded = true;
  })();

  return loadingPromise;
}
