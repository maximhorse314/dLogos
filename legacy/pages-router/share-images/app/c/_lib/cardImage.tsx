import fs from "node:fs/promises";
import path from "node:path";
import { isDemoMode } from "@/mocks/demo/flags";
import { BROWSER_UA } from "@/lib/share-templates/shared/serverFetch";
import { getAvatarImageUrl, getHighResTwitterAvatar } from "@/utils/utils";
import type { CatalystCardModel } from "./cardModel";

/**
 * THE CATALYST CARD AS AN IMAGE (1200x630), drawn with `next/og` from the same model the
 * page's card shows: the foil edge, the person, their words, the pairing and the live
 * count. Satori lays it out, so every box is flex, the foil is a linear gradient (no
 * conic), and fonts are the Author .woff files (Satori reads no woff2).
 *
 * Server only. Photos are inlined as data URLs: a stored URL is fetched (never in demo
 * mode, which must not reach a real host); a site path is read from public/ (only the
 * demo fixtures use one). A photo that cannot be read draws as initials, the way the
 * page does.
 */

export const CARD_W = 1200;
export const CARD_H = 630;

const PUBLIC_DIR = path.join(process.cwd(), "public");
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const IMAGE_TYPE_BY_EXT: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
};
const IMAGE_TYPES = new Set(Object.values(IMAGE_TYPE_BY_EXT));

type CardFont = { name: string; data: Buffer; weight: 400 | 600; style: "normal" | "italic" };
let fontsPromise: Promise<CardFont[]> | null = null;

/** The three Author faces the card sets, read once per server instance. */
export function loadCardFonts(): Promise<CardFont[]> {
  // Constant paths, so output file tracing ships these files with the route.
  fontsPromise ??= Promise.all([
    fs.readFile(path.join(process.cwd(), "public/fonts/Author/Author-Regular.woff")),
    fs.readFile(path.join(process.cwd(), "public/fonts/Author/Author-Semibold.woff")),
    fs.readFile(path.join(process.cwd(), "public/fonts/Author/Author-Italic.woff")),
  ]).then(([regular, semibold, italic]) => [
    { name: "Author", data: regular, weight: 400, style: "normal" },
    { name: "Author", data: semibold, weight: 600, style: "normal" },
    { name: "Author", data: italic, weight: 400, style: "italic" },
  ]);
  return fontsPromise;
}

let logoPromise: Promise<string | null> | null = null;

/**
 * The dLogos mark on the card. Read from a constant path like the fonts, so output file
 * tracing ships it with this route by name. Read through `cardImageSrc`'s dynamic path it
 * would only be there because every bundle happens to trace all of public/ today
 * (docs/tech-debt.md), which is exactly the kind of accident a cleanup removes.
 */
export function loadCardLogo(): Promise<string | null> {
  logoPromise ??= fs
    .readFile(path.join(process.cwd(), "public/favicon.png"))
    .then((buf) => `data:image/png;base64,${buf.toString("base64")}`)
    .catch(() => null);
  return logoPromise;
}

/** Big podcast artwork (imgix bakes in 3000px) asked for at card size instead. */
function smallArtwork(url: string, size: number): string {
  try {
    const u = new URL(url);
    if (u.hostname === "imgix.net" || u.hostname.endsWith(".imgix.net")) {
      u.search = `?w=${size}&h=${size}&fit=crop&fm=jpg`;
      return u.toString();
    }
  } catch {
    // not a URL: left as is, and refused below
  }
  return url;
}

/** A stored image (full URL, storage filename or site path) as a data URL, or null. */
export async function cardImageSrc(raw: string | null | undefined, size = 256): Promise<string | null> {
  const value = raw?.trim();
  if (!value) return null;
  try {
    if (value.startsWith("/")) {
      const file = path.resolve(PUBLIC_DIR, `.${value.split("?")[0]}`);
      if (!file.startsWith(PUBLIC_DIR + path.sep)) return null;
      const type = IMAGE_TYPE_BY_EXT[path.extname(file).toLowerCase()];
      if (!type) return null;
      const buf = await fs.readFile(file);
      return buf.byteLength > MAX_IMAGE_BYTES ? null : `data:${type};base64,${buf.toString("base64")}`;
    }
    if (isDemoMode()) return null;
    const url = smallArtwork(getHighResTwitterAvatar(getAvatarImageUrl(value) ?? ""), size);
    if (!url.startsWith("https://")) return null;
    const res = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA, Accept: "image/jpeg,image/png,image/gif" },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!IMAGE_TYPES.has(type)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.byteLength > MAX_IMAGE_BYTES ? null : `data:${type};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].charAt(0).toUpperCase();
  return (words[0].charAt(0) + words[words.length - 1].charAt(0)).toUpperCase();
}

const INK = "#f6f2ff";
const MUTED = "#a59dba";
const FAINT = "#8a82a0";
const TEAL = "#5eead4";
const GOLD = "#e0c995";
const CARD_BG = "#120d22";

/** A round photo in a ring (teal for the catalyst, gold for the guest). */
function Ring({ src, name, size, ring }: { src: string | null; name: string; size: number; ring: string }) {
  const inner = size - 10;
  return (
    <div style={{ display: "flex", width: size, height: size, borderRadius: size, padding: 3, background: ring, flexShrink: 0 }}>
      <div
        style={{
          display: "flex",
          width: size - 6,
          height: size - 6,
          borderRadius: size,
          padding: 2,
          background: CARD_BG,
        }}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- Satori draws plain <img>
          <img src={src} width={inner} height={inner} style={{ borderRadius: inner, objectFit: "cover" }} alt="" />
        ) : (
          <div
            style={{
              display: "flex",
              width: inner,
              height: inner,
              borderRadius: inner,
              alignItems: "center",
              justifyContent: "center",
              background: "#2a1f40",
              color: "#d9cff3",
              fontSize: Math.round(inner * 0.36),
              fontWeight: 600,
            }}
          >
            {initialsOf(name)}
          </div>
        )}
      </div>
    </div>
  );
}

/** A show's artwork on the violet plate. */
function Plate({ src, name, size }: { src: string | null; name: string; size: number }) {
  const inner = size - 10;
  return (
    <div
      style={{
        display: "flex",
        width: size,
        height: size,
        borderRadius: 14,
        padding: 2,
        background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)",
        flexShrink: 0,
      }}
    >
      <div style={{ display: "flex", width: size - 4, height: size - 4, borderRadius: 12, padding: 3, background: "#090909" }}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- Satori draws plain <img>
          <img src={src} width={inner} height={inner} style={{ borderRadius: 9, objectFit: "cover" }} alt="" />
        ) : (
          <div
            style={{
              display: "flex",
              width: inner,
              height: inner,
              borderRadius: 9,
              alignItems: "center",
              justifyContent: "center",
              background: "#1a1430",
              color: "#d9cff3",
              fontSize: Math.round(inner * 0.32),
              fontWeight: 600,
            }}
          >
            {initialsOf(name)}
          </div>
        )}
      </div>
    </div>
  );
}

/** The catalyst: their photo in the teal ring, their name and handle. Larger on a card with no quote. */
function Face({ model, photo, large }: { model: CatalystCardModel; photo: string | null; large: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center" }}>
      <Ring src={photo} name={model.name} size={large ? 140 : 112} ring="linear-gradient(135deg, #2dd4bf, #22d3ee, #34d399)" />
      <div style={{ display: "flex", flexDirection: "column", marginLeft: large ? 30 : 24, minWidth: 0 }}>
        <span style={{ fontSize: large ? 58 : 46, fontWeight: 600, letterSpacing: -1, lineHeight: 1.05 }}>{model.name}</span>
        {model.handle && (
          <span style={{ marginTop: 6, fontSize: large ? 29 : 25, fontWeight: 600, color: TEAL }}>{model.handle}</span>
        )}
      </div>
    </div>
  );
}

export interface CardImages {
  person: string | null;
  nominee: string | null;
  show: string | null;
  logo: string | null;
}

export function CatalystCardImage({ model, images }: { model: CatalystCardModel; images: CardImages }) {
  return (
    <div
      style={{
        display: "flex",
        width: CARD_W,
        height: CARD_H,
        padding: 34,
        background:
          "radial-gradient(70% 90% at 15% 0%, rgba(45, 212, 191, 0.16), transparent 60%), radial-gradient(60% 80% at 100% 100%, rgba(130, 107, 255, 0.24), transparent 65%), #0b0816",
        fontFamily: "Author",
        color: INK,
      }}
    >
      {/* the foil edge */}
      <div
        style={{
          display: "flex",
          width: "100%",
          height: "100%",
          borderRadius: 34,
          padding: 4,
          background: "linear-gradient(120deg, #947845, #ffcc5f 22%, #e0c995 38%, #2dd4bf 62%, #826bff 84%, #947845)",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: "100%",
            height: "100%",
            borderRadius: 30,
            padding: "30px 40px 26px",
            background:
              "radial-gradient(120% 70% at 30% 0%, rgba(45, 212, 191, 0.18), transparent 60%), radial-gradient(90% 70% at 100% 100%, rgba(130, 107, 255, 0.26), transparent 60%), #120d22",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              fontSize: 19,
              fontWeight: 600,
              letterSpacing: 5,
              textTransform: "uppercase",
              color: GOLD,
            }}
          >
            <span>Catalyst</span>
            <span style={{ color: FAINT, letterSpacing: 3 }}>{model.number}</span>
          </div>

          {/* Two plain conditionals, not a fragment: Satori lays a fragment's children out as a row. */}
          {model.quote && (
            <div style={{ display: "flex", marginTop: 20 }}>
              <Face model={model} photo={images.person} large={false} />
            </div>
          )}
          {model.quote ? (
            <div style={{ display: "flex", flex: 1, alignItems: "center", marginTop: 6 }}>
              {/* flex + minWidth 0 so the quote wraps inside the card's padding instead of running to its edge. */}
              <div style={{ display: "flex", alignItems: "flex-start", flex: 1, minWidth: 0 }}>
                {/* Upright: Author's italic draws its double quote marks as single ticks. */}
                <span style={{ fontSize: 76, lineHeight: 1, marginTop: -8, marginRight: 14, color: "#ffcc5f" }}>&ldquo;</span>
                <span style={{ flex: 1, minWidth: 0, fontSize: 31, lineHeight: 1.32, fontStyle: "italic", color: "#f3eeff" }}>
                  {model.quote}
                </span>
              </div>
            </div>
          ) : (
            // No post of theirs to quote: the person fills the middle instead of an empty band.
            <div style={{ display: "flex", flex: 1, alignItems: "center" }}>
              <Face model={model} photo={images.person} large />
            </div>
          )}

          <div
            style={{
              display: "flex",
              height: 1,
              marginBottom: 18,
              background: "linear-gradient(90deg, rgba(224, 201, 149, 0.55), rgba(224, 201, 149, 0))",
            }}
          />

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", minWidth: 0 }}>
              <Ring src={images.nominee} name={model.nominee.name} size={62} ring="linear-gradient(90deg, #947845, #ffcc5f, #e0c995)" />
              <span style={{ display: "flex", margin: "0 10px", fontSize: 30, fontWeight: 600, color: "#ffcc5f" }}>»</span>
              <Plate src={images.show} name={model.show.name} size={58} />
              <div style={{ display: "flex", flexDirection: "column", marginLeft: 18, minWidth: 0 }}>
                <span style={{ fontSize: 26, fontWeight: 600 }}>{model.nominee.name}</span>
                <span style={{ marginTop: 2, fontSize: 21, color: MUTED }}>on {model.show.name}</span>
              </div>
            </div>
            <div style={{ display: "flex", flexShrink: 0, marginLeft: 20 }}>
              {model.stats.map((stat) => (
                <div
                  key={stat.label}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    minWidth: 112,
                    marginLeft: 10,
                    padding: "12px 14px",
                    borderRadius: 16,
                    background: "rgba(255, 255, 255, 0.06)",
                  }}
                >
                  <span style={{ fontSize: 32, fontWeight: 600, color: stat.tone === "teal" ? TEAL : INK }}>{stat.value}</span>
                  <span style={{ marginTop: 2, fontSize: 16, color: MUTED }}>{stat.label}</span>
                </div>
              ))}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginTop: 18,
              fontSize: 18,
              color: FAINT,
            }}
          >
            <div style={{ display: "flex", alignItems: "center" }}>
              {images.logo && (
                // eslint-disable-next-line @next/next/no-img-element -- Satori draws plain <img>
                <img src={images.logo} width={26} height={26} style={{ marginRight: 9 }} alt="" />
              )}
              <span style={{ fontWeight: 600, color: INK }}>dLogos</span>
            </div>
            <span>{model.printedUrl}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
