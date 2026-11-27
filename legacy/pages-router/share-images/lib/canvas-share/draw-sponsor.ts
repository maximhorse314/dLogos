/**
 * Canvas Share — Sponsor variants of the guest "default" template.
 *
 *  - drawPresentedByRow:    "PRESENTED BY  [Strike] [River] [Casa]" overlay, sits in
 *                           the corridor above the baked-in VOTE NOW button.
 *  - drawSponsorBackingCard: sponsor-LED card — company logo at top, headline
 *                           "{Company} is backing this conversation", with the
 *                           "Get {guest} on {podcast}" line demoted to a subtitle.
 *
 * Visual language mirrors the on-page NominationPresentedByStrip: a gold
 * eyebrow + uniform white logo plates with uppercase wordmarks.
 */

import {
  W,
  H,
  GOLD_MID,
  fillRoundedRect,
  roundedRectPath,
  drawText,
  measureText,
  drawEllipticalGradient,
  hexToRgba,
} from "../../../../lib/share-templates/shared/draw-utils";
import {
  drawCardBackground,
  drawGuestAvatar,
  drawPodcastArtwork,
  drawGuestTitleAt,
  GOLD_RING_STOPS,
} from "./draw-default";

// Sponsor logos arrive already decoded (HTMLImageElement in the browser,
// @napi-rs/canvas Image in Node) — both expose width/height.
type AnyImage = { naturalWidth?: number; naturalHeight?: number; width: number; height: number };

export interface SponsorBadge {
  name: string;
  logo: AnyImage | null;
  /** Brand background for the logo chip on the backing card (unused on plates). */
  bgColor?: string;
  /** Brand foreground (unused on plates). */
  fgColor?: string;
  /** Legible-on-black brand accent for the company name + chip ring/glow. */
  textColor?: string;
}

const GOLD = "#FFCC5F"; // matches GOLD_MID / the gold eyebrow on the page

// ─── Shared helpers ───────────────────────────────────────────────────────────

/** Draw a logo with object-fit:contain into a square box. */
function drawLogoContain(
  ctx: CanvasRenderingContext2D,
  img: AnyImage | null,
  x: number,
  y: number,
  size: number
): void {
  if (!img) return;
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const scale = Math.min(size / iw, size / ih);
  const w = iw * scale;
  const h = ih * scale;
  ctx.drawImage(img as unknown as CanvasImageSource, x + (size - w) / 2, y + (size - h) / 2, w, h);
}

/** Width of a string including a fixed per-gap letter-spacing. */
function trackedWidth(ctx: CanvasRenderingContext2D, text: string, font: string, track: number): number {
  return measureText(ctx, text, font) + Math.max(0, text.length - 1) * track;
}

// ─── Card A: "PRESENTED BY  [plates…]" ────────────────────────────────────────
//
// Compact so it clears both the artwork above and the VOTE NOW button below.

const ROW_CY = 462; // lifted from the button to breathe
const EYEBROW = "PRESENTED BY";
const EYEBROW_FONT = "700 13px \"Author\", sans-serif";
const EYEBROW_TRACK = 2.2;
const EYEBROW_GAP = 16; // eyebrow → first plate

const PLATE_H = 34;
const PLATE_R = 9;
const PLATE_LOGO = 20;
const PLATE_PAD = 12;
const PLATE_GAP_INNER = 8; // logo → name
const PLATE_GAP = 11; // plate → plate
const PLATE_NAME_FONT = "700 15px \"Author\", sans-serif";

function plateWidth(ctx: CanvasRenderingContext2D, badge: SponsorBadge): number {
  const nameW = measureText(ctx, badge.name.toUpperCase(), PLATE_NAME_FONT);
  return PLATE_PAD + PLATE_LOGO + PLATE_GAP_INNER + nameW + PLATE_PAD;
}

function drawPlate(ctx: CanvasRenderingContext2D, x: number, cy: number, badge: SponsorBadge): number {
  const w = plateWidth(ctx, badge);
  const y = cy - PLATE_H / 2;

  fillRoundedRect(ctx, x, y, w, PLATE_H, PLATE_R, "#FFFFFF");
  ctx.save();
  ctx.strokeStyle = "rgba(0,0,0,0.10)";
  ctx.lineWidth = 1;
  roundedRectPath(ctx, x + 0.5, y + 0.5, w - 1, PLATE_H - 1, PLATE_R);
  ctx.stroke();
  ctx.restore();

  drawLogoContain(ctx, badge.logo, x + PLATE_PAD, cy - PLATE_LOGO / 2, PLATE_LOGO);
  drawText(ctx, badge.name.toUpperCase(), x + PLATE_PAD + PLATE_LOGO + PLATE_GAP_INNER, cy + 1, {
    font: PLATE_NAME_FONT,
    color: "#171717",
    baseline: "middle",
    letterSpacing: 0.4,
  });

  return w;
}

/**
 * Centered row of sponsor plates for the sponsored-default card.
 * Renders nothing when no sponsors are supplied.
 */
export function drawPresentedByRow(ctx: CanvasRenderingContext2D, badges: SponsorBadge[]): void {
  const list = badges.filter(Boolean);
  if (list.length === 0) return;

  const eyebrowW = trackedWidth(ctx, EYEBROW, EYEBROW_FONT, EYEBROW_TRACK);
  const plateWidths = list.map((b) => plateWidth(ctx, b));
  const platesW = plateWidths.reduce((a, b) => a + b, 0) + (list.length - 1) * PLATE_GAP;
  const total = eyebrowW + EYEBROW_GAP + platesW;

  let x = (W - total) / 2;

  drawText(ctx, EYEBROW, x, ROW_CY + 1, {
    font: EYEBROW_FONT,
    color: GOLD,
    baseline: "middle",
    letterSpacing: EYEBROW_TRACK,
  });
  x += eyebrowW + EYEBROW_GAP;

  list.forEach((badge, i) => {
    drawPlate(ctx, x, ROW_CY, badge);
    x += plateWidths[i] + PLATE_GAP;
  });
}

// ─── Card A (feature): big "PRESENTED BY" with VOTE NOW removed ────────────────
//
// The main sponsored card drops the CTA and goes sponsor-forward: the baked-in
// VOTE NOW button is wiped (the background is pure black there, so the fill is
// seamless) and the freed space carries a large header + big logo plates.

const VOTE_NOW_WIPE = { x: 380, y: 488, w: 440, h: 110 };

const FEAT_EYEBROW_CY = 470;
const FEAT_EYEBROW_FONT = "700 20px \"Author\", sans-serif";
const FEAT_EYEBROW_TRACK = 4;
const FEAT_ROW_CY = 538;

const FP_H = 74;
const FP_R = 16;
const FP_LOGO = 50;
const FP_PAD = 22;
const FP_GAP_INNER = 15;
const FP_GAP = 18;
const FP_NAME_FONT = "700 31px \"Author\", sans-serif";

function featPlateWidth(ctx: CanvasRenderingContext2D, badge: SponsorBadge): number {
  const nameW = measureText(ctx, badge.name.toUpperCase(), FP_NAME_FONT);
  return FP_PAD + FP_LOGO + FP_GAP_INNER + nameW + FP_PAD;
}

function drawFeatPlate(ctx: CanvasRenderingContext2D, x: number, cy: number, badge: SponsorBadge): number {
  const w = featPlateWidth(ctx, badge);
  const y = cy - FP_H / 2;

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 8;
  fillRoundedRect(ctx, x, y, w, FP_H, FP_R, "#FFFFFF");
  ctx.restore();

  drawLogoContain(ctx, badge.logo, x + FP_PAD, cy - FP_LOGO / 2, FP_LOGO);
  drawText(ctx, badge.name.toUpperCase(), x + FP_PAD + FP_LOGO + FP_GAP_INNER, cy + 1, {
    font: FP_NAME_FONT,
    color: "#171717",
    baseline: "middle",
    letterSpacing: 0.6,
  });

  return w;
}

/** Big gold "PRESENTED BY" header + large logo plates, centered at the given Ys. */
function drawBigSponsorRow(
  ctx: CanvasRenderingContext2D,
  list: SponsorBadge[],
  eyebrowCy: number,
  rowCy: number
): void {
  const eyebrowW = trackedWidth(ctx, EYEBROW, FEAT_EYEBROW_FONT, FEAT_EYEBROW_TRACK);
  drawText(ctx, EYEBROW, W / 2 - eyebrowW / 2, eyebrowCy, {
    font: FEAT_EYEBROW_FONT,
    color: GOLD,
    baseline: "middle",
    letterSpacing: FEAT_EYEBROW_TRACK,
  });

  const widths = list.map((b) => featPlateWidth(ctx, b));
  const totalW = widths.reduce((a, b) => a + b, 0) + (list.length - 1) * FP_GAP;
  let x = (W - totalW) / 2;
  list.forEach((b, i) => {
    drawFeatPlate(ctx, x, rowCy, b);
    x += widths[i] + FP_GAP;
  });
}

/** Two gold chevrons (the "»" between avatar and podcast) — pair centered at centerX. */
function drawChevrons(ctx: CanvasRenderingContext2D, centerX: number, cy: number, color: string): void {
  const hw = 13; // half-width of each chevron
  const hh = 20; // half-height
  const gap = 30; // center-to-center between the two chevrons
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 11;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (let i = 0; i < 2; i++) {
    const cx = centerX - gap / 2 + i * gap;
    ctx.beginPath();
    ctx.moveTo(cx - hw, cy - hh);
    ctx.lineTo(cx + hw, cy);
    ctx.lineTo(cx - hw, cy + hh);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Overlay variant (kept for reference): big "Presented by" in the lower band
 * with the baked VOTE NOW button wiped. Superseded by drawPresentedByTopCard.
 */
export function drawPresentedByFeature(ctx: CanvasRenderingContext2D, badges: SponsorBadge[]): void {
  const list = badges.filter(Boolean);
  if (list.length === 0) return;
  ctx.save();
  ctx.fillStyle = "#000000";
  ctx.fillRect(VOTE_NOW_WIPE.x, VOTE_NOW_WIPE.y, VOTE_NOW_WIPE.w, VOTE_NOW_WIPE.h);
  ctx.restore();
  drawBigSponsorRow(ctx, list, FEAT_EYEBROW_CY, FEAT_ROW_CY);
}

// ─── Card A (top): sponsors pinned to the top, avatar/podcast shifted down ────
//
// Rendered on a controlled background (the baked glows/orbit/chevrons are tied
// to the center, so we redraw them at the lower avatar/podcast positions).

const TOP_EYEBROW_CY = 52;
const TOP_ROW_CY = 118;
const TOP_TITLE_Y = 146;

const TC_AV_CX = 398;
const TC_AV_CY = 422;
const TC_AV_R = 116;
const TC_POD_W = 212;
const TC_POD_H = 212;
const TC_POD_X = 702;
const TC_POD_Y = TC_AV_CY - TC_POD_H / 2;
const TC_POD_CX = TC_POD_X + TC_POD_W / 2;

const ORBIT_CX = TC_AV_CX - 90;
const ORBIT_R = 250;

// ─── "Presented by" premium panel (matches NominationPresentedByStrip) ────────
// Gold gradient ring → dark panel; crown + gradient label left, white plates right.

const PANEL_X0 = 80;
const PANEL_X1 = 1120;
const PANEL_Y0 = 40;
const PANEL_H = 80;
const PANEL_RING = 2;
const PANEL_CORNER = 22;
const PANEL_PAD = 28;

// component-style white logo plate (rounded-lg bg-white, ring-1, h-9-ish)
const CP_PAD = 14;
const CP_LOGO = 24;
const CP_GAP = 8;
const CP_H = 46;
const CP_R = 9;
const CP_PLATE_GAP = 10;
const CP_NAME_FONT = "700 17px \"Author\", sans-serif";

function cpWidth(ctx: CanvasRenderingContext2D, badge: SponsorBadge): number {
  return CP_PAD + CP_LOGO + CP_GAP + measureText(ctx, badge.name.toUpperCase(), CP_NAME_FONT) + CP_PAD;
}

function drawCpPlate(ctx: CanvasRenderingContext2D, x: number, cy: number, badge: SponsorBadge): number {
  const w = cpWidth(ctx, badge);
  const y = cy - CP_H / 2;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  fillRoundedRect(ctx, x, y, w, CP_H, CP_R, "#FFFFFF");
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = "rgba(0,0,0,0.10)";
  ctx.lineWidth = 1;
  roundedRectPath(ctx, x + 0.5, y + 0.5, w - 1, CP_H - 1, CP_R);
  ctx.stroke();
  ctx.restore();
  drawLogoContain(ctx, badge.logo, x + CP_PAD, cy - CP_LOGO / 2, CP_LOGO);
  drawText(ctx, badge.name.toUpperCase(), x + CP_PAD + CP_LOGO + CP_GAP, cy + 1, {
    font: CP_NAME_FONT,
    color: "#171717",
    baseline: "middle",
    letterSpacing: 0.6,
  });
  return w;
}

/** A small filled three-peak crown (stand-in for lucide Crown). */
function drawCrown(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number, color: string): void {
  const x = cx - w / 2;
  const y = cy - h / 2;
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + h * 0.2);
  ctx.lineTo(x + w * 0.3, y + h * 0.62);
  ctx.lineTo(x + w * 0.5, y);
  ctx.lineTo(x + w * 0.7, y + h * 0.62);
  ctx.lineTo(x + w, y + h * 0.2);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Gold gradient ring + dark panel, crown + "PRESENTED BY" left, white plates right. */
function drawPresentedByPanel(ctx: CanvasRenderingContext2D, list: SponsorBadge[]): void {
  const cy = PANEL_Y0 + PANEL_H / 2;
  const panelW = PANEL_X1 - PANEL_X0;

  // gold gradient ring (bg-gradient-to-r)
  const ring = ctx.createLinearGradient(PANEL_X0, 0, PANEL_X1, 0);
  ring.addColorStop(0, GOLD_RING_STOPS[0]);
  ring.addColorStop(0.5, GOLD_RING_STOPS[1]);
  ring.addColorStop(1, GOLD_RING_STOPS[2]);
  fillRoundedRect(ctx, PANEL_X0, PANEL_Y0, panelW, PANEL_H, PANEL_CORNER, ring);
  // dark panel inset
  fillRoundedRect(
    ctx,
    PANEL_X0 + PANEL_RING,
    PANEL_Y0 + PANEL_RING,
    panelW - PANEL_RING * 2,
    PANEL_H - PANEL_RING * 2,
    PANEL_CORNER - PANEL_RING,
    "#0b0b0d"
  );

  // left: crown + gradient "PRESENTED BY"
  const crownCx = PANEL_X0 + PANEL_PAD + 11;
  drawCrown(ctx, crownCx, cy, 22, 16, "#FFCC5F");
  const labelX = crownCx + 11 + 13;
  const label = "PRESENTED BY";
  const labelFont = "700 15px \"Author\", sans-serif";
  const track = 2.8;
  const lw = trackedWidth(ctx, label, labelFont, track);
  const lg = ctx.createLinearGradient(labelX, 0, labelX + lw, 0);
  lg.addColorStop(0, GOLD_RING_STOPS[0]);
  lg.addColorStop(0.5, GOLD_RING_STOPS[1]);
  lg.addColorStop(1, GOLD_RING_STOPS[2]);
  ctx.save();
  ctx.font = labelFont;
  ctx.fillStyle = lg;
  ctx.textBaseline = "middle";
  let lcx = labelX;
  for (const ch of label) {
    ctx.fillText(ch, lcx, cy + 1);
    lcx += ctx.measureText(ch).width + track;
  }
  ctx.restore();

  // right: white logo plates, right-aligned
  const widths = list.map((b) => cpWidth(ctx, b));
  const totalW = widths.reduce((a, b) => a + b, 0) + (list.length - 1) * CP_PLATE_GAP;
  let px = PANEL_X1 - PANEL_PAD - totalW;
  list.forEach((b, i) => {
    drawCpPlate(ctx, px, cy, b);
    px += widths[i] + CP_PLATE_GAP;
  });
}

/**
 * Sponsor-forward main card: "PRESENTED BY" + big logos at the top, the
 * "Get {guest} on {podcast}" title beneath, and the avatar/podcast (with their
 * gold/purple glows, orbit and chevrons) shifted down. No VOTE NOW button.
 */
export function drawPresentedByTopCard(
  ctx: CanvasRenderingContext2D,
  data: { guestName: string; podcastName: string },
  images: {
    guest: HTMLImageElement | null;
    podcast: HTMLImageElement | null;
    logo?: HTMLImageElement | null;
  },
  badges: SponsorBadge[]
): void {
  const list = badges.filter(Boolean);
  if (list.length === 0) return;

  // base
  ctx.save();
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  // glows behind the (shifted-down) avatar + artwork
  drawEllipticalGradient(ctx, TC_AV_CX, TC_AV_CY, 205, 178, [
    [0, "rgba(255,193,84,0.50)"],
    [0.5, "rgba(255,193,84,0.14)"],
    [1, "rgba(0,0,0,0)"],
  ]);
  drawEllipticalGradient(ctx, TC_POD_CX, TC_AV_CY, 188, 178, [
    [0, "rgba(124,58,237,0.52)"],
    [0.5, "rgba(124,58,237,0.16)"],
    [1, "rgba(0,0,0,0)"],
  ]);

  // faint orbit ring + sparkle
  ctx.save();
  ctx.strokeStyle = "rgba(224,201,149,0.22)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(ORBIT_CX, TC_AV_CY, ORBIT_R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,240,205,0.9)";
  ctx.beginPath();
  ctx.arc(ORBIT_CX - ORBIT_R, TC_AV_CY, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // avatar + podcast (shifted down)
  drawGuestAvatar(ctx, images.guest, TC_AV_CX, TC_AV_CY, TC_AV_R);
  drawPodcastArtwork(ctx, images.podcast, TC_POD_X, TC_POD_Y, TC_POD_W, TC_POD_H, 16);

  // chevrons between them
  drawChevrons(ctx, (TC_AV_CX + TC_AV_R + TC_POD_X) / 2, TC_AV_CY, GOLD_MID);

  // "Get {guest} on {podcast}" beneath the sponsor panel — original default title size
  drawGuestTitleAt(ctx, data.guestName, data.podcastName, TOP_TITLE_Y);

  // "Presented by" premium panel pinned to the top
  drawPresentedByPanel(ctx, list);

  // dLogos wordmark, bottom-right
  const logo = images.logo;
  if (logo) {
    const lw = (logo as AnyImage).naturalWidth || logo.width;
    const lh = (logo as AnyImage).naturalHeight || logo.height;
    if (lw && lh) {
      const dh = 22;
      const dw = (lw / lh) * dh;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.drawImage(logo as unknown as CanvasImageSource, W - 34 - dw, H - 32 - dh, dw, dh);
      ctx.restore();
    }
  }
}

// ─── Cards B/C/D: sponsor-LED "is backing this conversation" card ──────────────

const CARD_CX = W / 2;
const LOGO_CHIP_CY = 60;
const LOGO_CHIP = 72;
const LOGO_CHIP_R = 17;
const LOGO_CHIP_LOGO = 42;

const HEAD_Y = 132;
const HEAD_MAX_SIZE = 46;
const HEAD_MAX_W = 1080;
const HEAD_TAIL = " is backing this conversation";

const SUB_Y = 174;
const SUB_FONT = "500 25px \"Author\", sans-serif";
const SUB_MAX_W = 1000;
const SUB_COLOR = "rgba(255,255,255,0.68)";

/** Centered company logo in a white chip with a brand-color ring + glow. */
function drawTopLogo(ctx: CanvasRenderingContext2D, badge: SponsorBadge): void {
  const accent = badge.textColor || GOLD;
  const x = CARD_CX - LOGO_CHIP / 2;
  const y = LOGO_CHIP_CY - LOGO_CHIP / 2;

  ctx.save();
  ctx.shadowColor = hexToRgba(accent, 0.55);
  ctx.shadowBlur = 30;
  fillRoundedRect(ctx, x, y, LOGO_CHIP, LOGO_CHIP, LOGO_CHIP_R, "#FFFFFF");
  ctx.restore();

  // brand ring
  ctx.save();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  roundedRectPath(ctx, x + 1.5, y + 1.5, LOGO_CHIP - 3, LOGO_CHIP - 3, LOGO_CHIP_R - 1);
  ctx.stroke();
  ctx.restore();

  drawLogoContain(ctx, badge.logo, CARD_CX - LOGO_CHIP_LOGO / 2, LOGO_CHIP_CY - LOGO_CHIP_LOGO / 2, LOGO_CHIP_LOGO);
}

/** "{Company} is backing this conversation" — company name in brand accent. */
function drawBackingHeadline(ctx: CanvasRenderingContext2D, name: string, accent: string): void {
  let size = HEAD_MAX_SIZE;
  let font = `700 ${size}px "Author", sans-serif`;
  let nameW = measureText(ctx, name, font);
  let tailW = measureText(ctx, HEAD_TAIL, font);

  // shrink to one line if needed
  if (nameW + tailW > HEAD_MAX_W) {
    size = Math.floor(size * (HEAD_MAX_W / (nameW + tailW)));
    font = `700 ${size}px "Author", sans-serif`;
    nameW = measureText(ctx, name, font);
    tailW = measureText(ctx, HEAD_TAIL, font);
  }

  const startX = CARD_CX - (nameW + tailW) / 2;
  drawText(ctx, name, startX, HEAD_Y, { font, color: accent, baseline: "middle" });
  drawText(ctx, HEAD_TAIL, startX + nameW, HEAD_Y, { font, color: "#FFFFFF", baseline: "middle" });
}

/**
 * Sponsor-led bespoke card: background + top company logo + brand headline +
 * "Get {guest} on {podcast}" subtitle + the usual avatar/artwork.
 */
export function drawSponsorBackingCard(
  ctx: CanvasRenderingContext2D,
  data: { guestName: string; podcastName: string },
  images: { background: HTMLImageElement | null; guest: HTMLImageElement | null; podcast: HTMLImageElement | null },
  badge: SponsorBadge
): void {
  drawCardBackground(ctx, images.background);

  drawTopLogo(ctx, badge);
  drawBackingHeadline(ctx, badge.name, badge.textColor || GOLD);

  drawText(ctx, `Get ${data.guestName} on ${data.podcastName}`, CARD_CX, SUB_Y, {
    font: SUB_FONT,
    color: SUB_COLOR,
    align: "center",
    baseline: "middle",
    maxWidth: SUB_MAX_W,
  });

  drawGuestAvatar(ctx, images.guest);
  drawPodcastArtwork(ctx, images.podcast);
}
