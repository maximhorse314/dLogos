import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { Pause, Play, Search, Shuffle } from "lucide-react";

import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { Button } from "@/components/ui/atoms/button/Button";
import { SiteFooter } from "@/components/footer/SiteFooter";
import s from "./wall.module.css";
import { FALLBACK_CARDS, WALL_TOPICS, type WallCard as WallCardData, type WallTopic } from "./data";
import { WallCard } from "./WallCard";
import {
  columnDirection,
  columnDuration,
  filterCards,
  mapLiveNominations,
  resultLabel,
  shuffleWithSeed,
  toColumns,
} from "./wallLogic";

/**
 * Column count by width, and the one breakpoint that matters: at 860px the
 * wall stops being a wall and becomes a single scrolling feed. That is the
 * same value the stylesheet switches the drift off at — the two have to agree,
 * or a phone gets a drifting column it cannot read, or a desktop gets a
 * duplicated list with no animation to hide the seam.
 */
export const NARROW_MAX_WIDTH = 860;

function columnsForWidth(width: number): number {
  if (width <= NARROW_MAX_WIDTH) return 1;
  if (width < 1180) return 2;
  if (width < 1500) return 3;
  return 4;
}

/**
 * Renders the desktop default on the server and corrects after mount, so the
 * first client render still matches the server HTML (a width read during
 * render would not).
 */
function useColumnCount(): { columns: number; narrow: boolean } {
  const [width, setWidth] = useState(1440);

  useEffect(() => {
    const measure = () => setWidth(window.innerWidth);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  return { columns: columnsForWidth(width), narrow: width <= NARROW_MAX_WIDTH };
}

export function DialogueWall() {
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState<WallTopic>("All");
  const [paused, setPaused] = useState(false);
  const [toast, setToast] = useState("");
  /** 0 = the wall's own order (by standing). Any other value shuffles. */
  const [shuffleSeed, setShuffleSeed] = useState(0);
  /** Live prod nominations; null until the fetch resolves, then the real rows. */
  const [liveCards, setLiveCards] = useState<WallCardData[] | null>(null);
  /** One dialog for the whole wall, opened by whichever card needs a sign-in. */
  const [authOpen, setAuthOpen] = useState(false);

  const { columns: columnCount, narrow } = useColumnCount();

  /**
   * Real nominations, read from prod through the prototype's own proxy. The
   * snapshot stays as the fallback rather than the source, so a fetch failure
   * degrades to a slightly stale wall instead of an empty one — and the wall
   * never renders a spinner in place of cards it already has.
   */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/prototypes/dialogue-wall-nominations?limit=60");
        const body = await res.json();
        if (cancelled || !body?.success) return;
        const mapped = mapLiveNominations(body.data?.nominations ?? []);
        if (mapped.length > 0) setLiveCards(mapped);
      } catch {
        /* keep the snapshot; a wall that loses its rows is worse than a stale one */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const allCards = useMemo(() => {
    const cards = liveCards ?? FALLBACK_CARDS;
    return shuffleSeed === 0 ? cards : shuffleWithSeed(cards, shuffleSeed);
  }, [liveCards, shuffleSeed]);

  const visible = useMemo(() => filterCards(allCards, topic, query), [allCards, topic, query]);
  const columns = useMemo(() => toColumns(visible, columnCount), [visible, columnCount]);
  const narrowed = topic !== "All" || query.trim().length > 0;

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(id);
  }, [toast]);

  const requireAuth = useCallback(() => setAuthOpen(true), []);

  return (
    <div className={s.root}>
      <header className={s.container}>
        <div className={s.intro}>
          <span className={s.introEyebrow}>The Dialogue Wall</span>
          <h1 className={s.introTitle}>
            The conversations
            <br />
            {/* A span, not an em: the second line is muted for hierarchy, and
                <em> would announce emphasis that is not in the sentence. */}
            <span className={s.introTitleMuted}>that have not happened.</span>
          </h1>
        </div>
      </header>

      {/* Toolbar structure is /explore's, verbatim: a centred search on its own
          row, then the pill row with the page's controls where explore puts its
          sort segment. */}
      <div className={s.toolbar}>
        <div className={s.container}>
          <div className={s.toolbarRow}>
            <label className={s.searchWrap}>
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                className={s.searchInput}
                placeholder="Search nominations, guests, and shows..."
                aria-label="Search nominations, guests, and shows"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          </div>

          <div className={s.filterRow}>
            <div className={s.pillRow} role="group" aria-label="Filter by category">
              {WALL_TOPICS.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`${s.pill} ${topic === t ? s.pillActive : ""}`}
                  onClick={() => setTopic(t)}
                  aria-pressed={topic === t}
                >
                  {t}
                </button>
              ))}
            </div>
            {narrowed ? <span className={s.resultCount}>{resultLabel(visible.length)}</span> : null}

            <div className={s.toolbarActions}>
              {!narrow ? (
                <button
                  type="button"
                  className={`${s.btnSecondary} ${s.btnSmall}`}
                  onClick={() => setPaused((p) => !p)}
                  aria-pressed={paused}
                >
                  {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
                  {paused ? "Resume" : "Pause"}
                </button>
              ) : null}
              <button
                type="button"
                className={`${s.btnSecondary} ${s.btnSmall}`}
                // Seeded in the handler, never during render: a seed picked
                // while rendering would differ between server and client and
                // reshuffle the wall on every unrelated state change.
                onClick={() => {
                  setShuffleSeed(Math.floor(Math.random() * 2 ** 31) || 1);
                  setToast("Reshuffled.");
                }}
              >
                <Shuffle size={14} aria-hidden="true" />
                Shuffle
              </button>
              <Button variant="primary" size="sm" asChild>
                <Link href="/prototypes/nominate">Nominate a pairing</Link>
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className={s.container}>
        {columns.length === 0 ? (
          <div className={s.empty}>
            <p className={s.emptyLine}>No nomination on the wall matches that yet.</p>
            <Button variant="primary" asChild>
              <Link href="/prototypes/nominate">Nominate a pairing</Link>
            </Button>
          </div>
        ) : (
          <div className={s.wallViewport}>
            <div className={s.wallRow}>
              {columns.map((col, i) => (
                <div className={s.colWrap} key={`col-${i}`}>
                  <div
                    className={`${s.col} ${columnDirection(i) === "down" ? s.colDown : ""}`}
                    style={
                      {
                        // Custom properties must be STRINGS in a React style
                        // prop: a number serializes on the server and is
                        // dropped on the client, which bails out hydration.
                        "--col-dur": `${columnDuration(col.length)}s`,
                        "--wall-play": paused ? "paused" : "running",
                      } as CSSProperties
                    }
                  >
                    {col.map((card) => (
                      <WallCard key={card.id} card={card} onRequireAuth={requireAuth} />
                    ))}
                    {/* The loop's second copy: the column travels exactly half
                        its own height, so the duplicate is what is on screen at
                        the reset frame. It stays fully interactive because it is
                        what the reader is looking at half the time; it is only
                        hidden from the a11y tree and the tab order. Rendered as
                        direct siblings, not inside a wrapper — a block wrapper
                        is one flex item whose children collapse margins, so the
                        two copies stop being the same height and the loop
                        visibly jumps. Never rendered narrow, where no drift
                        hides a repeat. */}
                    {!narrow
                      ? col.map((card) => (
                          <WallCard
                            key={`dup-${card.id}`}
                            card={card}
                            onRequireAuth={requireAuth}
                            decorative
                          />
                        ))
                      : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <SiteFooter nominations={[]} />

      {/* The app's real sign-in, mounted exactly as /explore's grid mounts it:
          a card asks for it, the wall owns the single dialog. No auto-retry of
          the vote after auth, same as PodcastPageV2. */}
      {authOpen && (
        <AuthenticationDialog
          open={authOpen}
          onComplete={() => setAuthOpen(false)}
          onOpenChange={(open) => {
            if (!open) setAuthOpen(false);
          }}
        />
      )}

      {toast ? (
        <div className={s.toast} role="status">
          {toast}
        </div>
      ) : null}
    </div>
  );
}
