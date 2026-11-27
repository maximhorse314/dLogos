import { useEffect, useRef, useState, type RefObject } from "react";
import { Check, ChevronDown, Globe, Search, X } from "lucide-react";
import s from "@/app/(standalone)/nominate/_components/nominate.module.css";
import { Art } from "./Art";
import { intoColumns, RAIL_TABS, type RailTab } from "./logic";
import { CATEGORY_OPTIONS } from "./liveData";
import { RAIL_DOMAIN_EVENT, RAIL_END_EVENT, RAIL_FETCHING_EVENT } from "./useLiveRails";
import type { CachedWebPerson } from "@/services/webPeopleSearch/types";
import type { WebSearchState } from "./webSearch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/utils/utils";

/**
 * How many tiles a column needs before the marquee's second copy is
 * justified. Below this the single copy is shorter than the rail, so the loop
 * would show the same item twice at once.
 */
const LOOP_MIN = 4;
const looped = (count: number) => count >= LOOP_MIN;

/**
 * Trending leads — Ankit's ruling. The two demand orderings stay adjacent and
 * the personal list closes the row. RAIL_TABS itself stays in logic.ts's
 * order because other surfaces key off it; only the render order changes.
 */
const TAB_ORDER: RailTab[] = ["trending", "most", "favorites"];
const ORDERED_TABS = TAB_ORDER.map((id) => RAIL_TABS.find((t) => t.id === id)).filter(
  (t): t is (typeof RAIL_TABS)[number] => t !== undefined
);

/** How close to the scroller's end counts as "the end". About one tile: far
 *  enough out that the next page lands before the fan hits the floor. */
const END_ZONE_PX = 160;

export interface RailCategories {
  options: { id: string; label: string }[];
  selected: string | null;
  onSelect: (next: string | null) => void;
}

/**
 * The category filter, as a pill that opens a menu beside the sort tabs.
 *
 * Positioned by Radix's Popper (via the shared Popover wrapper), not by a
 * hand-rolled absolute box: the old `.catMenu` was `position: absolute; left:
 * 0` with a fixed 190px min-width and no viewport awareness, so it ran off
 * the right edge of the screen on a phone once the pill sat far enough right
 * in the row (#467), and — separately — had no height cap at all, so a list
 * taller than the room below the pill fell off the bottom of the screen with
 * no way to scroll to the rest (#477). Popper's collision detection and the
 * `--radix-popper-available-height` var fix both: it flips/shifts to stay
 * inside the viewport, and the content caps its own height to whatever room
 * is actually there and scrolls internally past that.
 *
 * Portal target: this pill renders on three surfaces — the standalone
 * /nominate page and the nomination modal (both `NominateFlow`'s `.root`),
 * and the landing page's inline hero rail (`HeroVote`'s `.wrap`, which
 * `composes: root` from this same stylesheet) — and in all three it sits
 * inside that themed root, which is where every CSS custom property the
 * menu's styling reads (`--paper`, `--hairline`, `--accent-strong`, ...) is
 * defined. Portaling to document.body (the Popover's default) would render
 * the menu with none of those in scope. Un-portaled (`portal={false}`) keeps
 * it inside the root, but ALSO inside `railHead`, which is `position:
 * relative; z-index: 3` and therefore its own stacking context: the menu's
 * `z-index: 50` then only wins comparisons within that context, so it can be
 * fully laid out and painted yet still end up stacked behind unrelated page
 * content sitting outside `railHead` (verified live — `elementFromPoint` over
 * the open menu hit `.altar`, the pick-a-speaker/pick-a-show graphic, not the
 * menu). So instead this portals to the nearest themed root — inside it for
 * the CSS variables, but a sibling of (not a descendant of) `railHead`, so it
 * escapes that stacking context. `data-nominate-root` marks that root on both
 * `NominateFlow.tsx` and `HeroVote.tsx` (the only changes outside this file),
 * added purely as a stable anchor for `closest()` below.
 *
 * Outside-click and Escape are Radix's own dismissable-layer behaviour, so
 * the manual pointerdown/keydown listeners and the wrapping ref this used to
 * need for that are gone; the ref that remains is only for finding the
 * portal target.
 */
function CategoryPill({ options, selected, onSelect }: RailCategories) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.id === selected) ?? null;
  const wrap = useRef<HTMLDivElement>(null);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setPortalContainer(wrap.current?.closest<HTMLElement>("[data-nominate-root]") ?? null);
  }, []);

  return (
    <div className={s.catWrap} ref={wrap}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={current ? `${s.tabBtn} ${s.tabBtnOn}` : s.tabBtn}
            aria-haspopup="listbox"
            aria-expanded={open}
          >
            {current ? current.label : "Categories"}
            <ChevronDown size={13} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </PopoverTrigger>

        <PopoverContent
          container={portalContainer}
          align="start"
          sideOffset={6}
          role="listbox"
          aria-label="Categories"
          className={cn(
            s.catMenu,
            "w-auto min-w-0 rounded-none border-0 bg-transparent p-0 text-inherit shadow-none"
          )}
        >
          <button
            type="button"
            role="option"
            aria-selected={selected === null}
            className={s.catOption}
            onClick={() => {
              onSelect(null);
              setOpen(false);
            }}
          >
            <span>All categories</span>
            {selected === null ? <Check size={14} aria-hidden="true" /> : null}
          </button>
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              role="option"
              aria-selected={selected === o.id}
              className={s.catOption}
              onClick={() => {
                onSelect(selected === o.id ? null : o.id);
                setOpen(false);
              }}
            >
              <span>{o.label}</span>
              {selected === o.id ? <Check size={14} aria-hidden="true" /> : null}
            </button>
          ))}
        </PopoverContent>
      </Popover>
    </div>
  );
}

export interface RailItem {
  key: string;
  name: string;
  meta: string | null;
  src: string;
  initials: string;
}

export interface RailWeb {
  state: WebSearchState;
  onPick: (person: CachedWebPerson, artEl: Element | null) => void;
  /** Initials for a web result with no usable photo. */
  initialsOf: (name: string) => string;
  /** Proxy a web result's image; external hosts are never rendered raw. */
  imageSrc: (url: string) => string;
}

interface SelectRailProps {
  side: "speaker" | "show";
  label: string;
  placeholder: string;
  /** The accessible name for the field. Kept separate from the placeholder so
   *  a screen reader hears "Search speakers", not the worked example. */
  searchLabel: string;
  query: string;
  onQuery: (next: string) => void;
  items: RailItem[];
  onPick: (key: string, artEl: Element | null) => void;
  /** True once this side is chosen: the rail steps back but stays live. */
  settled: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  tab: RailTab;
  onTab: (next: RailTab) => void;
  /** Copy for the one tab that can legitimately be empty. */
  emptyFavorites: string;
  /**
   * The Favorites tab's "go pick some" button. null (not just absent) when
   * there is nothing useful for it to do right now (signed out, the flow
   * has no account to open onboarding against). Rendered under the empty
   * copy when the tab is empty, and again in a quieter row under the list
   * once it has favorites, so there is always a way back to add more.
   */
  favoritesCta?: { label: string; onClick: () => void } | null;
  /** Plays the attention beat on the search field. */
  pulse: boolean;
  /** Bumped per pulse so a repeat one restarts the animation. */
  pulseKey: number;
  /** Web-people search. Speakers only: the endpoint finds people, not shows. */
  web?: RailWeb;
  /** Category filter. Speakers only for now. */
  categories?: RailCategories;
  /** True when the phone's side switcher is showing the OTHER rail. */
  mobileHidden?: boolean;
  /** A tile started being dragged. Carries the key so a drop can resolve it. */
  onDragItem?: (key: string) => void;
  onDragItemEnd?: () => void;
  /**
   * The landing hero's rails: the head (name, search, tabs) floats over the
   * carousel so the tiles fill the rail, and the Favorites tab is dropped.
   * The head stays visible; the search is how a visitor finds anyone who is
   * not drifting past. Off everywhere else (the /nominate page and the
   * modal), where the head sits in flow as it always has.
   */
  heroRails?: boolean;
}

const COLUMNS = 2;
/** Seconds per lap, different per column so the two never beat in sync. */
const LAPS = [96, 112];
const LAPS_X = [58, 66];

/**
 * One side of the stage: a search pill over columns of tiles that drift on an
 * infinite loop. The track holds the same items twice and translates by half
 * its own height, so the wrap has no seam. Same mechanism as the landing
 * page's hero wall, brought to the foreground and made interactive.
 *
 * A filtered rail HOLDS STILL. Asking someone to click a moving target they
 * just searched for is hostile, and the drift is atmosphere, not function.
 * Searching also drops the marquee's end-fades and lets the body scroll: a
 * mask that dissolves the first and last 90px is right for an endless field
 * and wrong for a list of four answers, where it dims the answers.
 */
export function SelectRail({
  side,
  label,
  placeholder,
  searchLabel,
  query,
  onQuery,
  items,
  onPick,
  settled,
  inputRef,
  tab,
  onTab,
  emptyFavorites,
  favoritesCta = null,
  pulse,
  pulseKey,
  web,
  categories,
  mobileHidden = false,
  onDragItem,
  onDragItemEnd,
  heroRails = false,
}: SelectRailProps) {
  const searching = query.trim() !== "";
  // Never on a search (favoritesCta answers "go pick some", meaningless mid-
  // search) and never with nothing to do (favoritesCta is null).
  const showFavoritesCta = tab === "favorites" && !searching && !!favoritesCta;

  /*
   * A drifting rail becomes a still list the moment the fan scrolls it.
   *
   * The drift is a CSS transform on each column (one drifts up from 0 to -50%,
   * the other down from -50% to 0), over two stacked copies of the column's
   * list so the loop has no seam. Native scrolling reads layout, not
   * transforms, so on a drifting rail each column ended wherever its lap had
   * put it: one could sit thousands of pixels short of the other, leaving a
   * blank half-rail beside a column that kept going and repeated itself, and a
   * next page appended into both columns only ever showed in one. Stopping the
   * drift and rendering one copy makes the rail an ordinary list whose columns
   * end together. It stays a list for the rest of the visit: someone who
   * scrolled wants to read, not to watch the field move again.
   */
  const [browsing, setBrowsing] = useState(false);
  const still = searching || browsing;
  const columns = intoColumns(items, COLUMNS);
  const isFace = side === "speaker";

  /*
   * Favorites is "what this fan has picked this session" (see the empty-state
   * copy below) — a real answer on /nominate, where the fan is mid-flow, and
   * a meaningless one on the landing hero, which nobody has been on long
   * enough to have favorited anything from. Dropped there rather than left to
   * render an always-empty tab.
   */
  const visibleTabs = heroRails
    ? ORDERED_TABS.filter((t) => t.id !== "favorites")
    : ORDERED_TABS;

  /*
   * The speaker rail owns its own category selection. PairStage only wires
   * the `categories` prop for the show rail, and this round cannot edit
   * PairStage (another agent's file), so the selection reaches useSpeakerRail
   * over the same window bridge the pagination trigger uses.
   * TODO(follow-up round): thread it through PairStage as a prop and delete
   * the bridge.
   */
  const [ownDomain, setOwnDomain] = useState<string | null>(null);
  const railCategories: RailCategories | null =
    categories ??
    (side === "speaker"
      ? {
          options: CATEGORY_OPTIONS,
          selected: ownDomain,
          onSelect: (next) => {
            setOwnDomain(next);
            window.dispatchEvent(
              new CustomEvent(RAIL_DOMAIN_EVENT, { detail: { side, domain: next } })
            );
          },
        }
      : null);

  // The append's in-flight state, mirrored back from the rail's hook so the
  // quiet "Loading more" row shows exactly while a next page is being fetched.
  const [loadingMore, setLoadingMore] = useState(false);
  useEffect(() => {
    const onFetching = (e: Event) => {
      const detail = (e as CustomEvent<{ side?: string; fetching?: boolean }>).detail;
      if (detail?.side === side) setLoadingMore(Boolean(detail.fetching));
    };
    window.addEventListener(RAIL_FETCHING_EVENT, onFetching);
    return () => window.removeEventListener(RAIL_FETCHING_EVENT, onFetching);
  }, [side]);

  /*
   * Load more when the scroller nears its floor. Dispatched only on ENTERING
   * the end zone rather than on every scroll frame — the hook's own
   * hasNextPage/isFetchingNextPage guard makes extra events harmless, but
   * there is no reason to fire dozens per gesture. Appending resets the latch
   * because the floor moves.
   */
  const inEndZone = useRef(false);
  // The latch belongs to ONE list. The scroller is the same DOM node across a
  // search being typed or cleared, so a latch left true at the end of the
  // previous list would swallow the first entry into the new list's end zone.
  useEffect(() => {
    inEndZone.current = false;
  }, [searching, items.length]);
  const onBodyScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (!browsing) setBrowsing(true);
    const el = e.currentTarget;
    const nearEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - END_ZONE_PX;
    if (nearEnd && !inEndZone.current) {
      window.dispatchEvent(new CustomEvent(RAIL_END_EVENT, { detail: { side } }));
    }
    inEndZone.current = nearEnd;
  };

  const pill = [s.searchPill];
  if (pulse) {
    /*
     * Alternating class names, not one class toggled on and off. Re-adding a
     * class whose animation is already running does nothing, so clicking the
     * same socket twice inside the beat would show the pop once. Two rules
     * with different animation-names restart it every time, which matters
     * precisely because someone hammering the socket is the person who has
     * not noticed what it does.
     */
    pill.push(pulseKey % 2 === 0 ? s.searchPopA : s.searchPopB);
  }

  /*
   * The web lane leads the list whenever it is running. It only runs when no
   * dLogos result is plausibly the person (lib/people-search/webPeopleGate.ts),
   * so whatever the local search returned is a list of near-miss names, and
   * rendering the lane after them put the one right answer below the fold
   * ("erich neumann" sat under Eric Erlandson and Mayor Eric Adams).
   */
  const webLive = !!web && searching && (web.state.loading || web.state.searched);
  const webBlock = webLive && web ? <WebResults web={web} /> : null;

  return (
    <section
      className={[
        s.rail,
        isFace ? s.railGold : s.railViolet,
        settled ? s.railSettled : "",
        mobileHidden ? s.railMobileHidden : "",
      ]
        .filter(Boolean)
        .join(" ")}
      aria-label={label}
    >
      <div
        className={[
          s.railHead,
          isFace ? "" : s.railHeadRight,
          heroRails ? s.railHeadFloat : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <span className={s.railLabel}>{label}</span>
        <div className={pill.join(" ")}>
          {/* Keyed so the ring remounts and replays on every pulse. */}
          {pulse ? <span key={pulseKey} className={s.searchPulse} aria-hidden="true" /> : null}
          <Search size={17} strokeWidth={2.2} className={s.searchIcon} aria-hidden="true" />
          <input
            ref={inputRef}
            className={s.searchInput}
            type="search"
            value={query}
            placeholder={placeholder}
            onChange={(e) => onQuery(e.target.value)}
            aria-label={searchLabel}
          />
          {searching ? (
            <button
              type="button"
              className={s.searchClear}
              onClick={() => onQuery("")}
              aria-label="Clear search"
            >
              <X size={13} strokeWidth={2.4} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className={s.tabRow}>
          <div
            className={s.tabGroup}
            role="tablist"
            aria-label={`Sort ${label.toLowerCase()}`}
          >
            {visibleTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={tab === t.id ? `${s.tabBtn} ${s.tabBtnOn}` : s.tabBtn}
                onClick={() => onTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          {railCategories ? <CategoryPill {...railCategories} /> : null}
        </div>
      </div>

      <div
        className={searching ? `${s.railBody} ${s.railBodyList}` : s.railBody}
        onScroll={onBodyScroll}
      >
        {webBlock}
        {webBlock && items.length > 0 ? (
          <p className={`${s.webHead} ${s.localHead}`}>On dLogos</p>
        ) : null}
        {items.length === 0 ? (
          <div className={s.railEmptyBlock}>
            <p className={s.railEmpty}>
              {searching ? "Nothing matches that on dLogos." : emptyFavorites}
            </p>
            {showFavoritesCta ? (
              <button type="button" className={s.railFavoritesCtaBtn} onClick={favoritesCta!.onClick}>
                {favoritesCta!.label}
              </button>
            ) : null}
          </div>
        ) : (
          <div
            className={[
              s.railCols,
              isFace ? "" : s.railColsRight,
              // Same auto-height treatment a search gets: without it .railCol's
              // height:100% stretches to fill the whole (very tall) railBody,
              // so anything rendered after the grid (the favorites CTA below)
              // lands under that stretch instead of under the actual tiles.
              searching || tab === "favorites" ? s.railColsList : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {columns.map((col, ci) => {
              if (col.length === 0) return null;
              const track = [s.railTrack];
              if (ci % 2 === 1) track.push(s.railTrackDown);
              // A column that is not looped must not drift either: the
              // animation would walk a short list clean off the rail and
              // leave the space empty.
              if (still || !looped(col.length)) track.push(s.railTrackStill);
              return (
                <div key={ci} className={s.railCol}>
                  <div
                    className={track.join(" ")}
                    style={
                      {
                        // Custom properties must be STRINGS: a raw number
                        // serialises on the server and is dropped on the
                        // client, which bails hydration (g82).
                        "--lap": `${LAPS[ci % LAPS.length]}s`,
                        "--lap-x": `${LAPS_X[ci % LAPS_X.length]}s`,
                      } as React.CSSProperties
                    }
                  >
                    {/*
                      * Twice, so the -50% translate wraps without a seam, but
                      * ONLY while the rail drifts and the column is long
                      * enough to need the loop. A still rail (searched, or
                      * scrolled by the fan) is a list, and a list that
                      * repeats itself reads as duplicated data.
                      *
                      * The second copy is what put the same show on screen
                      * twice: with a short list (one Favorite, a two-hit
                      * search) a half is shorter than the rail, so both copies
                      * sit in view at once and read as duplicated data rather
                      * than as a seamless loop.
                      */}
                    {(!still && looped(col.length) ? [0, 1] : [0]).map((half) => (
                      <div key={half} className={s.railHalf} aria-hidden={half === 1}>
                        {col.map((item) => (
                          <button
                            key={`${item.key}-${half}`}
                            type="button"
                            className={s.tile}
                            tabIndex={half === 1 ? -1 : undefined}
                            /*
                             * Draggable as an ALTERNATIVE to the click, never
                             * instead of it. HTML5 drag does not fire on
                             * touch, and the keyboard cannot drag at all, so
                             * the tap path has to keep working exactly as it
                             * did.
                             */
                            draggable={!!onDragItem}
                            onDragStart={(e) => {
                              // A payload is required or Firefox refuses to
                              // start the drag; the app reads the key off
                              // React state, since dataTransfer.getData is
                              // deliberately unreadable during dragover.
                              e.dataTransfer.setData("text/plain", item.name);
                              e.dataTransfer.effectAllowed = "copy";
                              onDragItem?.(item.key);
                            }}
                            onDragEnd={() => onDragItemEnd?.()}
                            onClick={(e) =>
                              onPick(item.key, e.currentTarget.querySelector("[data-art]"))
                            }
                            aria-label={`Pick ${item.name}`}
                          >
                            <span
                              data-art=""
                              className={`${s.tileArt} ${isFace ? s.tileFace : s.tilePlate}`}
                            >
                              <Art src={item.src} alt="" name={item.initials} />
                              <span
                                className={isFace ? s.tileWash : `${s.tileWash} ${s.tileWashGold}`}
                                aria-hidden="true"
                              />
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
        )}

        {/* Quiet, fixed-height, and after the columns: the next page appends
            below the fan's scroll position, so nothing they can see moves. */}
        {loadingMore ? (
          <p className={s.railXLoadMore} role="status">
            Loading more
          </p>
        ) : null}

        {showFavoritesCta && items.length > 0 ? (
          <button
            type="button"
            className={s.railFavoritesCtaBtnQuiet}
            onClick={favoritesCta!.onClick}
          >
            {favoritesCta!.label}
          </button>
        ) : null}
      </div>
    </section>
  );
}

/**
 * "From the web" — people dLogos has never heard of, found live.
 *
 * Rendered as rows rather than tiles because a headline is a sentence and a
 * 128px tile is not. No @handle appears here even when the search reports
 * one: production hides it on the same card because a web-search handle is an
 * unverified model claim until Apify verification runs at creation time.
 *
 * The whole block is absent until a search is actually running, so nothing on
 * this rail moves for a fan who never types.
 */
function WebResults({ web }: { web: RailWeb }) {
  const { people, loading, notice } = web.state;

  return (
    <div className={s.webBlock}>
      <p className={s.webHead}>
        <Globe size={13} strokeWidth={2.2} aria-hidden="true" />
        <span>From the web</span>
        {loading ? <span className={s.webNote}>searching the web</span> : null}
      </p>

      {loading ? (
        <div className={s.webSkeletons} aria-hidden="true">
          {[0, 1].map((i) => (
            <div key={i} className={s.webRow}>
              <span className={`${s.webFace} ${s.webPulse}`} />
              <span className={s.webLines}>
                <span className={`${s.webLine} ${s.webPulse}`} />
                <span className={`${s.webLine} ${s.webLineShort} ${s.webPulse}`} />
              </span>
            </div>
          ))}
        </div>
      ) : notice ? (
        <p className={s.webEmpty} role="status">
          {notice}
        </p>
      ) : people.length === 0 ? (
        <p className={s.webEmpty}>Nobody found on the web.</p>
      ) : (
        <ul className={s.webList}>
          {people.map((person) => (
            <li key={person.person_key}>
              <button
                type="button"
                className={s.webRow}
                onClick={(e) => web.onPick(person, e.currentTarget.querySelector("[data-art]"))}
                aria-label={`Pick ${person.name} from the web`}
              >
                <span data-art="" className={s.webFace}>
                  <Art
                    src={person.image_url ? web.imageSrc(person.image_url) : ""}
                    alt=""
                    name={web.initialsOf(person.name)}
                  />
                </span>
                <span className={s.webLines}>
                  <span className={s.webName}>{person.name}</span>
                  {person.headline ? (
                    <span className={s.webHeadline}>{person.headline}</span>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
