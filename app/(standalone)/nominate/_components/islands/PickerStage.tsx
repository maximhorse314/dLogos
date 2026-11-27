"use client";

import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import { startTransition, Suspense, use, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import dynamic from "next/dynamic";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { useNextStepPrefetch } from "@/app/_shared/primitives/nextStepPrefetch";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, Globe, Search, X } from "lucide-react";
import BlinkerArrow from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import s from "../nominate.module.css";
import p from "./pickerRail.module.css";
import { CyclingWord, HERO_WORDS } from "@/app/_shared/islands/CyclingWord";
import { Bone, TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import { img } from "@/lib/landing/imageUrls";
import { optimizedImageSrc } from "@/lib/images/renderable";
import { SPARKS, useFlier, useReducedMotion } from "../hooks/motion";
import {
  activeSide,
  initialsOf,
  RAIL_TABS,
  type Fan,
  type Payoff,
  type RailTab,
  type Side,
} from "@/lib/nominate/logic";
import { CATEGORY_OPTIONS, type LiveShow, type LiveSpeaker } from "@/lib/nominate/liveData";
import { ShuffleControls, SocketLock } from "./ShuffleControls";
import { useShuffle, type ShuffleFrame, type ShuffleLanding, type ShuffleSideInput } from "../hooks/shuffle";
import { hasCloseLocalMatch } from "@/lib/people-search/webPeopleGate";
import { useWebPeople } from "../hooks/webSearch";
import type { CachedWebPerson } from "@/services/webPeopleSearch/types";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import {
  FLOW_PATH,
  flowHref,
  hasPair,
  parseFlowUrl,
  pickerPairQuery,
  pickerPatch,
  railKey,
  stepAfterVote,
  withFavorite,
  withPassThrough,
  withRail,
  type FlowUrlState,
  type RailFacts,
  type RailState,
  type WebPick,
} from "../../_lib/state";
import { loadPickerMarks, loadPickerPair, loadPickerRail } from "../../_lib/pickerActions";
import { Art, SOCKET_IMAGE_W } from "../Art";
import { RailTiles } from "../RailTiles";
import { RailTilesSkeleton } from "../skeletons";
import { PayoffPulse, PENDING } from "../pulses";
import { PayoffCard } from "./PayoffCard";
import { PublishFlowRail } from "./flowRailSlots";
import * as reads from "./pickerReads";
import { TeaserLayer, TEASER_FADE_STYLE, useTeaserOffer, useTeaserRotation, type TeaserPair } from "./teaser";

/**
 * THE VOTE STEP'S ONE ISLAND — `PairStage` + `SelectRail`'s interactive parts.
 *
 * It is built at deploy with nothing picked (`BuiltPicker`: both rails as server tiles, the
 * teaser) and is the same for every URL. The URL's own state (a pair, a tab, a category, a search,
 * more pages) is applied here, in the browser, over the built picker, which never re-renders on
 * the server for it (docs/routes/nominate.md, "The picker applies the URL in the browser"):
 *
 * - a pick's mark comes from the tiles on screen, the fan's own earlier picks or, for a slug in
 *   none of them (a caller's link, a reload after a search), the server; the socket pulses meanwhile;
 * - the made pair's live part (the voter line's count and faces, the server's pledge offer, the
 *   layout rail's facts) is `loadPickerPair`, which also answers both marks, so a URL naming a pair
 *   costs one action (`loadPickerMarks` only for a URL naming one side); the voter line pulses meanwhile;
 * - a rail the build did not render is `loadPickerRail`; its body pulses meanwhile (a further page
 *   keeps the pages on screen, with "Loading more").
 *
 * On the flow's `/nominate` the URL the page was served for asks none of these for its pair: the
 * page streams that pair into the built picker (`slots`, `PickerHoles.tsx`: the named sockets'
 * marks, the voter line) and seeds these reads with its answer (`PublishPickerAnswer`). The stage
 * shows the slots for that pair and draws everything itself from the fan's next pick on.
 *
 * A pick is a history entry (`history.pushState`, which Next's router follows: the layout's rail
 * and Back see it); search, tab, category and paging replace the entry. Nothing renders on the
 * server for either. On the landing hero every change replaces the landing's URL (its picker
 * params only, `pickerPatch`). Vote now navigates to the next step.
 *
 * What stays in the fan's hand: the tile's flight into its socket, drag and drop, Shuffle and its
 * Locks, the search field's attention beat, the phone's side switcher, typing a search, and the
 * category menu. Layout is the Pages `PairStage`'s: the headline stays up, each side's Lock sits
 * under its name in the socket, then the voter line, then "Vote now" (the made pair's, or the
 * teaser's) with Shuffle alone under it. Every slot is reserved, so nothing moves between an empty
 * pair, a half one and a made one.
 */

const FLIGHT_SETTLE_MS = 560;
const PULSE_MS = 1100;
const STACKED_MAX_WIDTH = 860;
const SEARCH_DEBOUNCE_MS = 250;
const END_ZONE_PX = 160;
const WEB_SEARCH_ON = process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED === "true";
/** The landing hero's rail controls (search, tabs) reveal on hover when true; always shown when false. */
const HERO_CONTROLS_ON_HOVER = false;
/** The landing, which hosts the picker as its hero. */
const LANDING = "/";

/** Onboarding's favorites picker, for the Favorites tab's CTA: fetched when pressed. */
const FavoritesOnboarding = dynamic(() => import("./FavoritesOnboarding").then((m) => m.FavoritesOnboarding), {
  ssr: false,
  loading: () => null,
});

/** Vote now on a finished pairing fades out while a shuffle deals, back in on landing. */
const VOTE_FADE_STYLE = { "--tease-fade": "250ms" } as React.CSSProperties;

/** Trending leads — Ankit's ruling (SelectRail's TAB_ORDER). */
const ORDERED_TABS = (["trending", "most", "favorites"] as RailTab[])
  .map((id) => RAIL_TABS.find((t) => t.id === id))
  .filter((t): t is (typeof RAIL_TABS)[number] => t !== undefined);

/** A filled socket: what the stage draws, from a tile, a pick or `loadPickerMarks`. */
export interface Mark {
  key: string;
  name: string;
  src: string;
  initials: string;
}

/** One rail: as built (`BuiltPicker`) or as `loadPickerRail` answers for another state. */
export interface PickerRail {
  /** The tiles, server markup. */
  tiles: ReactNode;
  /** The tiles as data — what a Shuffle deals from, and the marks a pick fills its socket with. */
  items: Mark[];
  hasMore: boolean;
  /** Name + handle per speaker tile, for the web lane's "already on dLogos?" gate. */
  matchTexts: string[];
}

/** `loadPickerMarks`: a socket's mark per slug; null for a slug that names no one. */
export interface PickerMarks {
  speaker: Mark | null;
  show: Mark | null;
}

/** `loadPickerPair`: the made pair's live part, and both sides' marks (a deep link's sockets). */
export interface PickerPair {
  /** Each side's mark, as the server resolved the URL's slugs (null for one that names no one). */
  marks: PickerMarks;
  /** The voter line; null without a whole pair. */
  payoff: Payoff | null;
  fans: Fan[];
  /** The server's pledge offer (C1): Vote now goes straight to Pledge. */
  pledgeOffered: boolean;
  /** What the layout's rail charts for this pair (`FlowRail`). */
  railFacts: RailFacts;
}

/** A socket's hole: the URL's mark, its image (over the socket's box) and its name (under it). */
export interface SocketSlot {
  art: ReactNode;
  name: ReactNode;
}

/**
 * The flow page's per-request holes for the URL it was served for (`PickerHoles.tsx`), passed
 * through `BuiltPicker` untouched: each named socket's mark and the made pair's voter line.
 */
export interface PickerSlots {
  speaker: SocketSlot;
  show: SocketSlot;
  payoff: ReactNode;
  /** The URL's pair's Vote now, until the stage draws its own for that pair. */
  vote?: ReactNode;
}

interface PickerStageProps {
  speakerRail: PickerRail;
  showRail: PickerRail;
  /** Real nominations the EMPTY sockets rotate through, each with its own Vote now. */
  teaser: TeaserPair[];
  /** The landing hero's picker: picks, search and tabs stay on the landing (its URL) and only Vote
   *  now enters the flow; no Favorites tab (nobody has picked anything yet) and floating rail heads. */
  hero?: boolean;
  /** The flow's `/nominate` only: the page's holes for its URL's pair. */
  slots?: PickerSlots;
}

const NO_TEASER: TeaserPair[] = [];
const NO_MARKS: Record<Side, string | null> = { speaker: null, show: null };
const EMPTY: FlowUrlState = parseFlowUrl({}, "vote");

const queryOf = (href: string) => href.split("?")[1] ?? "";

/** The picker's state on the landing: its own params only (a pair, the rails); the rest belongs to the flow. */
function landingState(params: URLSearchParams): FlowUrlState {
  const url = parseFlowUrl(params);
  return { ...parseFlowUrl({}), guest: url.guest, podcast: url.podcast, web: url.web, speakerRail: url.speakerRail, showRail: url.showRail };
}

/** The landing's URL with a picker state: its picker params set or removed, every other param kept. */
function landingHref(next: FlowUrlState): string {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(pickerPatch(next))) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

/** What a rail's list depends on: one list per key. */
const listKey = (rail: RailState) => JSON.stringify([rail.tab, rail.query, rail.category, rail.pages, rail.tab === "favorites" ? rail.favorites : []]);
const BUILT_LIST = listKey(EMPTY.speakerRail);

const railReadKey = (side: Side, hero: boolean, rail: RailState) => `rail:${side}:${hero ? "hero" : "flow"}:${listKey(rail)}`;

/** A list already on hand for this rail state: the built one, or one `loadPickerRail` answered. */
function listOnHand(side: Side, hero: boolean, rail: RailState, built: PickerRail): PickerRail | null {
  if (listKey(rail) === BUILT_LIST) return built;
  return reads.valueOf(reads.peek<PickerRail | null>(railReadKey(side, hero, rail))) ?? null;
}

/*
 * The Favorites tab's list re-reads on every pick (the pick joins the tab): the list it showed
 * stays on screen meanwhile, per rail state apart from the picks.
 */
const favoritesShown = new Map<string, PickerRail>();
const apartFromPicks = (side: Side, hero: boolean, rail: RailState) => railReadKey(side, hero, { ...rail, favorites: [] });

/** A rail as it is on screen for the URL's rail state, with its loading state. */
interface RailNow extends PickerRail {
  key: string;
  loadingMore: boolean;
}

function railNow(side: Side, hero: boolean, rail: RailState, built: PickerRail, reading: boolean): RailNow {
  const key = listKey(rail);
  if (!reading || key === BUILT_LIST) return { ...built, key, loadingMore: false };
  const only = side === "speaker" ? { ...EMPTY, speakerRail: rail } : { ...EMPTY, showRail: rail };
  const ask = async () => {
    const answer = await loadPickerRail(side, queryOf(flowHref(only)), hero);
    if (answer && rail.tab === "favorites") favoritesShown.set(apartFromPicks(side, hero, rail), answer);
    return answer;
  };
  const entry = reads.read(railReadKey(side, hero, rail), ask, null);
  const settled = entry.status === "fulfilled";
  // A further page keeps the pages already on screen, with "Loading more", until it lands.
  const more = rail.pages > 1 ? listOnHand(side, hero, { ...rail, pages: rail.pages - 1 }, built) : null;
  const before = more ?? (rail.tab === "favorites" ? (favoritesShown.get(apartFromPicks(side, hero, rail)) ?? null) : null);
  const now = entry.status === "fulfilled" ? entry.value : before;
  return {
    key,
    tiles: (
      <Suspense key={key} fallback={before ? before.tiles : <RailTilesSkeleton side={side} />}>
        <FetchedTiles entry={entry} side={side} />
      </Suspense>
    ),
    items: now?.items ?? [],
    hasMore: now?.hasMore ?? false,
    matchTexts: now?.matchTexts ?? [],
    loadingMore: !settled && more !== null,
  };
}

/** A fetched rail's tiles; a refused or failed read says so, never "nothing matches". */
function FetchedTiles({ entry, side }: { entry: reads.Read<PickerRail | null>; side: Side }) {
  const answer = use(entry);
  return answer ? answer.tiles : <RailTiles side={side} items={[]} searching={false} emptyCopy="" failed />;
}

/** A web-search pick's mark, from the URL (the vote re-validates it on the server). */
function webMark(web: WebPick): Mark {
  const src = /^https?:\/\//i.test(web.imageUrl) ? img(web.imageUrl) : "";
  return { key: `web:${web.personKey}`, name: web.name, src, initials: initialsOf(web.name) };
}

/** The layout rail's facts for a state without a whole pair: the journey, nothing to offer yet. */
const journeyFacts = (state: FlowUrlState): RailFacts => ({ entry: { kind: "nominate" }, guest: state.guest, web: state.web, podcast: state.podcast });

/** What a shuffle deals from: the tiles with a photo, since a run of initials reads as broken. */
function shufflePool(items: Mark[]): ShuffleFrame[] {
  const withArt = items.filter((i) => i.src);
  return withArt.length > 1 ? withArt : items;
}

function preloadImage(src: string) {
  if (!src) return;
  const image = new Image();
  image.src = src;
}

function markFromTile(el: HTMLElement): Mark | null {
  const key = el.dataset.pick;
  if (!key) return null;
  return {
    key,
    name: el.dataset.pickName ?? "",
    src: el.dataset.pickSrc ?? "",
    initials: el.dataset.pickInitials ?? "",
  };
}

/**
 * The flow's query from the router: on hydration, after a pick's own history entry, on Back and
 * Forward, after a link to this page (Reset). `useSearchParams` makes its boundary a request-time
 * hole (the step's route renders per request anyway), so the built picker around it stays in the
 * static shell. It reports the live URL, never a stale render's.
 */
function UrlSync({ onSearch }: { onSearch: (search: string) => void }) {
  const search = useSearchParams()?.toString() ?? "";
  useLayoutEffect(() => onSearch(window.location.search.slice(1)), [search, onSearch]);
  return null;
}

export function PickerStage({ speakerRail: builtSpeakers, showRail: builtShows, teaser, hero = false, slots }: PickerStageProps) {
  /*
   * The URL's query once known: null in the static HTML and the hydration render, which draw the
   * picker as built. Applied in a transition (page.md §5: nothing above a boundary updates
   * synchronously during hydration); the fan's own change sets it at once.
   */
  const [search, setSearch] = useState<string | null>(null);
  const onSearch = (next: string) => startTransition(() => setSearch(next));
  const reading = search !== null;
  const url = hero ? landingState(new URLSearchParams(search ?? "")) : parseFlowUrl(new URLSearchParams(search ?? ""), "vote");
  // Every settled read re-renders the stage (a mark, a list, the pair).
  useSyncExternalStore(reads.subscribe, reads.version, () => 0);
  // The pair's live part is read again on the next visit to the picker.
  useEffect(() => () => reads.forget("pair:"), []);
  /*
   * The landing hero reads its URL once, after hydration: its changes replace the entry (Back leaves
   * the page), and no `useSearchParams` hole is added to a page built whole at deploy.
   */
  useEffect(() => {
    if (hero) onSearch(window.location.search.slice(1));
  }, [hero, onSearch]);

  /*
   * The page's holes (`slots`, the flow's /nominate only) drew the pair of the URL the page was
   * served for into the built picker, and their answer seeds the reads (`PublishPickerAnswer`). The
   * slots stay on screen for that pair, and nothing is asked for it, until the fan moves off it (a
   * pick, a clear, a Shuffle, a drag) or the holes could not answer; from then on the stage draws
   * the sockets and the voter line itself. `slotKey`: undefined until the URL is known, then the
   * URL's pair (`pickerPairQuery`) while the slots lead, null once they never will again.
   */
  const [slotKey, setSlotKey] = useState<string | null | undefined>(slots ? undefined : null);
  const pairNow = pickerPairQuery(url);
  let liveKey = slotKey === undefined && reading ? pairNow || null : slotKey;
  const served = liveKey ? reads.valueOf(reads.peek<PickerPair | null>(reads.servedKey(liveKey))) : undefined;
  if (liveKey && (liveKey !== pairNow || served === null)) liveKey = null;
  if (reading && liveKey !== slotKey) setSlotKey(liveKey);
  /** The slots on screen: before the URL is known (the static HTML, hydration), then for the URL's own pair. */
  const shown = slots && liveKey !== null ? slots : undefined;
  /** The URL's pair is the page's and its holes have not answered yet: its sockets pulse in the slots, nothing is asked. */
  const waiting = reading && shown !== undefined && served === undefined;

  const router = useRouter();
  const reduced = useReducedMotion();
  const { flier, fly } = useFlier(reduced);

  /* ── The URL's state, applied ────────────────────────────────────── */

  const speakerList = railNow("speaker", hero, url.speakerRail, builtSpeakers, reading);
  const showList = railNow("show", hero, url.showRail, builtShows, reading);

  /** A mark on hand: a tile on screen (or built), or one of the fan's own earlier picks. */
  const onHand = (side: Side, key: string) =>
    (side === "speaker" ? [...speakerList.items, ...builtSpeakers.items] : [...showList.items, ...builtShows.items]).find((m) => m.key === key) ??
    reads.recallMark(side, key);
  const askGuest = reading && !url.web && url.guest && !onHand("speaker", url.guest) ? url.guest : null;
  const askPodcast = reading && url.podcast && !onHand("show", url.podcast) ? url.podcast : null;
  // An answered mark is kept under the URL's slug, so a later pick on the other side never asks again.
  const keepMarks = (marks: PickerMarks | null | undefined) => {
    if (askGuest && marks?.speaker) reads.rememberMark("speaker", marks.speaker, askGuest);
    if (askPodcast && marks?.show) reads.rememberMark("show", marks.show, askPodcast);
  };
  /*
   * A URL naming both sides asks ONE action, the pair's, whose answer carries the marks too (Server
   * Actions run one at a time, so a separate marks call would hold the pair back). A URL naming one
   * side asks only that side's mark.
   */
  const bothNamed = reading && hasPair(url);
  const pairQuery = bothNamed ? pairNow : null;
  const askPair = async (query: string) => {
    const answer = await loadPickerPair(query);
    keepMarks(answer?.marks);
    return answer;
  };
  const askMarks = async () => {
    const marks = await loadPickerMarks(askGuest, askPodcast);
    keepMarks(marks);
    return marks;
  };
  // Once the page's holes answered, these find their answer seeded under the same keys: no call.
  const pairEntry = pairQuery !== null && !waiting ? reads.read(reads.pairKey(pairQuery), () => askPair(pairQuery), null) : null;
  const marksEntry = !bothNamed && !waiting && (askGuest || askPodcast) ? reads.read(reads.marksKey(askGuest, askPodcast), askMarks, null) : null;
  /** The made pair's live part: undefined while on its way, null when it could not be read. */
  const pair = reads.valueOf(pairEntry);
  const marksFrom = marksEntry ?? pairEntry;
  const asking = (askGuest !== null || askPodcast !== null) && (waiting || (marksFrom !== null && marksFrom.status !== "fulfilled"));
  const asked = marksEntry ? reads.valueOf(marksEntry) : pair?.marks;
  const urlSpeaker = url.web ? webMark(url.web) : url.guest ? (onHand("speaker", url.guest) ?? asked?.speaker ?? null) : null;
  const urlShow = url.podcast ? (onHand("show", url.podcast) ?? asked?.show ?? null) : null;
  const speakerAsking = askGuest !== null && asking;
  const showAsking = askPodcast !== null && asking;

  /** The URL's state with a slug that names no one dropped: that side opens empty, as the server's would. */
  const state: FlowUrlState = {
    ...url,
    guest: !url.web && (urlSpeaker || speakerAsking) ? url.guest : null,
    podcast: urlShow || showAsking ? url.podcast : null,
  };

  /** The layout rail's facts for this URL, once known (the flow only). */
  const facts: RailFacts | undefined =
    hero || !reading || speakerAsking || showAsking || waiting
      ? undefined
      : pairEntry === null
        ? journeyFacts(state)
        : pair === undefined
          ? undefined
          : (pair?.railFacts ?? journeyFacts(state));

  /*
   * While a tile is in the air its socket keeps what it showed at takeoff, and the voter line the
   * pair's: the mark lands with the flight, not before it.
   */
  const [holding, setHolding] = useState<{ side: Side; mark: Mark | null; pair: PickerPair | null } | null>(null);
  const speaker = holding?.side === "speaker" ? holding.mark : urlSpeaker;
  const show = holding?.side === "show" ? holding.mark : urlShow;
  const speakerLoading = holding?.side !== "speaker" && speakerAsking;
  const showLoading = holding?.side !== "show" && showAsking;

  const [focused, setFocused] = useState<Side | null>(null);
  const [mobileSide, setMobileSide] = useState<Side>("speaker");
  const [landing, setLanding] = useState<Side | null>(null);
  const [popKey, setPopKey] = useState(0);
  const [pulse, setPulse] = useState<{ side: Side; n: number } | null>(null);
  const [drag, setDrag] = useState<{ side: Side; mark: Mark } | null>(null);
  const [dragOver, setDragOver] = useState<Side | null>(null);
  const [onboarding, setOnboarding] = useState(false);

  /*
   * The search fields lead while the fan types; the URL follows once typing pauses. A search the
   * URL brings on its own (a reload, Back) fills the field.
   */
  const [speakerQuery, setSpeakerQuery] = useState("");
  const [showQuery, setShowQuery] = useState("");
  const [urlQueries, setUrlQueries] = useState({ speaker: "", show: "" });
  if (urlQueries.speaker !== state.speakerRail.query || urlQueries.show !== state.showRail.query) {
    if (urlQueries.speaker !== state.speakerRail.query) setSpeakerQuery(state.speakerRail.query);
    if (urlQueries.show !== state.showRail.query) setShowQuery(state.showRail.query);
    setUrlQueries({ speaker: state.speakerRail.query, show: state.showRail.query });
  }

  const speakerShapeRef = useRef<HTMLSpanElement>(null);
  const showShapeRef = useRef<HTMLSpanElement>(null);
  const speakerInputRef = useRef<HTMLInputElement>(null);
  const showInputRef = useRef<HTMLInputElement>(null);
  const voteRef = useRef<HTMLAnchorElement>(null);
  const landTimer = useRef<number>(undefined);
  const pulseTimer = useRef<number>(undefined);

  const complete = speaker !== null && show !== null;
  const active = activeSide(speaker as LiveSpeaker | null, show as LiveShow | null, focused);

  useEffect(
    () => () => {
      window.clearTimeout(landTimer.current);
      window.clearTimeout(pulseTimer.current);
    },
    [],
  );

  /**
   * A state change, applied at once and written to the URL without a server render: a pick is a
   * history entry in the flow; list state, and every change on the landing hero, replaces it.
   */
  const navigate = (next: FlowUrlState, mode: "push" | "replace") => {
    const href = hero ? landingHref(next) : flowHref(next);
    setSearch(queryOf(href));
    if (mode === "push" && !hero) window.history.pushState(null, "", href);
    else window.history.replaceState(null, "", href);
  };

  const focusRail = (side: Side) => {
    setMobileSide(side);
    const input = side === "speaker" ? speakerInputRef.current : showInputRef.current;
    if (!input) return;
    if (window.innerWidth <= STACKED_MAX_WIDTH) {
      requestAnimationFrame(() => input.scrollIntoView({ block: "center", behavior: "auto" }));
    }
    input.focus({ preventScroll: true });
    setPulse((p) => ({ side, n: (p?.n ?? 0) + 1 }));
    window.clearTimeout(pulseTimer.current);
    pulseTimer.current = window.setTimeout(() => setPulse(null), PULSE_MS);
  };

  const settle = (side: Side) => {
    setLanding(side);
    window.clearTimeout(landTimer.current);
    landTimer.current = window.setTimeout(() => setLanding(null), FLIGHT_SETTLE_MS);
  };

  /**
   * A pairing made BY HAND: the pop, and the keyboard handed to Vote now (a
   * frame later, once the button exists). A shuffle's landing pops too but
   * leaves focus on Shuffle, so pressing it again deals again.
   */
  const pairedByHand = () => {
    setPopKey((k) => k + 1);
    requestAnimationFrame(() => voteRef.current?.focus({ preventScroll: true }));
  };

  /* ── Shuffle + Lock ─────────────────────────────────────────────── */

  /*
   * Which sides the next Shuffle keeps. A side filled by hand (a tap, a drop, a
   * web pick, or the pick the page opened with) is locked: the fan chose it, so
   * Shuffle deals around it. A side the Shuffle filled is unlocked, so pressing
   * again keeps dealing. A Lock/Unlock tap overrides that for the mark it was
   * pressed on. Derived, not synced: no effect keeps two states in step.
   */
  const [shuffled, setShuffled] = useState<Record<Side, string | null>>(NO_MARKS);
  const [lockTaps, setLockTaps] = useState<Record<Side, { key: string; on: boolean } | null>>({ speaker: null, show: null });
  const lockedFor = (side: Side, mark: Mark | null) => {
    if (!mark) return false;
    const tap = lockTaps[side];
    return tap && tap.key === mark.key ? tap.on : shuffled[side] !== mark.key;
  };
  const held: Record<Side, boolean> = { speaker: lockedFor("speaker", speaker), show: lockedFor("show", show) };
  const toggleLock = (side: Side) => {
    const mark = side === "speaker" ? speaker : show;
    if (mark) setLockTaps((t) => ({ ...t, [side]: { key: mark.key, on: !held[side] } }));
  };
  /** A pick by hand clears the shuffle's claim on that side. */
  const markHandPicked = (side: Side) => setShuffled((m) => (m[side] === null ? m : { ...m, [side]: null }));

  const commitShuffle = (landed: ShuffleLanding) => {
    const next: FlowUrlState = {
      ...state,
      ...(landed.speaker ? { guest: landed.speaker.key, web: null } : {}),
      ...(landed.show ? { podcast: landed.show.key } : {}),
    };
    if (landed.speaker) reads.rememberMark("speaker", landed.speaker);
    if (landed.show) reads.rememberMark("show", landed.show);
    setShuffled((m) => ({ speaker: landed.speaker?.key ?? m.speaker, show: landed.show?.key ?? m.show }));
    setFocused(null);
    // Every shuffle landing is a fresh pairing, so it gets the pop too.
    if ((landed.speaker ?? speaker) && (landed.show ?? show)) setPopKey((k) => k + 1);
    navigate(next, "push");
  };
  const shuffle = useShuffle(commitShuffle, settle);

  const spinInput: Partial<Record<Side, ShuffleSideInput>> = {
    speaker: held.speaker ? undefined : { items: shufflePool(speakerList.items), currentKey: speaker?.key ?? null },
    show: held.show ? undefined : { items: shufflePool(showList.items), currentKey: show?.key ?? null },
  };
  /*
   * Every unlocked side must have someone new to deal, not just one of them —
   * otherwise a press fills half the pair and leaves the other socket empty.
   */
  const unheld = (["speaker", "show"] as Side[]).filter((side) => spinInput[side]);
  const canShuffle =
    unheld.length > 0 &&
    unheld.every((side) => {
      const input = spinInput[side] as ShuffleSideInput;
      return input.items.some((i) => i.key !== input.currentKey);
    });

  const runShuffle = () => {
    const landingAt = shuffle.start(spinInput, { reduced });
    if (!landingAt) return;
    // The flicker plays in the stage's own sockets: the page's slots step aside for good.
    setSlotKey(null);
    // The socket shows a bigger render than the tile; fetch it during the flicker.
    if (landingAt.speaker) preloadImage(optimizedImageSrc(landingAt.speaker.src, SOCKET_IMAGE_W));
    if (landingAt.show) preloadImage(optimizedImageSrc(landingAt.show.src, SOCKET_IMAGE_W));
    captureEvent(ANALYTICS_EVENTS.nominations.shuffle, {
      surface: hero ? "landing_hero" : "nominate_flow",
      locked_speaker: held.speaker,
      locked_show: held.show,
    });
  };

  /* ── Picks ──────────────────────────────────────────────────────── */

  /** The URL a pick writes: the pair, plus the pick in that side's session favorites. */
  const stateWithPick = (side: Side, mark: Mark, web: FlowUrlState["web"] = null): FlowUrlState =>
    side === "speaker"
      ? {
          ...state,
          guest: web ? null : mark.key,
          web,
          speakerRail: web ? state.speakerRail : withFavorite(state.speakerRail, mark.key),
        }
      : { ...state, podcast: mark.key, showRail: withFavorite(state.showRail, mark.key) };

  const commitPick = (side: Side, mark: Mark, web: FlowUrlState["web"] = null) => {
    shuffle.cancel();
    markHandPicked(side);
    reads.rememberMark(side, mark);
    settle(side);
    setFocused(side === "speaker" ? "show" : "speaker");
    if (side === "speaker" ? show : speaker) pairedByHand();
    navigate(stateWithPick(side, mark, web), "push");
  };

  const pick = (side: Side, mark: Mark, artEl: Element | null, web: FlowUrlState["web"] = null) => {
    shuffle.cancel();
    markHandPicked(side);
    reads.rememberMark(side, mark);
    const shape = side === "speaker" ? speakerShapeRef.current : showShapeRef.current;
    // The clone wears the exact image the tile is showing (already decoded).
    const flightSrc = artEl?.querySelector("img")?.currentSrc || mark.src;
    setHolding({ side, mark: side === "speaker" ? speaker : show, pair: complete ? (pair ?? null) : null });
    // The URL (and the pair's live read) changes NOW, under the flight, so the round trip hides in it.
    navigate(stateWithPick(side, mark, web), "push");
    const other = side === "speaker" ? show : speaker;
    fly(artEl, shape, { src: flightSrc, fallback: mark.initials, shape: side === "speaker" ? "face" : "plate" }, () => {
      setHolding(null);
      settle(side);
      setFocused(side === "speaker" ? "show" : "speaker");
      // Hand the fan to the half they still owe, never once the pair is done.
      if (other) pairedByHand();
      else focusRail(side === "speaker" ? "show" : "speaker");
    });
  };

  const clear = (side: Side) => {
    shuffle.cancel();
    navigate(side === "speaker" ? { ...state, guest: null, web: null } : { ...state, podcast: null }, "push");
  };

  const setRail = (side: Side, patch: Partial<RailState>) => {
    // The fan's own typing: the field keeps what they typed (the URL holds it trimmed).
    if (patch.query !== undefined) setUrlQueries((q) => ({ ...q, [side]: (patch.query as string).trim() }));
    navigate(withRail(state, side, patch), "replace");
  };

  /** Tiles are server markup; one listener per rail resolves which was tapped. */
  const onRailClick = (side: Side, e: React.MouseEvent) => {
    // The Favorites tab's "Pick your favorites" (server markup too).
    if ((e.target as Element).closest("[data-favorites-cta]")) {
      setOnboarding(true);
      return;
    }
    const tile = (e.target as Element).closest<HTMLElement>("[data-pick]");
    const mark = tile && markFromTile(tile);
    if (!tile || !mark) return;
    pick(side, mark, tile.querySelector("[data-art]"));
  };

  const onRailDragStart = (side: Side, e: React.DragEvent) => {
    const tile = (e.target as Element).closest<HTMLElement>("[data-pick]");
    const mark = tile && markFromTile(tile);
    if (!mark) return;
    // A payload is required or Firefox refuses to start the drag.
    e.dataTransfer.setData("text/plain", mark.name);
    e.dataTransfer.effectAllowed = "copy";
    setDrag({ side, mark });
    // The sockets say "Drag to drop" in their own markup: the page's slots step aside for good.
    setSlotKey(null);
  };

  const endDrag = () => {
    setDrag(null);
    setDragOver(null);
  };

  /** A dropped tile commits WITHOUT the flight: the fan's hand already moved it. */
  const dropOn = (side: Side) => {
    if (drag && drag.side === side) commitPick(side, drag.mark);
    endDrag();
  };

  const webEnabled = WEB_SEARCH_ON && speaker === null && !speakerLoading && !hasCloseLocalMatch(speakerQuery, speakerList.matchTexts);
  const webState = useWebPeople(speakerQuery, webEnabled);

  const pickWebPerson = (person: CachedWebPerson, artEl: Element | null) => {
    const src = person.image_url && /^https?:\/\//i.test(person.image_url) ? person.image_url : "";
    const mark: Mark = { key: `web:${person.person_key}`, name: person.name, src: src ? img(src) : "", initials: initialsOf(person.name) };
    pick("speaker", mark, artEl, {
      searchId: webState.searchId,
      personKey: person.person_key,
      name: person.name,
      imageUrl: src,
    });
  };

  /*
   * The teaser runs only while BOTH sockets are empty (the Pages PairStage's
   * rule): once the fan picks a side the pairing is theirs.
   */
  const empty = !speaker && !show && !speakerLoading && !showLoading;
  const teasing = teaser.length > 0 && !reduced;
  const rotation = useTeaserRotation(teasing && empty && !shuffle.running ? teaser : NO_TEASER);
  const teaserPair = teasing ? rotation.current : null;
  /**
   * The teaser's Vote now: the step after the vote by the page's offer for the pair (`TeaserOffers`;
   * pending until published), with the fan's `back` / `auth` in the flow (built at deploy without them).
   */
  const teaserOffer = useTeaserOffer(teaserPair?.offerKey ?? null);
  const teaserBuilt = teaserPair && teaserOffer !== undefined ? (teaserOffer ? teaserPair.pledgeHref : teaserPair.voteHref) : null;
  const teaserHref = teaserBuilt ? (hero ? teaserBuilt : withPassThrough(teaserBuilt, state)) : null;
  const teaserOn = teasing && rotation.visible && empty && !shuffle.running;

  const hasSpeaker = speaker !== null || speakerLoading;
  const hasShow = show !== null || showLoading;
  const prompt = !hasSpeaker && !hasShow
    ? "Pick a speaker, then pick the show."
    : !hasShow
      ? "Now the show."
      : !hasSpeaker
        ? "Now the speaker."
        : "Vote now, or shuffle for another.";

  /**
   * Vote now on the made pair: the step the server opens after the vote, by its answer for this
   * very pair (`stepAfterVote`: Pledge when offered, else Shape). Pending (disabled, pulsing) while a
   * pick is in the air or that answer is on its way; a pair whose answer failed takes the door.
   */
  const voteReady = !holding && pair !== undefined;
  const voteHref = flowHref(stepAfterVote({ ...state, back: hero ? LANDING : state.back }, Boolean(pair?.pledgeOffered)));
  // In the flow, Vote now's page is prefetched whole once the server's answer for the pair on screen
  // is in (page.md §11): Pledge or Shape, as the link goes. Not while a tile flies or a shuffle
  // deals (a passing pair's prefetch is dropped before its turn), and not on the landing hero.
  useNextStepPrefetch(!hero && complete && voteReady && !shuffle.running ? voteHref : null);

  return (
    <div className={s.stage}>
      {hero ? null : (
        // Takes no space: hands the flow's query to the stage.
        <Suspense fallback={null}>
          <UrlSync onSearch={onSearch} />
        </Suspense>
      )}
      {facts ? <PublishFlowRail railKey={railKey(url)} facts={facts} /> : null}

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

      <Rail
        side="speaker"
        label="Speakers"
        placeholder="Search by name or X handle (e.g. @naval)"
        searchLabel="Search speakers"
        query={speakerQuery}
        onQuery={setSpeakerQuery}
        onQuerySettled={(query) => setRail("speaker", { query })}
        rail={state.speakerRail}
        onRail={(patch) => setRail("speaker", patch)}
        list={speakerList}
        settled={hasSpeaker}
        inputRef={speakerInputRef}
        mobileHidden={mobileSide !== "speaker"}
        pulse={pulse?.side === "speaker"}
        pulseKey={pulse?.n ?? 0}
        onClick={(e) => onRailClick("speaker", e)}
        onDragStart={(e) => onRailDragStart("speaker", e)}
        onDragEnd={endDrag}
        web={
          speakerQuery.trim() !== "" && (webState.loading || webState.searched) ? (
            <WebResults state={webState} onPick={pickWebPerson} />
          ) : null
        }
        hasTiles={speakerList.items.length > 0}
        hero={hero}
        controlsOnHover={hero && HERO_CONTROLS_ON_HOVER}
      />

      <div className={s.altar}>
        <div className={s.altarScrim} aria-hidden="true" />

        {/* The headline stays up once the pair is made: taking it away moved
            the marks a heading's height up the page at the exact moment the
            fan was looking at them. */}
        <h1 className={s.altarTitle}>
          <CyclingWord prefix="Make " words={HERO_WORDS} />
          <br />
          episodes happen.
        </h1>
        <p className={s.altarSub}>{prompt}</p>

        <div className={s.socketRow}>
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
            filled={speaker}
            loading={speakerLoading}
            slot={shown?.speaker}
            spin={shuffle.frames.speaker}
            lock={
              <SocketLock side="speaker" name={speaker?.name ?? null} on={held.speaker} running={shuffle.running} onToggle={toggleLock} />
            }
            active={active === "speaker" || (shuffle.frames.speaker !== null && !shuffle.landed.speaker)}
            landing={landing === "speaker"}
            onSelect={() => {
              setFocused("speaker");
              focusRail("speaker");
            }}
            onClear={() => clear("speaker")}
            shapeRef={speakerShapeRef}
            teaser={teasing ? { src: teaserPair?.speakerSrc ?? null, visible: teaserOn } : undefined}
            dropReady={drag?.side === "speaker"}
            dropOver={dragOver === "speaker"}
            onDragOver={(e) => {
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

          <div className={complete ? `${s.arrowSlot} ${s.arrowLive}` : s.arrowSlot} aria-hidden="true">
            <div className={complete ? `${s.arrowGlyph} ${s.arrowFire}` : s.arrowGlyph} key={popKey}>
              <BlinkerArrow size="lg" tone="gold" duration={complete ? 2600 : 5000} />
            </div>
          </div>

          <Socket
            kind="show"
            label="Pick a show"
            filled={show}
            loading={showLoading}
            slot={shown?.show}
            spin={shuffle.frames.show}
            lock={
              <SocketLock side="show" name={show?.name ?? null} on={held.show} running={shuffle.running} onToggle={toggleLock} />
            }
            active={active === "show" || (shuffle.frames.show !== null && !shuffle.landed.show)}
            landing={landing === "show"}
            onSelect={() => {
              setFocused("show");
              focusRail("show");
            }}
            onClear={() => clear("show")}
            shapeRef={showShapeRef}
            teaser={teasing ? { src: teaserPair?.showSrc ?? null, visible: teaserOn } : undefined}
            dropReady={drag?.side === "show"}
            dropOver={dragOver === "show"}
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

        {/* The voter line first, as context for the vote: the pair's live part, pulsing in its
            own place until it lands (the page's hole for the URL's own pair). Keyed on the pair:
            its count-up runs once per pair. */}
        <div className={s.payoffSlot}>
          {shown ? (
            shown.payoff
          ) : holding ? (
            holding.pair?.payoff ? <PayoffCard payoff={holding.pair.payoff} fans={holding.pair.fans} /> : null
          ) : complete && pairEntry ? (
            <Suspense key={pairQuery} fallback={<PayoffPulse />}>
              <PairPayoff entry={pairEntry} />
            </Suspense>
          ) : null}
        </div>

        {/* Then Vote now and Shuffle (each side's Lock sits under its name in the
            socket). Every slot is reserved, empty or not. Hidden, Vote now is
            out of the tab order and ignores the pointer. */}
        <div className={s.pairActions}>
          <div className={s.teaseVote} style={complete ? VOTE_FADE_STYLE : TEASER_FADE_STYLE}>
            {speaker && show ? (
              <div
                className={shuffle.running ? s.teaseVoteInner : `${s.teaseVoteInner} ${s.teaseVoteOn}`}
                aria-hidden={shuffle.running ? true : undefined}
              >
                {voteReady ? (
                  <SiteLink
                    ref={voteRef}
                    href={voteHref}
                    // No link prefetch: the stage prefetches this very page once the pair's answer is in (above).
                    prefetch={false}
                    scroll={false}
                    className={s.btnPrimary}
                    tabIndex={shuffle.running ? -1 : undefined}
                    aria-label={`Vote now: ${speaker.name} on ${show.name}`}
                    {...(hero ? { "data-track-action": "start_nomination", "data-track-surface": "hero" } : {})}
                  >
                    Vote now
                  </SiteLink>
                ) : (
                  <span className={`${s.btnPrimary} ${PENDING}`} role="link" aria-disabled="true" aria-busy="true" aria-label={`Vote now: ${speaker.name} on ${show.name}`}>
                    Vote now
                  </span>
                )}
              </div>
            ) : teaserPair ? (
              <div
                className={teaserOn ? `${s.teaseVoteInner} ${s.teaseVoteOn}` : s.teaseVoteInner}
                aria-hidden={teaserOn ? undefined : true}
              >
                {teaserHref ? (
                  <SiteLink
                    href={teaserHref}
                    // No prefetch: the next step's shell is a CDN hit, fetched on the tap.
                    prefetch={false}
                    scroll={false}
                    className={s.btnPrimary}
                    tabIndex={teaserOn ? undefined : -1}
                    aria-label={`Vote now: ${teaserPair.speakerName} on ${teaserPair.showName}`}
                    {...(hero
                      ? {
                          "data-track-action": "open_nomination",
                          "data-track-surface": "hero",
                          "data-track-props": JSON.stringify(teaserPair.trackProps),
                        }
                      : {})}
                    onPointerEnter={() => rotation.hold(true)}
                    onPointerLeave={() => rotation.hold(false)}
                    onFocus={() => rotation.hold(true)}
                    onBlur={() => rotation.hold(false)}
                  >
                    Vote now
                  </SiteLink>
                ) : (
                  <span
                    className={`${s.btnPrimary} ${PENDING}`}
                    role="link"
                    aria-disabled="true"
                    aria-busy="true"
                    aria-label={`Vote now: ${teaserPair.speakerName} on ${teaserPair.showName}`}
                    onPointerEnter={() => rotation.hold(true)}
                    onPointerLeave={() => rotation.hold(false)}
                  >
                    Vote now
                  </span>
                )}
              </div>
            ) : null}
            {/* Before the stage knows the URL's pair: the page's Vote now for it (a hole), in this same row. */}
            {shown && !(speaker && show) ? shown.vote : null}
          </div>

          <ShuffleControls
            onShuffle={runShuffle}
            canShuffle={canShuffle}
            running={shuffle.running}
          />
        </div>
      </div>

      <Rail
        side="show"
        label="Shows"
        placeholder="Search by show name (e.g. Lex Fridman)"
        searchLabel="Search shows"
        query={showQuery}
        onQuery={setShowQuery}
        onQuerySettled={(query) => setRail("show", { query })}
        rail={state.showRail}
        onRail={(patch) => setRail("show", patch)}
        list={showList}
        settled={hasShow}
        inputRef={showInputRef}
        mobileHidden={mobileSide !== "show"}
        pulse={pulse?.side === "show"}
        pulseKey={pulse?.n ?? 0}
        onClick={(e) => onRailClick("show", e)}
        onDragStart={(e) => onRailDragStart("show", e)}
        onDragEnd={endDrag}
        hero={hero}
        controlsOnHover={hero && HERO_CONTROLS_ON_HOVER}
      />

      {onboarding ? (
        <FavoritesOnboarding
          onDone={() => {
            setOnboarding(false);
            // The account's favorites are read on the server: re-read the tab (the viewer's copy).
            refreshPage(router);
          }}
        />
      ) : null}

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
            // eslint-disable-next-line @next/next/no-img-element -- a flying copy of the tile's already-loaded image
            <img src={flier.src} alt="" />
          ) : (
            <span className={s.tileFallback}>{flier.fallback}</span>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** The made pair's voter line, once its live part lands; nothing when it could not be read. */
function PairPayoff({ entry }: { entry: reads.Read<PickerPair | null> }) {
  const pair = use(entry);
  return pair?.payoff ? <PayoffCard payoff={pair.payoff} fans={pair.fans} /> : null;
}

/**
 * The category filter pill. Only its button ships with the picker: the menu (Radix's Popper,
 * `CategoryPopover`) loads on the first hover, focus or press, and a press opens it.
 */
const CategoryPopover = dynamic(() => import("./CategoryPopover").then((m) => m.CategoryPopover), {
  ssr: false,
  loading: () => <CategoryButton label="Categories" on={false} />,
});

function CategoryButton({ label, on, ...rest }: { label: string; on: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={on ? `${s.tabBtn} ${s.tabBtnOn}` : s.tabBtn} aria-haspopup="listbox" aria-expanded={false} {...rest}>
      {label}
      <ChevronDown size={13} strokeWidth={2.2} aria-hidden="true" />
    </button>
  );
}

function CategoryPill(props: { selected: string | null; onSelect: (next: string | null) => void; onOpenChange?: (open: boolean) => void }) {
  const [armed, setArmed] = useState<false | "ready" | "open">(false);
  if (armed) return <CategoryPopover {...props} initialOpen={armed === "open"} />;
  const current = CATEGORY_OPTIONS.find((o) => o.id === props.selected) ?? null;
  return (
    <div className={s.catWrap}>
      <CategoryButton
        label={current ? current.label : "Categories"}
        on={current !== null}
        onPointerEnter={() => setArmed("ready")}
        onFocus={() => setArmed("ready")}
        onClick={() => {
          setArmed("open");
          props.onOpenChange?.(true);
        }}
      />
    </div>
  );
}

/** One side of the stage — `SelectRail`'s head and scroller around server tiles. */
function Rail({
  side,
  label,
  placeholder,
  searchLabel,
  query,
  onQuery,
  onQuerySettled,
  rail,
  onRail,
  list,
  settled,
  inputRef,
  mobileHidden,
  pulse,
  pulseKey,
  onClick,
  onDragStart,
  onDragEnd,
  web,
  hasTiles = false,
  hero = false,
  controlsOnHover = false,
}: {
  side: Side;
  label: string;
  placeholder: string;
  searchLabel: string;
  query: string;
  onQuery: (next: string) => void;
  onQuerySettled: (next: string) => void;
  rail: RailState;
  onRail: (patch: Partial<RailState>) => void;
  /** The list for the URL's rail state: its tiles (pulsing while they load), whether more exist. */
  list: RailNow;
  settled: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  mobileHidden: boolean;
  pulse: boolean;
  pulseKey: number;
  onClick: (e: React.MouseEvent) => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  /** The "From the web" lane, only while it is running. */
  web?: React.ReactNode;
  /** The rail has dLogos tiles to show under the web lane. */
  hasTiles?: boolean;
  /** The landing hero's rails: floating heads, no Favorites tab. */
  hero?: boolean;
  /** Hide the head (search, tabs) until the rail is hovered (see pickerRail.module.css). */
  controlsOnHover?: boolean;
}) {
  const isFace = side === "speaker";
  const searching = query.trim() !== "";
  // An open category menu keeps a hover-revealed head open (see pickerRail.module.css).
  const [menuOpen, setMenuOpen] = useState(false);

  // The typed value leads; the URL follows once typing pauses.
  const settle = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(settle.current), []);
  const type = (next: string) => {
    onQuery(next);
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => onQuerySettled(next), SEARCH_DEBOUNCE_MS);
  };

  const inEndZone = useRef(false);
  useEffect(() => {
    inEndZone.current = false;
  }, [list.key]);
  /** Scrolled once: a still list from here on (`.railBodyStill`). */
  const [browsing, setBrowsing] = useState(false);
  const onBodyScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (!browsing) setBrowsing(true);
    const el = e.currentTarget;
    const nearEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - END_ZONE_PX;
    if (nearEnd && !inEndZone.current && list.hasMore && !list.loadingMore) onRail({ pages: rail.pages + 1 });
    inEndZone.current = nearEnd;
  };

  const pill = [s.searchPill];
  if (pulse) pill.push(pulseKey % 2 === 0 ? s.searchPopA : s.searchPopB);

  return (
    <section
      className={[s.rail, isFace ? s.railGold : s.railViolet, settled ? s.railSettled : "", mobileHidden ? s.railMobileHidden : "", controlsOnHover ? p.hoverRail : ""]
        .filter(Boolean)
        .join(" ")}
      aria-label={label}
    >
      <div
        className={[
          s.railHead,
          isFace ? "" : s.railHeadRight,
          hero ? s.railHeadFloat : "",
          // controlsOnHover: the controls reveal on hover of the rail, and stay open while searching
          // (or with the category menu open), so results are never left under a hidden field.
          controlsOnHover ? p.peek : "",
          controlsOnHover && (searching || menuOpen) ? p.peekOpen : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <span className={s.railLabel}>{label}</span>
        <div className={pill.join(" ")}>
          {pulse ? <span key={pulseKey} className={s.searchPulse} aria-hidden="true" /> : null}
          <Search size={17} strokeWidth={2.2} className={s.searchIcon} aria-hidden="true" />
          <input
            ref={inputRef}
            className={s.searchInput}
            type="search"
            value={query}
            placeholder={placeholder}
            onChange={(e) => type(e.target.value)}
            aria-label={searchLabel}
          />
          {searching ? (
            <button type="button" className={s.searchClear} onClick={() => type("")} aria-label="Clear search">
              <X size={13} strokeWidth={2.4} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className={s.tabRow}>
          <div className={s.tabGroup} role="tablist" aria-label={`Sort ${label.toLowerCase()}`}>
            {(hero ? ORDERED_TABS.filter((t) => t.id !== "favorites") : ORDERED_TABS).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={rail.tab === t.id}
                className={rail.tab === t.id ? `${s.tabBtn} ${s.tabBtnOn}` : s.tabBtn}
                onClick={() => onRail({ tab: t.id })}
              >
                {t.label}
              </button>
            ))}
          </div>
          <CategoryPill selected={rail.category} onSelect={(category) => onRail({ category })} onOpenChange={setMenuOpen} />
        </div>
      </div>

      <div
        className={[s.railBody, searching ? s.railBodyList : "", browsing ? s.railBodyStill : ""].filter(Boolean).join(" ")}
        onScroll={onBodyScroll}
        onClick={onClick}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
      >
        {/*
         * The web lane leads the list whenever it is running (SelectRail's rule).
         * It only runs when no dLogos result is plausibly the person
         * (lib/people-search/webPeopleGate.ts), so the tiles are near-miss names,
         * and the lane under them put the one right answer below the fold.
         */}
        {web}
        {web && hasTiles ? <p className={`${s.webHead} ${s.localHead}`}>On dLogos</p> : null}
        {list.tiles}
        {list.loadingMore ? (
          <p className={s.railXLoadMore} role="status">
            Loading more
          </p>
        ) : null}
      </div>
    </section>
  );
}

/** One half of the pairing — `Socket.tsx`: the teaser layer, and a Shuffle's flicker. Exported for its test. */
export function Socket({
  kind,
  teaser,
  spin,
  filled,
  loading = false,
  slot,
  active,
  landing,
  label,
  onSelect,
  onClear,
  shapeRef,
  dropReady,
  dropOver,
  onDragOver,
  onDragLeave,
  onDrop,
  lock,
}: {
  kind: Side;
  filled: Mark | null;
  /** The URL names this side but its mark is on its way (`loadPickerMarks`): the mark's own box, pulsing. */
  loading?: boolean;
  /**
   * The page's hole for this side (the flow's /nominate, the URL's own pair): drawn over the empty
   * socket, which it makes read as filled (CSS), instead of the socket's own mark or pulse. The
   * empty socket stays under it, so the static HTML (built for no URL) and every render up to the
   * fan's next pick keep one tree and the hole streams in place.
   */
  slot?: SocketSlot;
  active: boolean;
  landing: boolean;
  label: string;
  onSelect: () => void;
  onClear: () => void;
  shapeRef: RefObject<HTMLSpanElement | null>;
  dropReady: boolean;
  dropOver: boolean;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent) => void;
  teaser?: { src: string | null; visible: boolean };
  /** The face a Shuffle is flickering through, over whatever the socket holds.
   *  A plain <img>: the frames are the rails' own loaded tiles, and Art's
   *  skeleton would blink on every swap. */
  spin: ShuffleFrame | null;
  /** This side's Lock (SocketLock), right under the name. A sibling of the pick
   *  button, never inside it: a button cannot hold a button. */
  lock?: React.ReactNode;
}) {
  const classes = [s.socket, kind === "speaker" ? s.socketFace : s.socketShow];
  if (active) classes.push(s.socketActive);
  if (filled || loading) classes.push(s.socketFilled);
  if (landing) classes.push(s.socketLand);
  if (dropReady) classes.push(s.socketDropReady);
  if (dropOver) classes.push(s.socketDropOver);

  const empty = teaser ? (
    <TeaserLayer src={teaser.src} visible={teaser.visible} />
  ) : (
    <span className={s.socketQ} aria-hidden="true">
      ?
    </span>
  );

  return (
    <div className={classes.join(" ")} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}>
      <button
        type="button"
        onClick={onSelect}
        aria-label={filled ? `${label}: ${filled.name}. Choose a different one.` : label}
      >
        <span className={s.socketShape} ref={shapeRef}>
          {spin ? (
            spin.src ? (
              // eslint-disable-next-line @next/next/no-img-element -- a shuffle frame: an optimizer URL (optimizedImageSrc), swapped every few frames
              <img src={optimizedImageSrc(spin.src, SOCKET_IMAGE_W)} alt="" aria-hidden="true" />
            ) : (
              <span className={s.tileFallback}>{spin.initials}</span>
            )
          ) : slot ? (
            <>
              {empty}
              {slot.art}
            </>
          ) : filled ? (
            <Art src={filled.src} name={filled.initials} size={220} high />
          ) : loading ? (
            <Bone className="h-full w-full rounded-[inherit]" />
          ) : (
            empty
          )}
          <span className={s.socketEdge} aria-hidden="true" />
          <span className={s.socketRing} aria-hidden="true">
            <span className={s.socketSpin} />
          </span>
        </span>
        <span
          className={
            dropReady ? s.socketDropLabel : spin ? `${s.socketName} ${s.socketNameSpin}` : !slot && (filled || loading) ? s.socketName : s.socketLabel
          }
          // A name that changes ten times a second is noise to a screen reader.
          aria-hidden={spin ? true : undefined}
        >
          {dropReady
            ? "Drag to drop"
            : spin
              ? spin.name
              : slot
                ? label
                : filled
                  ? filled.name
                  : loading
                    ? <TextBone text={kind === "speaker" ? "A speaker's name" : "A show's name"} />
                    : label}
        </span>
        {/* The hole's name, in the name line's place (the label above steps aside, CSS). */}
        {slot ? slot.name : null}
      </button>
      {lock ? <div className={s.socketLockSlot}>{lock}</div> : null}
      {filled ? (
        <button type="button" className={s.socketClear} onClick={onClear} aria-label={`Clear ${filled.name}`}>
          <X size={14} strokeWidth={2.2} className={s.socketClearIcon} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

/**
 * "From the web" — `SelectRail`'s `WebResults`, verbatim. A failed or held-back
 * search says so (`notice`), never "nobody found": an outage must not read as
 * the person not existing.
 */
function WebResults({
  state,
  onPick,
}: {
  state: ReturnType<typeof useWebPeople>;
  onPick: (person: CachedWebPerson, artEl: Element | null) => void;
}) {
  const { people, loading, notice } = state;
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
                onClick={(e) => onPick(person, e.currentTarget.querySelector("[data-art]"))}
                aria-label={`Pick ${person.name} from the web`}
              >
                <span data-art="" className={s.webFace}>
                  <Art
                    src={person.image_url ? img(person.image_url) : ""}
                    name={initialsOf(person.name)}
                    size={48}
                  />
                </span>
                <span className={s.webLines}>
                  <span className={s.webName}>{person.name}</span>
                  {person.headline ? <span className={s.webHeadline}>{person.headline}</span> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
