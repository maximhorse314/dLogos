/**
 * Canvas Share — Boosted guest card ("Option 1" design).
 *
 * A boost-led 1200×630 card: purple-glow background, dLogos wordmark, a giant
 * gold "BOOSTED" headline, the booster's contribution ("$15 by {name}") and
 * @handle on the left; the guest avatar (gold ring) » podcast artwork (purple
 * ring) side by side on the right — speaker left, podcast right, gold chevron
 * pointing across. Self-contained (draws its own background).
 */

import { W, H, drawImageCover, drawText } from "../../../../lib/share-templates/shared/draw-utils";
import { drawGuestAvatar, drawPodcastArtwork } from "./draw-default";

type AnyImage = { naturalWidth?: number; naturalHeight?: number; width: number; height: number };

export interface BoostedCardData {
  guestName: string;
  podcastName: string;
  /** e.g. "$15" — the booster's contribution. Optional → generic card. */
  boostAmountLabel?: string;
  /** Booster display name, e.g. "Teskagod". */
  boosterName?: string;
  /** Booster @handle (with or without @), e.g. "mlodyteska". */
  boosterHandle?: string;
}

export interface BoostedCardImages {
  background?: AnyImage | null;
  guest?: AnyImage | null;
  podcast?: AnyImage | null;
  /** dLogos white wordmark (SVG preferred for crispness). */
  logo?: AnyImage | null;
  /** Booster avatar (small, optional). */
  boosterAvatar?: AnyImage | null;
}

// ─── Colors ───────────────────────────────────────────────────────────────
const INK_BG = "#0a0505";
const BOOST_GOLD_TOP = "#FFD88B";
const BOOST_GOLD_BOT = "#CF9015";

// ─── Layout ─────────────────────────────────────────────────────────────────
const LEFT_X = 72;
// Speaker » podcast pair on the right: speaker avatar centered at GUEST_CX,
// podcast artwork centered at POD_CX, chevron midway, all on the PAIR_CY line.
const GUEST_CX = 720;
const POD_CX = 1050;
const PAIR_CY = 292;
const LOGO_H = 48;

function drawLogoContain(ctx: CanvasRenderingContext2D, img: AnyImage | null | undefined, x: number, y: number, h: number): number {
  if (!img) return 0;
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return 0;
  const w = (iw / ih) * h;
  ctx.drawImage(img as unknown as CanvasImageSource, x, y, w, h);
  return w;
}

/**
 * Bold gold filled double-chevron pointing right (the mockup's filled "»").
 * Each chevron is a 6-point arrowhead: flat arm-tops, a notch on the back
 * side, drawn as a solid shape (not a stroke) so it reads crisp. Built as the
 * down-pointing chevron rotated -90° around (cx, cy).
 */
function drawRightChevron(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  const hw = 16; // half width
  const H = 18; // height of each chevron
  const t = 11; // arm thickness (back-side notch depth)
  const gap = 20; // top-to-top spacing between the two chevrons
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-Math.PI / 2); // down » right
  ctx.fillStyle = BOOST_GOLD_TOP;
  ctx.lineJoin = "round";
  for (let i = 0; i < 2; i++) {
    const top = -gap / 2 + i * gap - H / 2;
    ctx.beginPath();
    ctx.moveTo(-hw, top); // top-left outer
    ctx.lineTo(-hw + t, top); // top-left inner
    ctx.lineTo(0, top + H - t); // inner tip (higher)
    ctx.lineTo(hw - t, top); // top-right inner
    ctx.lineTo(hw, top); // top-right outer
    ctx.lineTo(0, top + H); // outer tip
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Centered white label under a right-column element. */
function drawCenteredLabel(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, size: number, maxWidth = 360): void {
  drawText(ctx, text, cx, y, {
    font: `700 ${size}px "Author", sans-serif`,
    color: "#FFFFFF",
    align: "center",
    baseline: "middle",
    maxWidth,
  });
}

export function drawBoostedCard(
  ctx: CanvasRenderingContext2D,
  data: BoostedCardData,
  images: BoostedCardImages
): void {
  // 1. Background — purple glow image, or a drawn fallback
  ctx.fillStyle = INK_BG;
  ctx.fillRect(0, 0, W, H);
  if (images.background) {
    drawImageCover(ctx, images.background as any, 0, 0, W, H);
  } else {
    const g1 = ctx.createRadialGradient(180, 60, 0, 180, 60, 620);
    g1.addColorStop(0, "rgba(139,92,246,0.55)");
    g1.addColorStop(1, "rgba(10,5,5,0)");
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, W, H);
    const g2 = ctx.createLinearGradient(0, H, W, H - 220);
    g2.addColorStop(0, "rgba(167,139,250,0.0)");
    g2.addColorStop(0.6, "rgba(167,139,250,0.35)");
    g2.addColorStop(1, "rgba(124,58,237,0.0)");
    ctx.fillStyle = g2;
    ctx.fillRect(0, H - 240, W, 240);
  }

  // ─── Right pair: guest avatar » podcast, side by side ─────────────────────
  drawGuestAvatar(ctx, images.guest as any, GUEST_CX, PAIR_CY, 86);
  drawCenteredLabel(ctx, data.guestName, GUEST_CX, PAIR_CY + 120, 26, 300);
  drawRightChevron(ctx, (GUEST_CX + POD_CX) / 2, PAIR_CY);
  drawPodcastArtwork(ctx, images.podcast as any, POD_CX - 92, PAIR_CY - 92, 184, 184, 18);
  drawCenteredLabel(ctx, data.podcastName, POD_CX, PAIR_CY + 122, 24, 280);

  // ─── Left column: logo / BOOSTED / amount / handle ────────────────────────
  // dLogos full wordmark (orb + "dLogos") — the official brand asset.
  drawLogoContain(ctx, images.logo, LEFT_X, 124, LOGO_H);

  // "BOOSTED" — giant gold vertical-gradient headline
  const boostFont = "700 116px \"Author\", sans-serif";
  const boostY = 300;
  const grad = ctx.createLinearGradient(0, boostY - 96, 0, boostY + 8);
  grad.addColorStop(0, BOOST_GOLD_TOP);
  grad.addColorStop(1, BOOST_GOLD_BOT);
  ctx.save();
  ctx.font = boostFont;
  ctx.fillStyle = grad;
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.fillText("BOOSTED", LEFT_X, boostY);
  ctx.restore();

  // "$15 by {name}"
  if (data.boostAmountLabel || data.boosterName) {
    const amount = data.boostAmountLabel ?? "";
    const byName = data.boosterName ? `${amount ? " by " : ""}${data.boosterName}` : "";
    drawText(ctx, `${amount}${byName}`.trim(), LEFT_X, 366, {
      font: "700 44px \"Author\", sans-serif",
      color: "#FFFFFF",
      baseline: "alphabetic",
    });
  }

  // booster avatar + @handle row
  if (data.boosterHandle) {
    const handle = `@${data.boosterHandle.replace(/^@/, "")}`;
    let hx = LEFT_X;
    const cy = 420;
    if (images.boosterAvatar) {
      const r = 18;
      ctx.save();
      ctx.beginPath();
      ctx.arc(hx + r, cy, r, 0, Math.PI * 2);
      ctx.clip();
      drawImageCover(ctx, images.boosterAvatar as any, hx, cy - r, r * 2, r * 2);
      ctx.restore();
      hx += r * 2 + 10;
    }
    drawText(ctx, handle, hx, cy + 1, {
      font: "600 27px \"Author\", sans-serif",
      color: "rgba(255,255,255,0.92)",
      baseline: "middle",
    });
  }
}
