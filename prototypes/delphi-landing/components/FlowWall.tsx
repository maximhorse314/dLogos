import { useMemo, useState } from "react";
import BlinkerArrow from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import s from "@/app/(app)/(home)/_components/landing/landing.module.css";
import type { Nominee } from "./data";
import { artThumb, img } from "./hooks";
import { diverseByShow, initialsOf, uniqueWallNominees } from "./logic";
import { useLandingData } from "./landingData";

/**
 * ?hero=wall — the hero's background as slow flowing columns of BIG paired
 * images, adapted from Brian's "Mirror Wall" mockup (Downloads/Mirror Wall
 * Standalone BRIAN.html): each tile is one real nomination as a split pair,
 * speaker photo | show artwork, in 280px columns that drift vertically on an
 * infinite loop (content doubled, translateY(-50%) wraps seamlessly),
 * alternating direction per column, ~100s a lap.
 *
 * His wall is the page (dark, clickable cards, copy inside); here it is a
 * BACKGROUND behind the centred headline, so the tiles carry no text, sit
 * behind a paper scrim, and take pointer-events: none + aria-hidden — the
 * copy and CTAs stay the only interactive surface. Same honesty rules as
 * everything else on this page: every pairing is a real nomination.
 */
const COLUMNS = 6;
const TILES_PER_COLUMN = 5;
/** Seconds per lap, varied per column so the field never beats in sync. */
const LAP_S = [104, 96, 112, 100, 118, 92];

function columnItems(pool: Nominee[], col: number): Nominee[] {
  // Offset per column so neighbours never show the same pairing at the same
  // height; the pool cycles when it runs out.
  return Array.from(
    { length: TILES_PER_COLUMN },
    (_, i) => pool[(col * TILES_PER_COLUMN + i) % pool.length]
  );
}

function Plate({ src, name, wide }: { src: string; name: string; wide?: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={s.flowPlate}>
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
      ) : (
        <span className={s.flowPlateFallback}>{initialsOf(name)}</span>
      )}
      {/* Brian's soft-light wash, in the page's own tones — it knits wildly
          different artwork into one temperature. */}
      <span className={wide ? `${s.flowWash} ${s.flowWashGold}` : s.flowWash} />
    </span>
  );
}

function Tile({ nominee: n, tall }: { nominee: Nominee; tall: boolean }) {
  return (
    <span className={tall ? `${s.flowTile} ${s.flowTileTall}` : s.flowTile}>
      <Plate src={n.imageUrl ? img(n.imageUrl) : ""} name={n.name} />
      <span className={s.flowSeam} />
      <Plate src={n.showImageUrl ? artThumb(n.showImageUrl, 440) : ""} name={n.showName} wide />
      {/* The house pair grammar riding the seam, bare: person » show. */}
      <span className={s.flowArrow}>
        <BlinkerArrow size="sm" tone="gold" />
      </span>
    </span>
  );
}

/** Mobile: three THIN horizontal stripes below the copy — vertical columns
 *  at phone width fought the headline (and lost). Directions alternate
 *  left, right, left; each row is the same doubled-track marquee, sideways. */
const STRIPE_ROWS = 3;
const STRIPE_LAP_S = [58, 66, 52];

function stripeItems(pool: Nominee[], row: number): Nominee[] {
  return Array.from({ length: 7 }, (_, i) => pool[(row * 7 + i) % pool.length]);
}

export function FlowWall() {
  const { nominees } = useLandingData();
  const pool = useMemo(
    () => diverseByShow(uniqueWallNominees(nominees, nominees.length), nominees.length),
    [nominees],
  );
  if (pool.length === 0) return null;
  return (
    <div className={s.flowWall} aria-hidden="true">
      {Array.from({ length: COLUMNS }, (_, col) => {
        const items = columnItems(pool, col);
        return (
          <div key={col} className={s.flowColWrap}>
            <div
              className={col % 2 === 0 ? `${s.flowTrack} ${s.flowUp}` : `${s.flowTrack} ${s.flowDown}`}
              style={{ "--flow-lap": `${LAP_S[col % LAP_S.length]}s` } as React.CSSProperties}
            >
              {/* Twice, so the -50% translate wraps without a seam. */}
              {[0, 1].map((half) => (
                <span key={half} className={s.flowHalf}>
                  {items.map((n, i) => (
                    <Tile key={`${n.handle}-${n.showSlug}-${i}`} nominee={n} tall={(col + i) % 3 === 0} />
                  ))}
                </span>
              ))}
            </div>
          </div>
        );
      })}
      <div className={s.flowStripes}>
        {Array.from({ length: STRIPE_ROWS }, (_, row) => {
          const items = stripeItems(pool, row);
          return (
            <div key={row} className={s.flowStripeRow}>
              <div
                className={
                  row % 2 === 0 ? `${s.flowStripeTrack} ${s.flowLeft}` : `${s.flowStripeTrack} ${s.flowRight}`
                }
                style={{ "--flow-lap": `${STRIPE_LAP_S[row]}s` } as React.CSSProperties}
              >
                {[0, 1].map((half) => (
                  <span key={half} className={s.flowStripeHalf}>
                    {items.map((n, i) => (
                      <Tile key={`${n.handle}-${n.showSlug}-${i}`} nominee={n} tall={false} />
                    ))}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {/* Paper vignette under the headline so the copy always wins. */}
      <div className={s.flowScrim} />
    </div>
  );
}
