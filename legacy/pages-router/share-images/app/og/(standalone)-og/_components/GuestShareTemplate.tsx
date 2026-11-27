/* eslint-disable @next/next/no-img-element -- chromedp-safe plain <img> with absolute (proxied) URLs; the output must match the Pages copy pixel for pixel, which eslint.config.mjs allowlists for the same reason. */
/**
 * GuestShareTemplate — OG image template for guest nomination shares.
 *
 * App Router copy of `components/share/templates/GuestShareTemplate.tsx`
 * (app-router-migration.md §2c), rendered by `/og`. Same markup: the screenshot
 * service's output must stay pixel-identical, so change both copies together
 * until the Pages one retires.
 *
 * 4 tones, each a significantly different visual treatment:
 *   casual     — cinematic split: full-height speaker + podcast image fading from edges
 *   thoughtful — editorial magazine: reversed layout, typographic left panel
 *   rally      — movement poster: vote count as hero, collective energy
 *   hype       — event/fight card: full-bleed drama, urgent typography
 *
 * RULES — keep this chromedp-safe:
 *   - Fixed 1200×630 root. All dimensions in px.
 *   - No hooks, no data fetching, no router dependency.
 *   - Use <img> with absolute URLs (Supabase Storage / proxied).
 *   - Tailwind classes are fine — chromedp renders the full page with CSS.
 */

import React from "react";
import { SHARE_TONES, DEFAULT_TONE } from "@/lib/share-templates/config";
import type { ShareToneId } from "@/lib/share-templates/types";

// ─── Design Tokens ───────────────────────────────────────────────────────────

const CANVAS_W = 1200;
const CANVAS_H = 630;

const GOLD_GRADIENT = "linear-gradient(135deg, #947845, #FFCC5F, #E0C895)";
const GOLD_MID = "#FFCC5F";
const VIOLET = "#826BFF";

// ─── dLogos Inline Mark ───────────────────────────────────────────────────────
// Simplified from /public/images/logo_only.svg — chromedp-safe inline asset.

function DLogosmark({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 462 462"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ flexShrink: 0 }}
    >
      <rect width="462" height="462" rx="231" fill="#110B31" />
      <circle
        cx="231"
        cy="231"
        r="227.5"
        stroke="url(#dlg_gold_ring)"
        strokeWidth="7"
      />
      <path
        d="M288.044 87.9523C288.044 187.989 288.044 237.882 288.044 313.496H256.713V302.408C249.686 310.603 238.258 315.821 227.341 315.821C199.269 315.821 175.615 293.606 175.615 257.959C175.615 221.795 198.489 197.514 233.839 197.514C241.897 197.514 250.474 199.063 256.713 201.647V89.2438L288.044 87.9523Z"
        fill="url(#dlg_gold_d)"
      />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M231 364.012C304.92 364.012 364.843 304.461 364.843 231C364.843 157.539 304.92 97.988 231 97.988C157.08 97.988 97.1566 157.539 97.1566 231C97.1566 304.461 157.08 364.012 231 364.012ZM231 391C319.918 391 392 319.366 392 231C392 142.634 319.918 71 231 71C142.082 71 70 142.634 70 231C70 319.366 142.082 391 231 391Z"
        fill="url(#dlg_gold_ring2)"
      />
      <defs>
        <linearGradient
          id="dlg_gold_ring"
          x1="423"
          y1="67"
          x2="173"
          y2="434"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#E0BF73" />
          <stop offset="0.48" stopColor="#FEF4A9" />
          <stop offset="1" stopColor="#CEA55E" />
        </linearGradient>
        <linearGradient
          id="dlg_gold_d"
          x1="131"
          y1="432"
          x2="337"
          y2="69"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#856022" />
          <stop offset="0.35" stopColor="#AD7D2E" />
          <stop offset="0.56" stopColor="#FFEEC2" />
          <stop offset="0.78" stopColor="#FFF2C5" />
          <stop offset="0.99" stopColor="#C29453" />
        </linearGradient>
        <linearGradient
          id="dlg_gold_ring2"
          x1="131"
          y1="432"
          x2="337"
          y2="69"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#856022" />
          <stop offset="0.35" stopColor="#AD7D2E" />
          <stop offset="0.56" stopColor="#FFEEC2" />
          <stop offset="0.78" stopColor="#FFF2C5" />
          <stop offset="0.99" stopColor="#C29453" />
        </linearGradient>
      </defs>
    </svg>
  );
}

// ─── Branding Lockup — used in all variants ───────────────────────────────────

function DLogosLockup({ opacity = 0.55 }: { opacity?: number }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 9,
        opacity,
      }}
    >
      <DLogosmark size={24} />
      <span
        className="font-author"
        style={{
          fontSize: 15,
          fontFamily: "Author, sans-serif",
          fontWeight: 600,
          color: "#fff",
          letterSpacing: "0.06em",
        }}
      >
        dLogos
      </span>
    </div>
  );
}

// ─── Props ───────────────────────────────────────────────────────────────────

export interface GuestShareTemplateProps {
  guestName: string;
  podcastName: string;
  voteCount: number;
  guestImageUrl?: string;
  podcastImageUrl?: string;
  toneId?: ShareToneId;
  customText?: string;
}

// ─── Tone: CASUAL ─────────────────────────────────────────────────────────────
// Cinematic split — full-height speaker left, podcast image right, text in center.
// Approachable, fan-friendly, community-powered.

function CasualTemplate({
  guestName,
  podcastName,
  voteCount,
  guestImageUrl,
  podcastImageUrl,
  customText,
}: GuestShareTemplateProps) {
  const accent = "#3B82F6";

  return (
    <div
      style={{
        position: "relative",
        width: CANVAS_W,
        height: CANVAS_H,
        overflow: "hidden",
        background: "#060A14",
        fontFamily: "DM Sans, sans-serif",
      }}
    >
      {/* ── Speaker — full height, left edge, fade right ── */}
      {guestImageUrl && (
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: 580,
            height: CANVAS_H,
            overflow: "hidden",
          }}
        >
          <img
            src={guestImageUrl}
            alt=""
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "top center",
              maskImage:
                "linear-gradient(to right, black 0%, black 55%, rgba(0,0,0,0.45) 72%, transparent 94%)",
              WebkitMaskImage:
                "linear-gradient(to right, black 0%, black 55%, rgba(0,0,0,0.45) 72%, transparent 94%)",
            }}
          />
        </div>
      )}

      {/* ── Podcast image — full height, right edge, fade left ── */}
      {podcastImageUrl && (
        <div
          style={{
            position: "absolute",
            right: 0,
            top: 0,
            width: 560,
            height: CANVAS_H,
            overflow: "hidden",
          }}
        >
          <img
            src={podcastImageUrl}
            alt=""
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center",
              filter: "brightness(0.6) saturate(1.2)",
              maskImage:
                "linear-gradient(to left, black 0%, black 52%, rgba(0,0,0,0.40) 70%, transparent 93%)",
              WebkitMaskImage:
                "linear-gradient(to left, black 0%, black 52%, rgba(0,0,0,0.40) 70%, transparent 93%)",
            }}
          />
        </div>
      )}

      {/* ── Center atmospheric vignette ── */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(ellipse 48% 85% at 50% 52%, rgba(6,10,20,0.95) 0%, rgba(6,10,20,0.75) 50%, rgba(6,10,20,0.15) 82%, transparent 100%)",
        }}
      />

      {/* ── Accent top bar ── */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 3,
          background: `linear-gradient(to right, transparent 0%, ${accent} 30%, ${accent} 70%, transparent 100%)`,
        }}
      />

      {/* ── Bottom glow ── */}
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: 160,
          background:
            "linear-gradient(to top, rgba(6,10,20,0.9) 0%, transparent 100%)",
        }}
      />

      {/* ── Main content — centered column ── */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 0,
          paddingBottom: 20,
        }}
      >
        {/* Brand lockup */}
        <DLogosLockup opacity={0.5} />

        {/* Divider */}
        <div
          style={{
            width: 1,
            height: 28,
            background:
              "linear-gradient(to bottom, transparent, rgba(255,255,255,0.18), transparent)",
            margin: "16px 0",
          }}
        />

        {/* Headline */}
        <div
          style={{
            textAlign: "center",
            maxWidth: 700,
            padding: "0 24px",
          }}
        >
          <p
            style={{
              color: "rgba(255,255,255,0.42)",
              fontSize: 18,
              fontWeight: 400,
              margin: "0 0 4px",
              letterSpacing: "0.04em",
              textTransform: "uppercase",
            }}
          >
            Get
          </p>
          <h1
            className="font-author"
            style={{
              fontSize: 76,
              fontWeight: 700,
              color: "#fff",
              lineHeight: 1.0,
              margin: "0 0 8px",
              fontFamily: "Author, sans-serif",
              textShadow: "0 2px 24px rgba(0,0,0,0.9)",
              letterSpacing: "-0.01em",
            }}
          >
            {guestName}
          </h1>
          <p
            style={{
              color: "rgba(255,255,255,0.42)",
              fontSize: 18,
              fontWeight: 400,
              margin: "0 0 6px",
              letterSpacing: "0.04em",
              textTransform: "uppercase",
            }}
          >
            on
          </p>
          <h2
            className="font-author"
            style={{
              fontSize: 34,
              fontWeight: 600,
              color: "rgba(255,255,255,0.88)",
              lineHeight: 1.2,
              margin: 0,
              fontFamily: "Author, sans-serif",
              letterSpacing: "0.01em",
            }}
          >
            {podcastName}
          </h2>
        </div>

        {/* Vote count */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 7,
            margin: "22px 0 18px",
          }}
        >
          <span
            style={{
              display: "inline-block",
              width: 6,
              height: 6,
              borderRadius: "50%",
              background: accent,
              boxShadow: `0 0 8px ${accent}`,
              flexShrink: 0,
            }}
          />
          <span
            style={{
              color: GOLD_MID,
              fontSize: 14,
              fontWeight: 600,
              letterSpacing: "0.02em",
            }}
          >
            {voteCount.toLocaleString()} fans want this conversation
          </span>
        </div>

        {/* CTA */}
        <div
          style={{
            background: `linear-gradient(135deg, ${accent} 0%, #1D4ED8 100%)`,
            borderRadius: 10,
            padding: "13px 30px",
            fontSize: 16,
            fontWeight: 700,
            color: "#fff",
            letterSpacing: "0.02em",
            boxShadow: "0 4px 24px rgba(59,130,246,0.45)",
          }}
        >
          Vote to Make This Happen
        </div>
      </div>

      {/* Custom text */}
      {customText && (
        <div
          style={{
            position: "absolute",
            bottom: 44,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              background: "rgba(0,0,0,0.5)",
              borderRadius: 6,
              padding: "3px 12px",
              maxWidth: 900,
            }}
          >
            <span
              style={{
                color: "#fff",
                fontSize: 13,
                display: "block",
                textAlign: "center",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {customText}
            </span>
          </div>
        </div>
      )}

      {/* Bottom-right branding */}
      <div
        style={{
          position: "absolute",
          bottom: 20,
          right: 28,
          display: "flex",
          alignItems: "center",
          gap: 5,
        }}
      >
        <span
          style={{ color: "rgba(255,255,255,0.22)", fontSize: 11 }}
        >
          Shape the conversation · dLogos
        </span>
      </div>
    </div>
  );
}

// ─── Tone: THOUGHTFUL ─────────────────────────────────────────────────────────
// Editorial magazine — speaker on right, typographic left panel, reversed layout.
// Refined, intellectual, NYT/magazine energy.

function ThoughtfulTemplate({
  guestName,
  podcastName,
  voteCount,
  guestImageUrl,
  podcastImageUrl,
  customText,
}: GuestShareTemplateProps) {
  const accent = "#8B5CF6";

  return (
    <div
      style={{
        position: "relative",
        width: CANVAS_W,
        height: CANVAS_H,
        overflow: "hidden",
        background: "#0D0A1C",
        fontFamily: "DM Sans, sans-serif",
      }}
    >
      {/* ── Deep purple atmospheric background ── */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(135deg, #0D0A1C 0%, #150E2E 55%, #1A1035 100%)",
        }}
      />

      {/* ── Subtle radial glow top-right ── */}
      <div
        style={{
          position: "absolute",
          top: -80,
          right: -80,
          width: 560,
          height: 480,
          borderRadius: "50%",
          background:
            "radial-gradient(ellipse, rgba(139,92,246,0.14) 0%, transparent 68%)",
        }}
      />

      {/* ── Speaker photo — RIGHT side, full height ── */}
      {guestImageUrl && (
        <div
          style={{
            position: "absolute",
            right: 0,
            top: 0,
            width: 520,
            height: CANVAS_H,
            overflow: "hidden",
          }}
        >
          <img
            src={guestImageUrl}
            alt=""
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "top center",
              filter: "brightness(0.72) saturate(0.9)",
              maskImage:
                "linear-gradient(to right, transparent 0%, rgba(0,0,0,0.55) 18%, black 42%, black 100%)",
              WebkitMaskImage:
                "linear-gradient(to right, transparent 0%, rgba(0,0,0,0.55) 18%, black 42%, black 100%)",
            }}
          />
          {/* Right-edge vignette */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(to left, rgba(13,10,28,0.65) 0%, transparent 40%)",
            }}
          />
        </div>
      )}

      {/* ── Podcast artwork — small, top of left panel ── */}
      {podcastImageUrl && (
        <div
          style={{
            position: "absolute",
            top: 44,
            left: 56,
            width: 72,
            height: 72,
            borderRadius: 12,
            background: `linear-gradient(135deg, #a78bfa, ${VIOLET}, #6d28d9)`,
            padding: 2,
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: "100%",
              height: "100%",
              borderRadius: 10,
              overflow: "hidden",
              background: "#0D0A1C",
            }}
          >
            <img
              src={podcastImageUrl}
              alt=""
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                borderRadius: 10,
              }}
            />
          </div>
        </div>
      )}

      {/* ── Left text panel ── */}
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: 660,
          height: CANVAS_H,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 56px 0 56px",
        }}
      >
        {/* Spacer to push content below podcast artwork */}
        <div style={{ height: 40 }} />

        {/* Section label */}
        <p
          style={{
            fontSize: 11,
            fontWeight: 600,
            color: "rgba(139,92,246,0.8)",
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            margin: "0 0 20px",
          }}
        >
          The conversation that needs to happen
        </p>

        {/* Guest name + "on" + podcast */}
        <div style={{ marginBottom: 18 }}>
          <h1
            className="font-author"
            style={{
              fontSize: 68,
              fontWeight: 700,
              color: "#fff",
              lineHeight: 1.0,
              margin: "0 0 8px",
              fontFamily: "Author, sans-serif",
              letterSpacing: "-0.02em",
            }}
          >
            {guestName}
          </h1>
          <div
            style={{ display: "flex", alignItems: "center", gap: 12 }}
          >
            <div
              style={{
                width: 32,
                height: 1,
                background:
                  "linear-gradient(to right, rgba(255,255,255,0.35), transparent)",
              }}
            />
            <span
              style={{
                fontSize: 16,
                color: "rgba(255,255,255,0.45)",
                fontWeight: 400,
                letterSpacing: "0.06em",
              }}
            >
              on
            </span>
          </div>
          <h2
            className="font-author"
            style={{
              fontSize: 30,
              fontWeight: 600,
              color: "rgba(255,255,255,0.82)",
              lineHeight: 1.2,
              margin: "6px 0 0",
              fontFamily: "Author, sans-serif",
            }}
          >
            {podcastName}
          </h2>
        </div>

        {/* Horizontal rule */}
        <div
          style={{
            width: "100%",
            height: 1,
            background:
              "linear-gradient(to right, rgba(255,255,255,0.12), transparent)",
            margin: "0 0 20px",
          }}
        />

        {/* Vote message */}
        <p
          style={{
            fontSize: 14,
            color: "rgba(255,255,255,0.45)",
            margin: "0 0 28px",
            lineHeight: 1.5,
          }}
        >
          {voteCount.toLocaleString()} thoughtful voices are asking for this.
        </p>

        {/* CTA */}
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              background: "rgba(139,92,246,0.15)",
              border: "1px solid rgba(139,92,246,0.35)",
              borderRadius: 8,
              padding: "11px 24px",
              fontSize: 14,
              fontWeight: 600,
              color: "rgba(255,255,255,0.85)",
              letterSpacing: "0.03em",
            }}
          >
            Add Your Voice
            <span style={{ color: accent, fontSize: 16 }}>→</span>
          </div>

          {/* Brand lockup — bottom left alongside CTA */}
          <DLogosLockup opacity={0.38} />
        </div>

        {customText && (
          <p
            style={{
              fontSize: 12,
              color: "rgba(255,255,255,0.35)",
              margin: "14px 0 0",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {customText}
          </p>
        )}
      </div>

      {/* ── Accent left bar ── */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          bottom: 0,
          width: 3,
          background: `linear-gradient(to bottom, transparent, ${accent}, transparent)`,
        }}
      />
    </div>
  );
}

// ─── Tone: RALLY ──────────────────────────────────────────────────────────────
// Movement poster — fan count as hero element, collective action energy.
// Both speaker + podcast visible at edges, momentum in the center.

function RallyTemplate({
  guestName,
  podcastName,
  voteCount,
  guestImageUrl,
  podcastImageUrl,
  customText,
}: GuestShareTemplateProps) {
  const accent = "#F59E0B";
  const accentDark = "#D97706";

  return (
    <div
      style={{
        position: "relative",
        width: CANVAS_W,
        height: CANVAS_H,
        overflow: "hidden",
        background: "#090704",
        fontFamily: "DM Sans, sans-serif",
      }}
    >
      {/* ── Warm atmospheric base ── */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(ellipse 80% 70% at 50% 20%, rgba(245,158,11,0.07) 0%, transparent 65%)",
        }}
      />

      {/* ── Speaker — left, full height, fading right ── */}
      {guestImageUrl && (
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: 500,
            height: CANVAS_H,
            overflow: "hidden",
          }}
        >
          <img
            src={guestImageUrl}
            alt=""
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "top center",
              filter: "brightness(0.55) saturate(0.85)",
              maskImage:
                "linear-gradient(to right, black 0%, black 48%, rgba(0,0,0,0.35) 68%, transparent 92%)",
              WebkitMaskImage:
                "linear-gradient(to right, black 0%, black 48%, rgba(0,0,0,0.35) 68%, transparent 92%)",
            }}
          />
        </div>
      )}

      {/* ── Podcast image — right, full height, fading left ── */}
      {podcastImageUrl && (
        <div
          style={{
            position: "absolute",
            right: 0,
            top: 0,
            width: 500,
            height: CANVAS_H,
            overflow: "hidden",
          }}
        >
          <img
            src={podcastImageUrl}
            alt=""
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center",
              filter: "brightness(0.45) saturate(0.8)",
              maskImage:
                "linear-gradient(to left, black 0%, black 48%, rgba(0,0,0,0.35) 68%, transparent 92%)",
              WebkitMaskImage:
                "linear-gradient(to left, black 0%, black 48%, rgba(0,0,0,0.35) 68%, transparent 92%)",
            }}
          />
        </div>
      )}

      {/* ── Center dark zone for text ── */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(ellipse 42% 90% at 50% 50%, rgba(9,7,4,0.97) 0%, rgba(9,7,4,0.82) 55%, transparent 80%)",
        }}
      />

      {/* ── Diagonal decorative lines — energy effect ── */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: "50%",
          transform: "translateX(-50%)",
          width: 480,
          height: CANVAS_H,
          opacity: 0.06,
          overflow: "hidden",
        }}
      >
        {[-60, -20, 20, 60, 100, 140].map((x, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              top: -100,
              left: x,
              width: 1,
              height: CANVAS_H + 200,
              background: accent,
              transform: "rotate(-15deg)",
            }}
          />
        ))}
      </div>

      {/* ── Main content ── */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {/* Fan count — the hero number */}
        <p
          style={{
            fontSize: 13,
            fontWeight: 600,
            color: "rgba(245,158,11,0.7)",
            letterSpacing: "0.16em",
            textTransform: "uppercase",
            margin: "0 0 6px",
          }}
        >
          fans are demanding this
        </p>

        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            gap: 4,
            margin: "0 0 16px",
          }}
        >
          <span
            className="font-author"
            style={{
              fontSize: 108,
              fontWeight: 700,
              fontFamily: "Author, sans-serif",
              color: accent,
              lineHeight: 1,
              textShadow: "0 0 60px rgba(245,158,11,0.4)",
              letterSpacing: "-0.03em",
            }}
          >
            {voteCount.toLocaleString()}
          </span>
        </div>

        {/* Horizontal separator */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 16,
            margin: "0 0 20px",
            width: 460,
          }}
        >
          <div
            style={{
              flex: 1,
              height: 1,
              background: "linear-gradient(to right, transparent, rgba(245,158,11,0.4))",
            }}
          />
          <span
            style={{
              fontSize: 14,
              color: "rgba(255,255,255,0.3)",
              fontWeight: 500,
              letterSpacing: "0.1em",
            }}
          >
            ×
          </span>
          <div
            style={{
              flex: 1,
              height: 1,
              background: "linear-gradient(to left, transparent, rgba(245,158,11,0.4))",
            }}
          />
        </div>

        {/* Name × podcast */}
        <div style={{ textAlign: "center" }}>
          <span
            className="font-author"
            style={{
              fontSize: 36,
              fontWeight: 700,
              fontFamily: "Author, sans-serif",
              color: "#fff",
              letterSpacing: "-0.01em",
            }}
          >
            {guestName}
          </span>
          <span
            style={{
              fontSize: 24,
              color: "rgba(245,158,11,0.6)",
              margin: "0 10px",
            }}
          >
            ×
          </span>
          <span
            className="font-author"
            style={{
              fontSize: 28,
              fontWeight: 600,
              fontFamily: "Author, sans-serif",
              color: "rgba(255,255,255,0.72)",
              letterSpacing: "0.01em",
            }}
          >
            {podcastName}
          </span>
        </div>

        {/* CTA + brand */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 16,
            marginTop: 28,
          }}
        >
          <div
            style={{
              background: `linear-gradient(135deg, ${accent} 0%, ${accentDark} 100%)`,
              borderRadius: 8,
              padding: "12px 28px",
              fontSize: 15,
              fontWeight: 700,
              color: "#000",
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              boxShadow: "0 4px 28px rgba(245,158,11,0.45)",
            }}
          >
            Add Your Vote
          </div>
          <DLogosLockup opacity={0.4} />
        </div>

        {customText && (
          <p
            style={{
              fontSize: 12,
              color: "rgba(255,255,255,0.3)",
              marginTop: 16,
              maxWidth: 480,
              textAlign: "center",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {customText}
          </p>
        )}
      </div>

      {/* ── Accent bottom bar ── */}
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: 3,
          background: `linear-gradient(to right, transparent 0%, ${accent} 30%, ${accent} 70%, transparent 100%)`,
        }}
      />
    </div>
  );
}

// ─── Tone: HYPE ───────────────────────────────────────────────────────────────
// Event/fight card — full-bleed speaker drama, explosive typography, urgent.
// Near-black base with red neon accents, concert poster energy.

function HypeTemplate({
  guestName,
  podcastName,
  voteCount,
  guestImageUrl,
  podcastImageUrl,
  customText,
}: GuestShareTemplateProps) {
  const accent = "#EF4444";
  const accentGlow = "rgba(239,68,68,0.5)";

  return (
    <div
      style={{
        position: "relative",
        width: CANVAS_W,
        height: CANVAS_H,
        overflow: "hidden",
        background: "#030303",
        fontFamily: "DM Sans, sans-serif",
      }}
    >
      {/* ── Speaker — full height, LEFT side, full bleed ── */}
      {guestImageUrl && (
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: 620,
            height: CANVAS_H,
            overflow: "hidden",
          }}
        >
          <img
            src={guestImageUrl}
            alt=""
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "top center",
              filter: "brightness(0.80) contrast(1.15) saturate(0.85)",
              maskImage:
                "linear-gradient(to right, black 0%, black 50%, rgba(0,0,0,0.4) 70%, transparent 95%)",
              WebkitMaskImage:
                "linear-gradient(to right, black 0%, black 50%, rgba(0,0,0,0.4) 70%, transparent 95%)",
            }}
          />

          {/* Red glow behind speaker (head area) */}
          <div
            style={{
              position: "absolute",
              top: 30,
              left: "30%",
              width: 380,
              height: 260,
              borderRadius: "50%",
              background: `radial-gradient(ellipse, ${accentGlow} 0%, transparent 65%)`,
              mixBlendMode: "screen",
              opacity: 0.55,
            }}
          />
        </div>
      )}

      {/* ── Right side: podcast blurred atmospheric + sharp art ── */}
      {podcastImageUrl && (
        <>
          {/* Blurred atmospheric fill */}
          <div
            style={{
              position: "absolute",
              right: 0,
              top: 0,
              width: 520,
              height: CANVAS_H,
              overflow: "hidden",
            }}
          >
            <img
              src={podcastImageUrl}
              alt=""
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                filter: "blur(18px) brightness(0.22) saturate(0.7) contrast(1.1)",
                transform: "scale(1.1)",
                maskImage:
                  "linear-gradient(to left, black 0%, black 45%, rgba(0,0,0,0.3) 68%, transparent 92%)",
                WebkitMaskImage:
                  "linear-gradient(to left, black 0%, black 45%, rgba(0,0,0,0.3) 68%, transparent 92%)",
              }}
            />
          </div>

          {/* Sharp podcast artwork with red glow border */}
          <div
            style={{
              position: "absolute",
              right: 52,
              bottom: 54,
              width: 88,
              height: 88,
              borderRadius: 12,
              background: `linear-gradient(135deg, ${accent}, #991B1B)`,
              padding: 2,
              boxShadow: `0 0 28px ${accentGlow}`,
            }}
          >
            <div
              style={{
                width: "100%",
                height: "100%",
                borderRadius: 10,
                overflow: "hidden",
                background: "#030303",
              }}
            >
              <img
                src={podcastImageUrl}
                alt=""
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  borderRadius: 10,
                }}
              />
            </div>
          </div>
        </>
      )}

      {/* ── Angled red accent stripe — event poster decoration ── */}
      <div
        style={{
          position: "absolute",
          top: 0,
          right: 340,
          width: 3,
          height: CANVAS_H,
          background: `linear-gradient(to bottom, transparent 0%, ${accent} 25%, ${accent} 75%, transparent 100%)`,
          opacity: 0.55,
          transform: "skewX(-4deg)",
        }}
      />

      {/* ── Dramatic top vignette ── */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 80,
          background:
            "linear-gradient(to bottom, rgba(3,3,3,0.8) 0%, transparent 100%)",
        }}
      />

      {/* ── Bottom vignette ── */}
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: 100,
          background:
            "linear-gradient(to top, rgba(3,3,3,0.9) 0%, transparent 100%)",
        }}
      />

      {/* ── Right-side text content ── */}
      <div
        style={{
          position: "absolute",
          right: 0,
          top: 0,
          width: 530,
          height: CANVAS_H,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 52px 0 28px",
        }}
      >
        {/* Brand lockup */}
        <DLogosLockup opacity={0.45} />

        <div style={{ height: 28 }} />

        {/* Overline */}
        <p
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: accent,
            letterSpacing: "0.18em",
            textTransform: "uppercase",
            margin: "0 0 12px",
          }}
        >
          Make it happen
        </p>

        {/* Guest name — large, impactful */}
        <h1
          className="font-author"
          style={{
            fontSize: 72,
            fontWeight: 700,
            fontFamily: "Author, sans-serif",
            color: "#fff",
            lineHeight: 0.95,
            margin: "0 0 10px",
            letterSpacing: "-0.02em",
            textShadow: "0 0 40px rgba(239,68,68,0.2)",
          }}
        >
          {guestName}
        </h1>

        {/* Podcast line */}
        <div
          style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 24 }}
        >
          <div
            style={{
              width: 20,
              height: 2,
              background: accent,
              borderRadius: 1,
            }}
          />
          <span
            className="font-author"
            style={{
              fontSize: 22,
              fontWeight: 600,
              fontFamily: "Author, sans-serif",
              color: "rgba(255,255,255,0.65)",
            }}
          >
            on {podcastName}
          </span>
        </div>

        {/* Vote count */}
        <p
          style={{
            fontSize: 13,
            color: "rgba(255,255,255,0.4)",
            margin: "0 0 22px",
            letterSpacing: "0.02em",
          }}
        >
          {voteCount.toLocaleString()}{" "}
          <span style={{ color: "rgba(255,255,255,0.62)" }}>fan votes and counting</span>
        </p>

        {/* CTA */}
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            background: accent,
            borderRadius: 6,
            padding: "12px 24px",
            fontSize: 14,
            fontWeight: 700,
            color: "#fff",
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            boxShadow: `0 4px 32px ${accentGlow}`,
            alignSelf: "flex-start",
          }}
        >
          Vote Now
          <span style={{ fontSize: 16, lineHeight: 1 }}>→</span>
        </div>

        {customText && (
          <p
            style={{
              fontSize: 12,
              color: "rgba(255,255,255,0.3)",
              marginTop: 16,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {customText}
          </p>
        )}
      </div>

      {/* ── Accent top bar — red ── */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 3,
          background: `linear-gradient(to right, ${accent} 0%, ${accent} 45%, transparent 60%)`,
        }}
      />
    </div>
  );
}

// ─── Main Export ─────────────────────────────────────────────────────────────

export function GuestShareTemplate(props: GuestShareTemplateProps) {
  const toneId = props.toneId ?? DEFAULT_TONE;
  // Validate tone exists (defensive, toneId always comes from SHARE_TONES keys)
  const tone = SHARE_TONES[toneId] ?? SHARE_TONES[DEFAULT_TONE];

  switch (tone.toneId) {
    case "thoughtful":
      return <ThoughtfulTemplate {...props} />;
    case "rally":
      return <RallyTemplate {...props} />;
    case "hype":
      return <HypeTemplate {...props} />;
    case "casual":
    default:
      return <CasualTemplate {...props} />;
  }
}

export default GuestShareTemplate;
