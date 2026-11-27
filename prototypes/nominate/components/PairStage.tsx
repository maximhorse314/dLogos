import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import BlinkerArrow from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import s from "@/app/(standalone)/nominate/_components/nominate.module.css";
import type { Show, Speaker } from "./data";
import {
  activeSide,
  initialsOf,
  payoffFromStatus,
  showCaption,
  sortShowsBy,
  sortSpeakersBy,
  speakerCaption,
  speakerFromWebPerson,
  type RailTab,
  type Side,
} from "./logic";
import { CyclingWord, HERO_WORDS } from "@/prototypes/delphi-landing/components/CyclingWord";
import { artThumb, img, SPARKS, useFlier, useReducedMotion } from "./hooks";
import { hasCloseLocalMatch } from "@/lib/people-search/webPeopleGate";
import type { CachedWebPerson } from "@/services/webPeopleSearch/types";
import { useWebPeople } from "./webSearch";
import { useNominationFans } from "./fans";
import { CATEGORY_OPTIONS, podcastToShow, profileToSpeaker, type PodcastRow } from "./liveData";
import {
  dedupeByKey,
  resolvedPairStatus,
  usePairStatus,
  useShowRail,
  useSpeakerRail,
} from "./useLiveRails";
import { useAuthState } from "@/hooks/useAuthState";
import { useFavoritePodcastsQuery } from "@/hooks/queries/useFavoritePodcastsQuery";
import { useFavoriteSpeakersQuery } from "@/hooks/queries/useFavoriteSpeakersQuery";
import { SelectRail, type RailItem } from "./SelectRail";
import { Socket } from "./Socket";
import { TEASER_FADE_STYLE, useTeaserRotation, type TeaserPair } from "./SocketTeaser";
import { PayoffCard } from "./PayoffCard";
import { ShuffleControls, SocketLock } from "./ShuffleControls";
import { useShuffle, type ShuffleLanding, type ShuffleSideInput } from "./shuffle";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { toast } from "sonner";
import { ensureProfile } from "./commit";

interface PairStageProps {
  speaker: Speaker | null;
  show: Show | null;
  onPickSpeaker: (next: Speaker) => void;
  onPickShow: (next: Show) => void;
  onClear: (side: Side) => void;
  /** Vote now on a finished pairing: on to the step where the vote is written. */
  onContinue: () => void;
  /**
   * Landing-hero-only (see SelectRail's own doc comment): both rails' heads
   * float over their carousels and drop the Favorites tab. Off by default, so
   * /nominate and the modal are unchanged.
   */
  heroRails?: boolean;
  /**
   * While BOTH sockets are empty they fade through these real nominations
   * (well-known people, services/nominateTeaser) together, the "?" showing
   * between each, with a "Vote now" under the pair that the host acts on.
   * The landing hero, the "Start a nomination" modal and /nominate all pass
   * it; absent, or under reduced motion, the sockets keep the plain "?".
   */
  teaser?: { pairs: TeaserPair[]; onVote: (pair: TeaserPair) => void };
  /**
   * Just the pair, smaller, for a page that already has its own headline
   * (/explore): no rails, no headline, no prompt. The sockets still rotate
   * the teaser pairs with Vote now, and Shuffle still deals from the rails'
   * data (loaded, not shown). With no rail to focus, tapping an empty socket
   * calls `onOpenPicker`, which opens the full flow to pick in.
   */
  mini?: { onOpenPicker: (side: Side) => void };
  /** `surface` on the shuffle event. Defaults to the landing hero or the flow. */
  analyticsSurface?: string;
}

const NO_PAIRS: TeaserPair[] = [];

/** Vote now on a finished pairing fades out while a shuffle deals, back in on landing. */
const VOTE_FADE_STYLE = { "--tease-fade": "250ms" } as React.CSSProperties;

/** The image a socket shows for a pick, shared by the socket and the shuffle's preload. */
const speakerSocketSrc = (p: Speaker) => (p.imageUrl ? img(p.imageUrl) : "");
const showSocketSrc = (w: Show) => (w.imageUrl ? artThumb(w.imageUrl, 440) : "");

/**
 * What a shuffle deals from: the rail's own tiles (already loaded, so the
 * flicker never blinks), preferring the ones with a photo, since a run of
 * initials reads as a broken image rather than a spin.
 */
function shufflePool(items: RailItem[]): RailItem[] {
  const withArt = items.filter((i) => i.src);
  return withArt.length > 1 ? withArt : items;
}

function preloadImage(src: string) {
  if (!src) return;
  const image = new Image();
  image.src = src;
}

/** How long the settle beat runs on a mark that just landed. */
const LAND_MS = 560;
/** How long the search field holds its attention beat after a socket is tapped. */
const PULSE_MS = 1100;
/** Below this the rails stack under the altar, so a focused field can be off-screen. */
const STACKED_MAX_WIDTH = 860;

/**
 * Same flag the production engage picker reads. Off means the endpoint 503s,
 * so the rail simply never offers a web lane.
 */
const WEB_SEARCH_ON = process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED === "true";

export function PairStage({
  speaker,
  show,
  onPickSpeaker,
  onPickShow,
  onClear,
  onContinue,
  heroRails = false,
  teaser,
  mini,
  analyticsSurface,
}: PairStageProps) {
  const reduced = useReducedMotion();
  const { flier, fly } = useFlier(reduced);

  const [speakerQuery, setSpeakerQuery] = useState("");
  const [showQuery, setShowQuery] = useState("");
  const [focused, setFocused] = useState<Side | null>(null);
  const [speakerTab, setSpeakerTab] = useState<RailTab>("trending");
  /*
   * The category pill moved to the SHOW rail, because that is where real
   * category data exists. It used to sit on the speaker rail and hash a handle
   * into one of six buckets; measured on prod, every speaker row carries an
   * empty categories array, so there was nothing to filter by.
   */
  const [showDomain, setShowDomain] = useState<string | null>(null);
  /**
   * Which rail the phone is showing. Below 860px the two rails stack, and
   * stacked they push the altar and each other off the screen: the fan
   * scrolls past a whole marquee to reach the second one. A switcher shows
   * one at a time. It is inert above that width, where both rails are
   * side by side and there is nothing to switch between.
   */
  const [mobileSide, setMobileSide] = useState<Side>("speaker");
  const [showTab, setShowTab] = useState<RailTab>("trending");
  /*
   * "Favorites" is two things now: what this fan picked THIS session (newest
   * first, works signed out too), and, signed in, what they favorited
   * outside this flow (onboarding, the sidebar's +). Session picks still
   * rank on top; see speakerFavoriteOrder / showFavoriteOrder below, which
   * merge the two into the single ordered key list orderByFavorites reads.
   */
  const [speakerFavorites, setSpeakerFavorites] = useState<string[]>([]);
  const [showFavorites, setShowFavorites] = useState<string[]>([]);

  const { userSignedIn } = useAuthState();
  const { favorites: favoriteKolRows } = useFavoriteSpeakersQuery();
  const { favorites: favoritePodcasts } = useFavoritePodcastsQuery();

  /*
   * Mapped through the SAME functions the live rails use (kolToSpeaker /
   * podcastToShow via profileToSpeaker), so a favorited person or show is a
   * real tile, not a lookalike shape that happens to render. Empty and
   * unfetched signed out, since useFavorite*Query itself is `enabled: !!userId`.
   */
  const speakerAccountFavorites: Speaker[] = useMemo(
    () =>
      favoriteKolRows
        .map((f) => (f.speaker ? profileToSpeaker(f.speaker) : null))
        .filter((s): s is Speaker => s !== null),
    [favoriteKolRows]
  );
  const showAccountFavorites: Show[] = useMemo(
    () =>
      favoritePodcasts
        .map((p) => podcastToShow(p as PodcastRow))
        .filter((w): w is Show => w !== null),
    [favoritePodcasts]
  );

  /** Account favorites first (lower rank), session picks last (higher rank:
   *  orderByFavorites sorts by index, last wins), each key once. */
  const speakerFavoriteOrder = useMemo(() => {
    const accountOnly = speakerAccountFavorites
      .map((s) => s.key)
      .filter((key) => !speakerFavorites.includes(key));
    return [...accountOnly, ...speakerFavorites];
  }, [speakerAccountFavorites, speakerFavorites]);
  const showFavoriteOrder = useMemo(() => {
    const accountOnly = showAccountFavorites
      .map((w) => w.key)
      .filter((key) => !showFavorites.includes(key));
    return [...accountOnly, ...showFavorites];
  }, [showAccountFavorites, showFavorites]);
  const [landing, setLanding] = useState<Side | null>(null);
  /** Bumped each time a fresh pairing completes, to replay the pop. */
  const [popKey, setPopKey] = useState(0);
  /**
   * The search field's attention beat. Which side is beating, and a counter
   * so tapping the same socket again replays it rather than doing nothing.
   */
  const [pulse, setPulse] = useState<{ side: Side; n: number } | null>(null);
  /**
   * People pulled off the web this session, kept so Favorites can show them.
   * Each is swapped for its real profile once `pickWebPerson`'s create answers.
   */
  const [webPicked, setWebPicked] = useState<Speaker[]>([]);
  /**
   * The tile currently in the air, if any: which rail it came from and which
   * item it is. Held in React rather than read back off the DataTransfer,
   * because getData is deliberately unreadable during dragover — the browser
   * only exposes the TYPES until the drop actually happens, so a socket could
   * not otherwise decide whether it is a valid target while the tile is over
   * it.
   */
  const [drag, setDrag] = useState<{ side: Side; key: string } | null>(null);
  /** Which socket the tile is currently over, for the stronger lit state. */
  const [dragOver, setDragOver] = useState<Side | null>(null);

  const speakerShapeRef = useRef<HTMLSpanElement>(null);
  const showShapeRef = useRef<HTMLSpanElement>(null);
  const speakerInputRef = useRef<HTMLInputElement>(null);
  const showInputRef = useRef<HTMLInputElement>(null);
  const landTimer = useRef<number>(undefined);
  const pulseTimer = useRef<number>(undefined);

  const complete = speaker !== null && show !== null;
  const active = activeSide(speaker, show, focused);

  const speakerRail = useSpeakerRail(speakerTab, speakerQuery);
  const showRail = useShowRail(showTab, showQuery, showDomain);

  /*
   * Someone pulled off the web belongs in Favorites, which is "the ones you
   * picked this session" plus, signed in, the account's own favorites, but
   * NOT in Trending or Most Votes: those are orderings by demand, and a
   * person with no nomination at all has no place in a demand ranking, even
   * at the bottom. Deduped: the trending page and an account favorite can
   * both hand back the same person, and the trending copy (real counts)
   * wins over the favorites-endpoint one (identity only) by coming first.
   */
  const speakerPool = useMemo(() => {
    const live = speakerRail.data ?? [];
    return speakerTab === "favorites"
      ? dedupeByKey([...live, ...webPicked, ...speakerAccountFavorites])
      : live;
  }, [speakerRail.data, speakerTab, webPicked, speakerAccountFavorites]);

  const showPool = useMemo(() => {
    const live = showRail.data ?? [];
    return showTab === "favorites"
      ? dedupeByKey([...live, ...showAccountFavorites])
      : live;
  }, [showRail.data, showTab, showAccountFavorites]);

  /*
   * No client-side filtering or sorting of a live list. The endpoints already
   * searched and ranked the page; re-doing either here would filter twelve rows
   * and present that as a search, or rank twelve rows and call it a ranking.
   * Favorites is the exception, because that list is this session's own (plus
   * the account's, merged into speakerFavoriteOrder / showFavoriteOrder above).
   *
   * `src` is used as-is: the data layer already proxied it. Proxying again
   * would proxy a proxy, which 404s and silently falls back.
   */
  const speakerItems: RailItem[] = useMemo(
    () =>
      sortSpeakersBy(speakerPool, speakerTab, speakerFavoriteOrder).map((p) => ({
        key: p.key,
        name: p.name,
        meta: speakerCaption(p),
        src: p.imageUrl,
        initials: initialsOf(p.name),
      })),
    [speakerPool, speakerTab, speakerFavoriteOrder]
  );

  const showItems: RailItem[] = useMemo(
    () =>
      sortShowsBy(showPool, showTab, showFavoriteOrder).map((w) => ({
        key: w.key,
        name: w.name,
        meta: showCaption(w),
        src: w.imageUrl,
        initials: initialsOf(w.name),
      })),
    [showPool, showTab, showFavorites]
  );

  /* ── Shuffle + Lock ─────────────────────────────────────────────── */

  const speakerKey = speaker?.key ?? null;
  const showKey = show?.key ?? null;

  /*
   * Which sides the next Shuffle keeps. A side filled by hand (a rail tap, a
   * drag, a web pick, or the pick the flow opened with) starts locked: the
   * fan chose it, so Shuffle deals around it. A side the Shuffle filled
   * starts unlocked, so pressing Shuffle again keeps dealing. Clearing a
   * side unlocks it.
   */
  const [locks, setLocks] = useState<Record<Side, boolean>>(() => ({
    speaker: speaker !== null,
    show: show !== null,
  }));
  /** Set just before a shuffle commits a side, so the lock effect knows who filled it. */
  const filledByShuffle = useRef<Record<Side, boolean>>({ speaker: false, show: false });
  useEffect(() => {
    const byShuffle = filledByShuffle.current.speaker;
    filledByShuffle.current.speaker = false;
    setLocks((l) => ({ ...l, speaker: speakerKey !== null && !byShuffle }));
  }, [speakerKey]);
  useEffect(() => {
    const byShuffle = filledByShuffle.current.show;
    filledByShuffle.current.show = false;
    setLocks((l) => ({ ...l, show: showKey !== null && !byShuffle }));
  }, [showKey]);
  // A lock only means something while its socket holds someone.
  const held: Record<Side, boolean> = {
    speaker: locks.speaker && speaker !== null,
    show: locks.show && show !== null,
  };
  const toggleLock = (side: Side) => setLocks((l) => ({ ...l, [side]: !l[side] }));

  const settle = useCallback((side: Side) => {
    setLanding(side);
    window.clearTimeout(landTimer.current);
    landTimer.current = window.setTimeout(() => setLanding(null), LAND_MS);
  }, []);

  /** The objects behind the dealt tiles, captured when a shuffle starts. */
  const dealt = useRef<{ speaker: Map<string, Speaker>; show: Map<string, Show> }>({
    speaker: new Map(),
    show: new Map(),
  });
  /** A shuffle just filled the pair: replay the pop, and leave focus on Shuffle. */
  const shuffleJustLanded = useRef(false);

  /*
   * The landing is a REAL pick, the same as tapping the tile: the payoff
   * lookup, the voter number and Vote now all work on it unchanged. Both
   * sides commit together at the end, so nothing downstream (the pair
   * lookup, the teaser, the prompt) reacts to the halfway state.
   */
  const commitShuffle = useCallback(
    (landed: ShuffleLanding) => {
      const nextSpeaker = landed.speaker ? dealt.current.speaker.get(landed.speaker.key) : undefined;
      const nextShow = landed.show ? dealt.current.show.get(landed.show.key) : undefined;
      shuffleJustLanded.current = true;
      if (nextSpeaker) {
        filledByShuffle.current.speaker = true;
        onPickSpeaker(nextSpeaker);
      }
      if (nextShow) {
        filledByShuffle.current.show = true;
        onPickShow(nextShow);
      }
    },
    [onPickSpeaker, onPickShow]
  );
  const shuffle = useShuffle(commitShuffle, settle);
  const { start: startShuffle, cancel: cancelShuffle } = shuffle;

  const spinInput = useMemo<Partial<Record<Side, ShuffleSideInput>>>(
    () => ({
      speaker: held.speaker ? undefined : { items: shufflePool(speakerItems), currentKey: speakerKey },
      show: held.show ? undefined : { items: shufflePool(showItems), currentKey: showKey },
    }),
    [held.speaker, held.show, speakerItems, showItems, speakerKey, showKey]
  );
  /*
   * Every unlocked side must have someone new to deal, not just one of them.
   * Otherwise a press while one rail is still loading fills half the pair and
   * leaves the other socket empty, which reads as a broken shuffle.
   */
  const unheld = (["speaker", "show"] as Side[]).filter((side) => spinInput[side]);
  const canShuffle =
    unheld.length > 0 &&
    unheld.every((side) => {
      const input = spinInput[side] as ShuffleSideInput;
      return input.items.some((i) => i.key !== input.currentKey);
    });

  const runShuffle = useCallback(() => {
    dealt.current = {
      speaker: new Map(speakerPool.map((p) => [p.key, p])),
      show: new Map(showPool.map((w) => [w.key, w])),
    };
    const landing = startShuffle(spinInput, { reduced });
    if (!landing) return;
    setFocused(null);
    // The socket shows a bigger render than the rail tile; fetch it while
    // the flicker runs so the landing does not paint a skeleton.
    const nextSpeaker = landing.speaker ? dealt.current.speaker.get(landing.speaker.key) : undefined;
    const nextShow = landing.show ? dealt.current.show.get(landing.show.key) : undefined;
    if (nextSpeaker) preloadImage(speakerSocketSrc(nextSpeaker));
    if (nextShow) preloadImage(showSocketSrc(nextShow));
    captureEvent(ANALYTICS_EVENTS.nominations.shuffle, {
      surface: analyticsSurface ?? (heroRails ? "landing_hero" : "nominate_flow"),
      locked_speaker: held.speaker,
      locked_show: held.show,
    });
  }, [speakerPool, showPool, startShuffle, spinInput, reduced, heroRails, analyticsSurface, held.speaker, held.show]);

  /*
   * The teaser runs only while BOTH sockets are empty. Once the fan picks one
   * side the pairing is theirs: a rotating stranger in the other socket, with
   * a "Vote now" for a pair that is not the one they are building, would only
   * compete with it. Stopping fades the current pair out rather than cutting.
   */
  const teasing = !!teaser && !reduced;
  const rotation = useTeaserRotation(
    teasing && !speaker && !show && !shuffle.running ? teaser.pairs : NO_PAIRS
  );
  const teaserPair = teasing ? rotation.current : null;
  const teaserOn = teasing && rotation.visible && !speaker && !show && !shuffle.running;

  useEffect(
    () => () => {
      window.clearTimeout(landTimer.current);
      window.clearTimeout(pulseTimer.current);
    },
    []
  );

  /**
   * Send the fan to a rail's search field and make that visible.
   *
   * Focus alone was not enough: the field is a third of the way across the
   * page from the socket that was tapped, and people reported not realising
   * anything had happened. So the field also beats, and on the stacked layout
   * it is scrolled into view first, because a beat below the fold is the same
   * as no beat at all. The scroll is instant rather than smooth: a smooth
   * scroll starting here would be cancelled by any other programmatic scroll
   * and land nowhere (j247).
   */
  const focusRail = useCallback((side: Side) => {
    // On a phone the rail may be the hidden one, so switch to it first: a
    // beat on a field nobody can see is the same as no beat at all.
    setMobileSide(side);
    const input = side === "speaker" ? speakerInputRef.current : showInputRef.current;
    if (!input) return;
    if (window.innerWidth <= STACKED_MAX_WIDTH) {
      // Deferred a frame, because the rail it belongs to may have only just
      // been switched into view and would otherwise be measured at its old
      // position.
      requestAnimationFrame(() => input.scrollIntoView({ block: "center", behavior: "auto" }));
    }
    input.focus({ preventScroll: true });
    setPulse((p) => ({ side, n: (p?.n ?? 0) + 1 }));
    window.clearTimeout(pulseTimer.current);
    pulseTimer.current = window.setTimeout(() => setPulse(null), PULSE_MS);
  }, []);

  /**
   * The pop fires on the transition into a complete pairing, not on every
   * render where one happens to be complete: stepping back from "say why"
   * should not set the fireworks off again.
   */
  const voteRef = useRef<HTMLButtonElement>(null);
  const wasComplete = useRef(false);
  useEffect(() => {
    const fromShuffle = shuffleJustLanded.current;
    shuffleJustLanded.current = false;
    // Every shuffle landing is a fresh pairing, so it gets the pop too.
    if (complete && (!wasComplete.current || fromShuffle)) setPopKey((k) => k + 1);
    /*
     * Hand the keyboard Vote now the moment a pairing is made by hand. It
     * also settles the stage: the second pick leaves focus on the tile that
     * was clicked, and a rail keeps its full strength while focus is inside
     * it. Not after a shuffle: focus stays on Shuffle, so pressing it again
     * deals again rather than voting.
     */
    if (complete && !wasComplete.current && !fromShuffle) {
      voteRef.current?.focus({ preventScroll: true });
    }
    wasComplete.current = complete;
  }, [complete, speakerKey, showKey]);

  const pickSpeaker = useCallback(
    (handle: string, artEl: Element | null) => {
      const next = speakerPool.find((p) => p.key === handle);
      if (!next) return;
      cancelShuffle();
      fly(
        artEl,
        speakerShapeRef.current,
        { src: next.imageUrl, fallback: initialsOf(next.name), shape: "face" },
        () => {
          onPickSpeaker(next);
          setSpeakerFavorites((f) => [...f.filter((h) => h !== next.key), next.key]);
          settle("speaker");
          setFocused("show");
          // Hand the fan straight to the half they still owe, but never steal
          // focus once the pairing is done: the payoff owns the moment.
          if (!show) focusRail("show");
        }
      );
    },
    [fly, onPickSpeaker, settle, show, focusRail, speakerPool, cancelShuffle]
  );

  /** The speaker in the socket right now, for a create that answers after the fan moved on. */
  const speakerKeyRef = useRef<string | null>(null);
  useEffect(() => {
    speakerKeyRef.current = speaker?.key ?? null;
  }, [speaker]);
  /**
   * The current web search's id, read at the tap. `webState` is declared below
   * and was never in this callback's deps, so the memoized callback read the
   * FIRST render's (empty) id: every web pick carried `searchId: ""`, and
   * ensureProfile refused it as unresolvable without ever calling the create.
   */
  const webSearchIdRef = useRef("");

  /**
   * Pick someone the web search found, and mint their real profile AT THE TAP
   * (ensureProfile, the same create the search overlay runs), so the pairing is
   * votable by the time the fan reaches Vote. The web speaker lands at once and
   * is swapped for the real one when the create answers; if it cannot be
   * created, the pick is undone and the fan is told why rather than finding out
   * at the vote.
   */
  const pickWebPerson = useCallback(
    (person: CachedWebPerson, artEl: Element | null) => {
      // The search id travels with the pick: the create needs it, and it is
      // the only moment we still have it.
      const web = speakerFromWebPerson(person, webSearchIdRef.current);
      let picked: Speaker = web;
      let landed = false;
      let failed = false;
      const place = (next: Speaker) => {
        setWebPicked((w) => [...w.filter((p) => p.key !== web.key && p.key !== next.key), next]);
        setSpeakerFavorites((f) => [...f.filter((h) => h !== web.key && h !== next.key), next.key]);
      };
      void ensureProfile(web).then((outcome) => {
        if (outcome.ok) {
          picked = outcome.speaker;
          if (!landed) return;
          place(picked);
          if (speakerKeyRef.current === web.key) {
            speakerKeyRef.current = picked.key;
            onPickSpeaker(picked);
          }
          return;
        }
        failed = true;
        toast.error(
          outcome.reason === "needs-review" ? "We may already have them" : `Couldn't add ${web.name}`,
          {
            description:
              outcome.reason === "needs-review"
                ? "Search for them by name and pick the right profile."
                : "Please try again in a moment.",
          },
        );
        setWebPicked((w) => w.filter((p) => p.key !== web.key));
        setSpeakerFavorites((f) => f.filter((h) => h !== web.key));
        if (landed && speakerKeyRef.current === web.key) onClear("speaker");
      });
      cancelShuffle();
      fly(
        artEl,
        speakerShapeRef.current,
        {
          src: web.imageUrl ? img(web.imageUrl) : "",
          fallback: initialsOf(web.name),
          shape: "face",
        },
        () => {
          landed = true;
          if (failed) return;
          place(picked);
          // Set now, not on the next render: a fast answer must see this pick.
          speakerKeyRef.current = picked.key;
          onPickSpeaker(picked);
          settle("speaker");
          setFocused("show");
          if (!show) focusRail("show");
        }
      );
    },
    [fly, onPickSpeaker, onClear, settle, show, focusRail, cancelShuffle]
  );

  const pickShow = useCallback(
    (slug: string, artEl: Element | null) => {
      const next = showPool.find((w) => w.key === slug);
      if (!next) return;
      cancelShuffle();
      fly(
        artEl,
        showShapeRef.current,
        {
          src: next.imageUrl,
          fallback: initialsOf(next.name),
          shape: "plate",
        },
        () => {
          onPickShow(next);
          setShowFavorites((f) => [...f.filter((g) => g !== next.key), next.key]);
          settle("show");
          setFocused("speaker");
          if (!speaker) focusRail("speaker");
        }
      );
    },
    [fly, onPickShow, settle, speaker, focusRail, showPool, cancelShuffle]
  );

  /**
   * The Favorites tab's CTA, signed in only. Same event the sidebar's own
   * add-favorites "+" dispatches (LeftSidebar.tsx), landing on the same
   * onboarding step, so there is one door for "go pick some favorites"
   * rather than a second one this flow invents.
   */
  const openAddFavorites = useCallback(() => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent("open_onboarding_flow", { detail: { step: 2 } }));
  }, []);

  const endDrag = useCallback(() => {
    setDrag(null);
    setDragOver(null);
  }, []);

  /**
   * A dropped tile commits WITHOUT the flight animation. The drag already
   * moved the mark across the screen under the fan's own hand; replaying that
   * journey from the rail afterwards would undo what they just did and show
   * it again.
   */
  const dropOn = useCallback(
    (side: Side) => {
      if (!drag || drag.side !== side) return;
      cancelShuffle();
      if (side === "speaker") {
        const next = speakerPool.find((p) => p.key === drag.key)
          ?? webPicked.find((p) => p.key === drag.key);
        if (next) {
          onPickSpeaker(next);
          setSpeakerFavorites((f) => [...f.filter((h) => h !== next.key), next.key]);
          settle("speaker");
          setFocused("show");
        }
      } else {
        const next = showPool.find((w) => w.key === drag.key);
        if (next) {
          onPickShow(next);
          setShowFavorites((f) => [...f.filter((g) => g !== next.key), next.key]);
          settle("show");
          setFocused("speaker");
        }
      }
      endDrag();
    },
    [drag, webPicked, onPickSpeaker, onPickShow, settle, endDrag, speakerPool, showPool, cancelShuffle]
  );

  /*
   * The web lane fires only when the local rail has nothing that plausibly IS
   * this person. The rule itself is imported from the production picker
   * (lib/people-search/webPeopleGate.ts) rather than restated: two copies of
   * "have we already got them?" would drift, and this one exists to behave
   * the same way the real modal does.
   */
  const localMatchTexts = useMemo(
    // Name plus handle, the same haystack production builds from a profile
    // row, so "sam alt" still counts as having found Sam Altman locally.
    () => speakerItems.map((i) => `${i.name} ${i.key}`),
    [speakerItems]
  );
  const webEnabled =
    WEB_SEARCH_ON &&
    speaker === null &&
    !hasCloseLocalMatch(speakerQuery, localMatchTexts);
  const webState = useWebPeople(speakerQuery, webEnabled);
  useEffect(() => {
    webSearchIdRef.current = webState.searchId;
  }, [webState.searchId]);

  /*
   * One hook, shared with NominateFlow: TanStack dedupes on the key, so the two
   * surfaces cannot disagree about the same pair. A null status means "not
   * checked" and payoffFromStatus says so, rather than claiming nobody has
   * asked.
   */
  const pairQuery = usePairStatus(speaker, show);
  const pairStatus = resolvedPairStatus(speaker, show, pairQuery);
  const payoff = complete
    ? payoffFromStatus(speaker as Speaker, show as Show, pairStatus)
    : null;

  /*
   * The faces behind the count, live from production, and only for a pairing
   * that really exists. `payoffFor` has already decided which case this is,
   * so the fetch keys off that rather than guessing again: a "first" pairing
   * has no signatures to fetch and no faces to borrow.
   */
  const fansEnabled = payoff?.kind === "join";
  const { fans } = useNominationFans(
    fansEnabled ? (show as Show).slug : null,
    // An X-less speaker has no handle; their slug is the only identifier.
    fansEnabled ? (speaker as Speaker).handle ?? (speaker as Speaker).slug : null,
    fansEnabled,
    // Over-fetch: the proxy sorts photos to the front, and photos are rare
    // (2 in 24 on the Saylor nomination), so a small page is a row of initials.
    24
  );

  const prompt = !speaker && !show
    ? "Pick a speaker, then pick the show."
    : !show
      ? "Now the show."
      : !speaker
        ? "Now the speaker."
        : "Vote now, or shuffle for another.";

  return (
    <div className={mini ? `${s.stage} ${s.stageMini}` : s.stage}>
      {/* Phone only: CSS hides it wherever both rails are already on screen. */}
      {mini ? null : (
      <div className={s.sideTabs} role="tablist" aria-label="Pick a side">
        {(["speaker", "show"] as Side[]).map((sideId) => (
          <button
            key={sideId}
            type="button"
            role="tab"
            aria-selected={mobileSide === sideId}
            className={mobileSide === sideId ? `${s.sideTab} ${s.sideTabOn}` : s.sideTab}
            onClick={() => setMobileSide(sideId)}
          >
            {sideId === "speaker" ? "Speakers" : "Shows"}
          </button>
        ))}
      </div>
      )}

      {mini ? null : (
      <SelectRail
        side="speaker"
        label="Speakers"
        placeholder="Search by name or X handle (e.g. @naval)"
        searchLabel="Search speakers"
        query={speakerQuery}
        onQuery={setSpeakerQuery}
        items={speakerItems}
        onPick={pickSpeaker}
        settled={speaker !== null}
        inputRef={speakerInputRef}
        tab={speakerTab}
        onTab={setSpeakerTab}
        emptyFavorites={
          userSignedIn
            ? "Speakers you pick show up here."
            : "Speakers you pick show up here. Sign in to see your saved favorites."
        }
        favoritesCta={userSignedIn ? { label: "Pick your favorites", onClick: openAddFavorites } : null}
        mobileHidden={mobileSide !== "speaker"}
        heroRails={heroRails}
        onDragItem={(key) => setDrag({ side: "speaker", key })}
        onDragItemEnd={endDrag}
        pulse={pulse?.side === "speaker"}
        pulseKey={pulse?.n ?? 0}
        web={{
          state: webState,
          onPick: pickWebPerson,
          initialsOf,
          imageSrc: img,
        }}
      />
      )}

      <div className={s.altar}>
        <div className={s.altarScrim} aria-hidden="true" />

        {/* Before the pairing exists the prompt leads and the sockets answer
            it. Once it exists the MARKS lead: the pair is the subject, and
            the sentence, the count and the actions all describe it, so they
            belong underneath rather than stacked above it. */}
        {/* The landing page's own cycling headline, imported rather than
            rebuilt so the dissolve stays identical on both surfaces. The
            break is authored: the first line's word changes every few
            seconds, so leaving the line breaks to the browser re-breaks the
            heading mid-dissolve. It stays up once the pair is made: taking
            it away moved the marks a heading's height up the page at the
            exact moment the fan was looking at them. */}
        {mini ? null : (
          <>
            <h1 className={s.altarTitle}>
              <CyclingWord prefix="Make " words={HERO_WORDS} />
              <br />
              episodes happen.
            </h1>
            <p className={s.altarSub}>{prompt}</p>
          </>
        )}

        <div className={s.socketRow}>
          {/* The burst sits behind the marks, centred on the seam between
              them. Keyed on popKey so a fresh pairing replays it. */}
          {complete && !reduced ? (
            <div className={s.popLayer} key={popKey} aria-hidden="true">
              <span className={s.bloom} />
              <span className={s.shockwave} />
              <span className={`${s.shockwave} ${s.shockwaveTwo}`} />
              {SPARKS.map((spark, i) => (
                <span
                  key={i}
                  className={s.spark}
                  style={
                    {
                      "--spark-dx": `${spark.dx}px`,
                      "--spark-dy": `${spark.dy}px`,
                      "--spark-delay": `${spark.delay}ms`,
                      "--spark-c": spark.gold ? "var(--gold-fill)" : "var(--accent-soft)",
                    } as React.CSSProperties
                  }
                />
              ))}
            </div>
          ) : null}

          <Socket
            kind="speaker"
            label="Pick a speaker"
            filled={
              speaker
                ? {
                    src: speakerSocketSrc(speaker),
                    name: speaker.name,
                    initials: initialsOf(speaker.name),
                  }
                : null
            }
            spin={shuffle.frames.speaker}
            lock={
              <SocketLock
                side="speaker"
                name={speaker?.name ?? null}
                on={held.speaker}
                running={shuffle.running}
                onToggle={toggleLock}
              />
            }
            active={active === "speaker" || (shuffle.frames.speaker !== null && !shuffle.landed.speaker)}
            landing={landing === "speaker"}
            onSelect={() => {
              if (mini) return mini.onOpenPicker("speaker");
              setFocused("speaker");
              focusRail("speaker");
            }}
            onClear={() => {
              cancelShuffle();
              onClear("speaker");
            }}
            shapeRef={speakerShapeRef}
            dropReady={drag?.side === "speaker"}
            dropOver={dragOver === "speaker"}
            teaser={teasing ? { src: teaserPair?.speakerSrc ?? null, visible: teaserOn } : undefined}
            onDragOver={(e) => {
              // preventDefault is what makes an element a valid drop target;
              // without it the browser refuses the drop and animates the tile
              // back to the rail.
              if (drag?.side !== "speaker") return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              setDragOver("speaker");
            }}
            onDragLeave={() => setDragOver((d) => (d === "speaker" ? null : d))}
            onDrop={(e) => {
              e.preventDefault();
              dropOn("speaker");
            }}
          />

          <div
            className={complete ? `${s.arrowSlot} ${s.arrowLive}` : s.arrowSlot}
            aria-hidden="true"
          >
            <div className={complete ? `${s.arrowGlyph} ${s.arrowFire}` : s.arrowGlyph} key={popKey}>
              <BlinkerArrow size="lg" tone="gold" duration={complete ? 2600 : 5000} />
            </div>
          </div>

          <Socket
            kind="show"
            label="Pick a show"
            filled={
              show
                ? {
                    src: showSocketSrc(show),
                    name: show.name,
                    initials: initialsOf(show.name),
                  }
                : null
            }
            spin={shuffle.frames.show}
            lock={
              <SocketLock
                side="show"
                name={show?.name ?? null}
                on={held.show}
                running={shuffle.running}
                onToggle={toggleLock}
              />
            }
            active={active === "show" || (shuffle.frames.show !== null && !shuffle.landed.show)}
            landing={landing === "show"}
            onSelect={() => {
              if (mini) return mini.onOpenPicker("show");
              setFocused("show");
              focusRail("show");
            }}
            onClear={() => {
              cancelShuffle();
              onClear("show");
            }}
            shapeRef={showShapeRef}
            dropReady={drag?.side === "show"}
            dropOver={dragOver === "show"}
            teaser={teasing ? { src: teaserPair?.showSrc ?? null, visible: teaserOn } : undefined}
            onDragOver={(e) => {
              if (drag?.side !== "show") return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              setDragOver("show");
            }}
            onDragLeave={() => setDragOver((d) => (d === "show" ? null : d))}
            onDrop={(e) => {
              e.preventDefault();
              dropOn("show");
            }}
          />
        </div>

        {/* The voter line first, as context for the vote (Ankit, 2026-09-29).
            Keyed on the pair: a shuffle swaps the pair under a mounted card,
            and its count-up only runs once per mount, so without the key it
            would keep the previous pair's number. */}
        <div className={s.payoffSlot}>
          {payoff ? <PayoffCard key={`${speakerKey}:${showKey}`} payoff={payoff} fans={fans} /> : null}
        </div>

        {/* Then Vote now and Shuffle (each side's Lock sits under its name in
            the socket). Vote now's slot and the voter line's slot
            are always reserved, empty or not, so nothing on the stage moves
            between an empty pair, a half one and a made one. Hidden, Vote now
            is out of the tab order and ignores the pointer. */}
        <div className={s.pairActions}>
          <div
            className={s.teaseVote}
            style={speaker && show ? VOTE_FADE_STYLE : TEASER_FADE_STYLE}
          >
            {speaker && show ? (
              <div
                className={shuffle.running ? s.teaseVoteInner : `${s.teaseVoteInner} ${s.teaseVoteOn}`}
                aria-hidden={shuffle.running ? true : undefined}
              >
                {/* "Vote now" on a made pairing too, matching the hero's
                    rotating pair: both open the step where the vote is
                    written, so one action wears one label. */}
                <button
                  ref={voteRef}
                  type="button"
                  className={s.btnPrimary}
                  tabIndex={shuffle.running ? -1 : undefined}
                  aria-label={`Vote now: ${speaker.name} on ${show.name}`}
                  onClick={onContinue}
                >
                  Vote now
                </button>
              </div>
            ) : teaserPair ? (
              <div
                className={teaserOn ? `${s.teaseVoteInner} ${s.teaseVoteOn}` : s.teaseVoteInner}
                aria-hidden={teaserOn ? undefined : true}
              >
                <button
                  type="button"
                  className={s.btnPrimary}
                  tabIndex={teaserOn ? undefined : -1}
                  aria-label={`Vote now: ${teaserPair.speakerName} on ${teaserPair.showName}`}
                  onPointerEnter={() => rotation.hold(true)}
                  onPointerLeave={() => rotation.hold(false)}
                  onFocus={() => rotation.hold(true)}
                  onBlur={() => rotation.hold(false)}
                  onClick={() => teaser?.onVote(teaserPair)}
                >
                  Vote now
                </button>
              </div>
            ) : null}
          </div>

          <ShuffleControls
            onShuffle={runShuffle}
            canShuffle={canShuffle}
            running={shuffle.running}
          />
        </div>

      </div>

      {mini ? null : (
      <SelectRail
        side="show"
        label="Shows"
        placeholder="Search by show name (e.g. Lex Fridman)"
        searchLabel="Search shows"
        query={showQuery}
        onQuery={setShowQuery}
        items={showItems}
        onPick={pickShow}
        settled={show !== null}
        inputRef={showInputRef}
        tab={showTab}
        onTab={setShowTab}
        emptyFavorites={
          userSignedIn
            ? "Shows you pick show up here."
            : "Shows you pick show up here. Sign in to see your saved favorites."
        }
        favoritesCta={userSignedIn ? { label: "Pick your favorites", onClick: openAddFavorites } : null}
        mobileHidden={mobileSide !== "show"}
        heroRails={heroRails}
        onDragItem={(key) => setDrag({ side: "show", key })}
        onDragItemEnd={endDrag}
        pulse={pulse?.side === "show"}
        pulseKey={pulse?.n ?? 0}
        categories={{
          options: CATEGORY_OPTIONS,
          selected: showDomain,
          onSelect: setShowDomain,
        }}
      />
      )}

      {/* The tile's clone, mid-flight. Mounted at the tile's own rect, then
          transformed to the socket on the next frame. */}
      {flier ? (
        <div
          className={s.flier}
          aria-hidden="true"
          style={{
            top: `${flier.from.top}px`,
            left: `${flier.from.left}px`,
            width: `${flier.from.width}px`,
            height: `${flier.from.height}px`,
            borderRadius: flier.shape === "face" ? "999px" : "16px",
            transform: flier.launched
              ? `translate3d(${flier.to.dx}px, ${flier.to.dy}px, 0) scale(${flier.to.scale})`
              : "translate3d(0, 0, 0) scale(1)",
            opacity: flier.launched ? 0 : 1,
          }}
        >
          {flier.src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={flier.src} alt="" />
          ) : (
            <span className={s.tileFallback}>{flier.fallback}</span>
          )}
        </div>
      ) : null}
    </div>
  );
}
