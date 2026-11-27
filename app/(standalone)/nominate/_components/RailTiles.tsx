import s from "./nominate.module.css";
import { intoColumns } from "@/lib/nominate/logic";
import { Art } from "./Art";

/** One tile, as `SelectRail` receives it from `PairStage`. */
export interface RailTile {
  /** The URL identifier a pick writes: a profile slug, or a podcast slug. */
  key: string;
  name: string;
  meta: string | null;
  src: string;
  initials: string;
}

const COLUMNS = 2;
/** Seconds per lap, different per column so the two never beat in sync. */
const LAPS = [96, 112];
const LAPS_X = [58, 66];
/** Tiles per column on screen at load (a desktop rail shows about four): fetched first. */
const IN_VIEW_AT_LOAD = 4;
/** Below this a column is shorter than the rail and must not loop or drift. */
const LOOP_MIN = 4;

/** "Pick your favorites": opens onboarding at its favorites step (`PickerStage` handles the click). */
export const FAVORITES_CTA_LABEL = "Pick your favorites";

/**
 * The drifting tile columns — `SelectRail`'s body, server-rendered with the
 * same markup and classes. Tiles carry their pick as `data-pick-*` attributes;
 * `PickerStage` handles click and drag for all of them with one delegated
 * listener, so no tile hydrates. The Favorites tab's CTA (`data-favorites-cta`)
 * goes through the same listener: under the empty copy when the tab is empty,
 * and quieter under the tiles once it has some (`SelectRail`'s `favoritesCta`).
 */
export function RailTiles({
  side,
  items,
  searching,
  emptyCopy,
  favorites = false,
  favoritesCta = false,
  failed,
}: {
  side: "speaker" | "show";
  items: RailTile[];
  searching: boolean;
  emptyCopy: string;
  /** The Favorites tab is showing. */
  favorites?: boolean;
  /** Offer "Pick your favorites" there (signed in only: it opens onboarding). */
  favoritesCta?: boolean;
  /** The read failed: say so, rather than claim nothing matches. */
  failed: boolean;
}) {
  const isFace = side === "speaker";
  // Never on a search, and never with nothing for it to do (signed out).
  const showFavoritesCta = favorites && !searching && favoritesCta;
  if (items.length === 0) {
    const copy = failed
      ? `Couldn't load ${isFace ? "speakers" : "shows"}. Try again in a moment.`
      : searching
        ? "Nothing matches that on dLogos."
        : emptyCopy;
    return (
      <div className={s.railEmptyBlock}>
        <p className={s.railEmpty}>{copy}</p>
        {showFavoritesCta && !failed ? (
          <button type="button" className={s.railFavoritesCtaBtn} data-favorites-cta="">
            {FAVORITES_CTA_LABEL}
          </button>
        ) : null}
      </div>
    );
  }
  const columns = intoColumns(items, COLUMNS);
  return (
    <>
      <div
        className={[
          s.railCols,
          isFace ? "" : s.railColsRight,
          // Auto height on Favorites too, so the CTA below lands under the tiles.
          searching || favorites ? s.railColsList : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {columns.map((col, ci) => {
          if (col.length === 0) return null;
          const looped = col.length >= LOOP_MIN;
          const track = [s.railTrack];
          if (ci % 2 === 1) track.push(s.railTrackDown);
          if (searching || !looped) track.push(s.railTrackStill);
          return (
            <div key={ci} className={s.railCol}>
              <div
                className={track.join(" ")}
                style={
                  {
                    "--lap": `${LAPS[ci % LAPS.length]}s`,
                    "--lap-x": `${LAPS_X[ci % LAPS_X.length]}s`,
                  } as React.CSSProperties
                }
              >
                {/* Twice only while the rail drifts: a searched list that repeats
                    itself reads as duplicated data. A rail the fan scrolled drops
                    the copy in CSS (`.railBodyStill`, set by PickerStage). */}
                {(looped && !searching ? [0, 1] : [0]).map((half) => (
                  <div key={half} className={s.railHalf} aria-hidden={half === 1 ? true : undefined}>
                    {col.map((item, i) => (
                      <button
                        key={`${item.key}-${half}`}
                        type="button"
                        className={s.tile}
                        tabIndex={half === 1 ? -1 : undefined}
                        draggable
                        data-pick={item.key}
                        data-pick-name={item.name}
                        data-pick-src={item.src}
                        data-pick-initials={item.initials}
                        aria-label={`Pick ${item.name}`}
                      >
                        <span data-art="" className={`${s.tileArt} ${isFace ? s.tileFace : s.tilePlate}`}>
                          {/* A column's first tiles are in view at load, and one of them is the page's LCP. */}
                          <Art src={item.src} name={item.initials} size={192} eager high={half === 0 && i < IN_VIEW_AT_LOAD} />
                          <span className={isFace ? s.tileWash : `${s.tileWash} ${s.tileWashGold}`} aria-hidden="true" />
                        </span>
                        <span className={s.tileName}>{item.name}</span>
                        {item.meta ? <span className={s.tileMeta}>{item.meta}</span> : null}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {showFavoritesCta ? (
        <button type="button" className={s.railFavoritesCtaBtnQuiet} data-favorites-cta="">
          {FAVORITES_CTA_LABEL}
        </button>
      ) : null}
    </>
  );
}
