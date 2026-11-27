import { entryStepFor, railFor, railStepFor, type FlowEntry, type RailTab, type Step } from "@/lib/nominate/logic";
import { withPledgeOffer } from "@/lib/nominate/journeyPledge";
import {
  AUTH_PARAM,
  asOnboardingMethod,
  withOnboarding,
  type OnboardingMethod,
} from "@/app/_shared/onboarding/trigger";
import { FLOW_PATH, FLOW_RETURNS, safeReturnPath, writeReturn, type FlowReturn } from "./flowReturn";

/**
 * THE WHOLE FLOW STATE, AS A URL.
 *
 * Every step is its own route (`STEP_ROUTES`), so each has a static shell; every other
 * fact that decides what renders lives in the query string, so the server renders any
 * state directly, every change is a history entry (Back walks the flow), and a reload
 * lands where the fan was. Pure — imported by both the server pages and the client
 * islands, so both build hrefs with one function.
 *
 * Params (all optional):
 *   entry            nominate | quick | voice | rally | voted | pledge | boost
 *   pledge=1         a voted entry that continues into the pledge step
 *   podcast, guest   the pair (podcast slug, profile slug — no X handles)
 *   door=1           on /nominate/comment: "the step after the vote"; the server puts the
 *                    pledge in front when the pair offers one (`resolveStep`)
 *   step             legacy only: `/nominate?step=X` redirects to X's route (`legacyStepHref`)
 *   st/sq/sc/sp      speaker rail: tab, search, category, pages loaded
 *   pt/pq/pc/pp      show rail: same
 *   sf/pf            this session's picks, newest last (the Favorites tab)
 *   ws/wk/wn/wi      a web-search speaker pick: search id, person key, name, image
 *   sig              the signature this flow just wrote (rally's ?ref= + voter #)
 *   pl / bo          the pledge / boost this flow just confirmed (its share card)
 *   back             where the fan came from: Close and the final exits return there
 *   ret              how an exit returns to `back` (`FlowReturn`), only with `back`: `history` steps
 *                    back even after a write, `reload` always navigates; absent, history only when
 *                    nothing was written (`islands/flowExit.ts`)
 *   card=voter       rally entry opened from the fan's own "Voter #N"
 *   view=record      voice entry opened on the recorder
 *   auth             a sign-up owed onboarding (`onboarding/trigger`): the flow never
 *                    opens it, it carries it to every exit (`exitHref`)
 */

export const ENTRY_KINDS = ["nominate", "quick", "voice", "rally", "voted", "pledge", "boost"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

/** A caller's override of how the flow's exits return to `back` (`ret`): `flowReturn.ts`. */
export { FLOW_RETURNS, type FlowReturn };

/**
 * The steps a URL can name. Pay is not one: paying is how the Pledge/Boost step
 * finishes (`railStepFor`), and a card form with a live SetupIntent / Checkout
 * session cannot be reloaded into, so it stays inside that step's island.
 */
export const ROUTE_STEPS = ["vote", "comment", "pledge", "boost", "backingComment", "rally", "done"] as const;
export type RouteStep = (typeof ROUTE_STEPS)[number];

/** The flow's own path: its first step (`flowReturn.ts`). */
export { FLOW_PATH };

/** THE STEP ↔ ROUTE MAP: every step is its own page, so each has a static shell. */
export const STEP_ROUTES: Readonly<Record<RouteStep, string>> = {
  vote: FLOW_PATH,
  comment: `${FLOW_PATH}/comment`,
  pledge: `${FLOW_PATH}/pledge`,
  boost: `${FLOW_PATH}/boost`,
  backingComment: `${FLOW_PATH}/backing-comment`,
  rally: `${FLOW_PATH}/rally`,
  done: `${FLOW_PATH}/done`,
};

/** The step a flow path is the route of, or null. */
export function routeStepOf(pathname: string): RouteStep | null {
  return ROUTE_STEPS.find((step) => STEP_ROUTES[step] === pathname) ?? null;
}

const TABS: RailTab[] = ["trending", "most", "favorites"];
const MAX_PAGES = 8;
const MAX_FAVORITES = 24;

export interface RailState {
  tab: RailTab;
  query: string;
  category: string | null;
  pages: number;
  favorites: string[];
}

export interface WebPick {
  searchId: string;
  personKey: string;
  name: string;
  imageUrl: string;
}

export interface FlowUrlState {
  entry: EntryKind;
  podcast: string | null;
  guest: string | null;
  web: WebPick | null;
  /** The route's step; null for a caller's link, which opens on the entry's own step. */
  step: RouteStep | null;
  /** "The step after the vote" on the comment route: a pledge the pair offers goes first. */
  door: boolean;
  speakerRail: RailState;
  showRail: RailState;
  /** A voted entry that also charts the pledge step. */
  votedPledge: boolean;
  sig: string | null;
  pledgeId: string | null;
  boostId: string | null;
  card: "voter" | null;
  view: "record" | null;
  /** A same-site path to return to (`safeReturnPath`), or null. */
  back: string | null;
  /** The caller's override of how an exit returns to `back`; null (or absent) for the default. */
  ret?: FlowReturn | null;
  /** A sign-up made in (or brought into) the flow, owed onboarding on the page it exits to. */
  auth: OnboardingMethod | null;
}

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

function read(params: Params, key: string): string | null {
  const v = params instanceof URLSearchParams ? params.get(key) : params[key];
  const one = Array.isArray(v) ? v[0] : v;
  const trimmed = (one ?? "").trim();
  return trimmed === "" ? null : trimmed;
}

function oneOf<T extends string>(value: string | null, allowed: readonly T[]): T | null {
  return value && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

function slugish(value: string | null): string | null {
  // Slugs only. A leading "@" is an X handle, which this route does not take.
  if (!value || value.startsWith("@")) return null;
  return value.toLowerCase();
}

function list(value: string | null): string[] {
  if (!value) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of value.split(",")) {
    const item = raw.trim();
    if (!item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out.slice(-MAX_FAVORITES);
}

function readRail(params: Params, p: "s" | "p"): RailState {
  const pages = Number(read(params, `${p}p`));
  return {
    tab: oneOf(read(params, `${p}t`), TABS) ?? "trending",
    query: read(params, `${p}q`) ?? "",
    category: read(params, `${p}c`),
    pages: Number.isInteger(pages) && pages > 1 ? Math.min(pages, MAX_PAGES) : 1,
    favorites: list(read(params, `${p}f`)),
  };
}

/** The state a URL names. On a step's page `route` is that step; without one the legacy `step` param is read. */
export function parseFlowUrl(params: Params, route: RouteStep | null = null): FlowUrlState {
  const ws = read(params, "ws");
  const wk = read(params, "wk");
  const wn = read(params, "wn");
  return {
    entry: oneOf(read(params, "entry"), ENTRY_KINDS) ?? "nominate",
    // `podcast_slug`: the retired wizard's param, still carried by the /podcasts/ask|rally|nominate redirects.
    podcast: slugish(read(params, "podcast") ?? read(params, "podcast_slug")),
    guest: slugish(read(params, "guest")),
    web: wk && wn ? { searchId: ws ?? "", personKey: wk, name: wn, imageUrl: read(params, "wi") ?? "" } : null,
    step: route ?? oneOf(read(params, "step"), ROUTE_STEPS),
    door: read(params, "door") === "1",
    speakerRail: readRail(params, "s"),
    showRail: readRail(params, "p"),
    votedPledge: read(params, "pledge") === "1",
    sig: read(params, "sig"),
    pledgeId: read(params, "pl"),
    boostId: read(params, "bo"),
    card: read(params, "card") === "voter" ? "voter" : null,
    view: read(params, "view") === "record" ? "record" : null,
    back: safeReturnPath(read(params, "back")),
    ret: oneOf(read(params, "ret"), FLOW_RETURNS),
    auth: asOnboardingMethod(read(params, AUTH_PARAM)),
  };
}

/** A return path we will navigate to (`flowReturn.ts`): same-site and path-only, never an open redirect. */
export { safeReturnPath };

function writeRail(q: URLSearchParams, p: "s" | "p", rail: RailState) {
  if (rail.tab !== "trending") q.set(`${p}t`, rail.tab);
  if (rail.query) q.set(`${p}q`, rail.query);
  if (rail.category) q.set(`${p}c`, rail.category);
  if (rail.pages > 1) q.set(`${p}p`, String(rail.pages));
  if (rail.favorites.length) q.set(`${p}f`, rail.favorites.join(","));
}

/**
 * Where a caller's link (no step) opens: the entry's own step. A quick or voted entry opens
 * on the step after the vote (`door`), which the server turns into Pledge when the pair
 * offers one, so the common pair (no pledge) lands without a redirect.
 */
function doorOf(state: FlowUrlState): { step: RouteStep; door: boolean } {
  switch (entryOf(state).kind) {
    case "quick":
    case "voted":
      return { step: "comment", door: true };
    case "voice":
      return { step: "comment", door: false };
    case "rally":
      return { step: "rally", door: false };
    case "pledge":
      return { step: "pledge", door: false };
    case "boost":
      return { step: "boost", door: false };
    default:
      return { step: "vote", door: false };
  }
}

/**
 * The canonical href for a state: its step's route plus the query. Defaults are omitted, so
 * equal states share one URL. `path` is a page that hosts the picker instead (the landing
 * hero, `/`), whose picks stay on that page until Vote now.
 */
export function flowHref(state: FlowUrlState, path?: string): string {
  const door = doorOf(state);
  const step = state.step ?? door.step;
  const q = new URLSearchParams();
  if (state.entry !== "nominate") q.set("entry", state.entry);
  if (state.votedPledge) q.set("pledge", "1");
  if (state.podcast) q.set("podcast", state.podcast);
  if (state.guest) q.set("guest", state.guest);
  if (state.web) {
    if (state.web.searchId) q.set("ws", state.web.searchId);
    q.set("wk", state.web.personKey);
    q.set("wn", state.web.name);
    if (state.web.imageUrl) q.set("wi", state.web.imageUrl);
  }
  if (step === "comment" && (state.step === null ? door.door : state.door)) q.set("door", "1");
  // Rail state only matters while the picker is on screen.
  if (path || resolveStep({ ...state, step }) === "vote") {
    writeRail(q, "s", state.speakerRail);
    writeRail(q, "p", state.showRail);
  }
  if (state.sig) q.set("sig", state.sig);
  if (state.pledgeId) q.set("pl", state.pledgeId);
  if (state.boostId) q.set("bo", state.boostId);
  if (state.card) q.set("card", state.card);
  if (state.view) q.set("view", state.view);
  writeReturn(q, state.back, state.ret);
  if (state.auth) q.set(AUTH_PARAM, state.auth);
  const qs = q.toString();
  const base = path ?? STEP_ROUTES[step];
  return qs ? `${base}?${qs}` : base;
}

/**
 * An old `/nominate?step=X…` link, on X's route with the same query; null when the URL names
 * no step. Every link built before the steps had routes keeps working.
 */
export function legacyStepHref(params: Params): string | null {
  const state = parseFlowUrl(params);
  return state.step ? flowHref(state) : null;
}

/** A flow href carrying the fan's `back` (with its `ret`) and `auth` where it was built without them (the picker built at deploy). */
export function withPassThrough(href: string, { back, ret, auth }: Pick<FlowUrlState, "back" | "ret" | "auth">): string {
  if (!back && !auth) return href;
  const [path, query = ""] = href.split("?");
  const q = new URLSearchParams(query);
  if (!q.has("back")) writeReturn(q, back, ret);
  if (auth && !q.has(AUTH_PARAM)) q.set(AUTH_PARAM, auth);
  return `${path}?${q.toString()}`;
}

/** The picker's own URL params: what a page hosting it (the landing hero) writes on its URL. */
export const PICKER_PARAMS = ["podcast", "guest", "ws", "wk", "wn", "wi", "st", "sq", "sc", "sp", "pt", "pq", "pc", "pp"] as const;

/** A picker state as a value for each of `PICKER_PARAMS` ("" for none): the hero's URL patch. */
export function pickerPatch(state: FlowUrlState): Record<(typeof PICKER_PARAMS)[number], string> {
  const q = new URLSearchParams(flowHref({ ...state, back: null }, "/").split("?")[1] ?? "");
  return Object.fromEntries(PICKER_PARAMS.map((key) => [key, q.get(key) ?? ""])) as Record<(typeof PICKER_PARAMS)[number], string>;
}

/**
 * Where an exit out of the flow goes (Close, the final hand-back, the dashboard
 * link): `href`, carrying the flow's `?auth=` so the `(app)` page it lands on
 * opens onboarding.
 */
export function exitHref(state: FlowUrlState, href: string): string {
  return withOnboarding(href, state.auth);
}

/**
 * The state once a vote is cast, standing on the profile it was cast for.
 *
 * A web-search pick is carried as ws/wk/wn/wi and becomes a real profile only at
 * the commit. Every step after the vote must name that profile: rebuilt from the
 * web params the speaker has no slug and no profile id, so the server cannot find
 * the fan's vote and Rally sends them back to the comment step (BLD-2544).
 */
export function onVotedProfile(state: FlowUrlState, votedFor: { slug: string | null } | null | undefined): FlowUrlState {
  const slug = slugish(votedFor?.slug ?? null);
  if (!state.web || !slug) return state;
  return { ...state, web: null, guest: slug };
}

/** A new pairing from scratch (Reset, "Start a new nomination"): keeps where Close returns to (and how) and the sign-up. */
export function restartHref(state: FlowUrlState): string {
  return flowHref({ ...parseFlowUrl({}), back: state.back, ret: state.ret, auth: state.auth });
}

/** A rail change. A new tab, query or category is a new list, so it restarts at page one. */
export function withRail(
  state: FlowUrlState,
  side: "speaker" | "show",
  patch: Partial<RailState>,
): FlowUrlState {
  const key = side === "speaker" ? "speakerRail" : "showRail";
  const current = state[key];
  const resets = patch.tab !== undefined || patch.query !== undefined || patch.category !== undefined;
  return { ...state, [key]: { ...current, ...(resets ? { pages: 1 } : {}), ...patch } };
}

/** Add a pick to that side's session favorites, newest last, no duplicates. */
export function withFavorite(rail: RailState, key: string): RailState {
  return { ...rail, favorites: [...rail.favorites.filter((k) => k !== key), key].slice(-MAX_FAVORITES) };
}

/**
 * The entry the URL asks for. Every entry but the full journey is a claim about
 * an existing pair, so one that arrives without a whole pair degrades to the
 * journey. The page then runs it through `resolveEntry` with the real pair, which
 * also degrades a pledge/boost the pair cannot carry.
 */
export function entryOf(state: FlowUrlState): FlowEntry {
  if (!hasPair(state)) return { kind: "nominate" };
  switch (state.entry) {
    case "quick":
      return { kind: "quick" };
    case "voice":
      return { kind: "voice", lockedView: state.view };
    case "rally":
      return { kind: "rally" };
    case "voted":
      return { kind: "voted", pledge: state.votedPledge };
    case "pledge":
      return { kind: "pledge" };
    case "boost":
      return { kind: "boost" };
    default:
      return { kind: "nominate" };
  }
}

/** What a step publishes for the layout's rail (`FlowRail`): the resolved entry and the pair it could resolve. */
export type RailFacts = { entry: FlowEntry; guest: string | null; web: WebPick | null; podcast: string | null };

/**
 * What the flow's rail is keyed on: the entry the URL asks for and its pair. `resolveEntry`
 * decides the rail from these two plus the pair's rows and the pledge offer, so two URLs with
 * one key chart one rail (`FlowRail` reuses the facts a step published for it).
 */
export function railKey(state: FlowUrlState): string {
  return JSON.stringify([entryOf(state), state.guest, state.web?.personKey ?? null, state.podcast]);
}

/** The rail a step charts and how far it can be walked, from the resolved entry and the URL. */
export function railModel(entry: FlowEntry, state: FlowUrlState, step: RouteStep) {
  const rail = railFor(entry);
  const locked = entry.kind !== "nominate";
  // Once money has moved, nothing before the step after it can be re-entered.
  const moneyAt = Math.max(rail.indexOf("pledge"), rail.indexOf("boost"));
  const afterMoney = moneyAt >= 0 ? moneyAt + 1 : rail.indexOf("rally");
  const entryRailIndex = Math.max(
    locked ? rail.indexOf(railStepFor(entryStepFor(entry), rail)) : 0,
    state.pledgeId || state.boostId ? afterMoney : 0,
    0,
  );
  // Where the rail can be walked back to: everything up to the current step, plus the step
  // after the vote once the picker holds a whole pair.
  const railIndex = step === "done" ? rail.length : rail.indexOf(railStepFor(step, rail));
  const reachedIndex = Math.max(railIndex, hasPair(state) && !locked ? rail.indexOf("vote") + 1 : -1);
  return { rail, locked, entryRailIndex, reachedIndex };
}

export function hasPair(state: FlowUrlState): boolean {
  return Boolean(state.podcast && (state.guest || state.web));
}

/**
 * The picker's pair part of a state, as a query (`podcast`, `guest` or a web pick, nothing else):
 * the key the picker's pair reads go by, in the browser (`PickerStage`) and in the page's holes
 * (`PickerHoles.tsx`) alike. Empty when the state names neither side.
 */
export function pickerPairQuery(state: FlowUrlState): string {
  const href = flowHref({ ...parseFlowUrl({}, "vote"), guest: state.web ? null : state.guest, web: state.web, podcast: state.podcast });
  return href.split("?")[1] ?? "";
}

/**
 * The step to render. The route's step wins when the pair supports it; a step that needs a
 * pair falls back to the picker (the full journey) rather than rendering a comment box
 * about half a pairing — `resolveEntry`'s rule. A step page whose answer differs redirects.
 */
export function resolveStep(state: FlowUrlState, entry: FlowEntry = entryOf(state)): RouteStep {
  if (!hasPair(state)) return "vote";
  const opening = entryStepFor(entry) as RouteStep;
  const step = state.step ?? opening;
  if (step === "done") return "done";
  const rail = railFor(entry);
  // The step after the vote (C1): the pledge goes first when the pair offers one.
  if (state.door && step === "comment" && rail.includes("pledge") && rail.indexOf("pledge") < rail.indexOf("comment")) {
    return "pledge";
  }
  /*
   * The picker hands off to Pledge (C1); a pair the server does not offer a pledge on
   * charts no Pledge step, so the hand-off lands on Shape, the step after it.
   */
  if (step === "pledge" && !rail.includes("pledge") && rail.includes("comment")) return "comment";
  // The post-pledge Shape step is drawn on the journey's Shape pip (`railStepFor`).
  const charted = railStepFor(step as Step, rail);
  if (!rail.includes(charted)) return opening;
  // A locked entry cannot walk back past the step it opened on: there is no
  // pair stage behind it (NominateFlow's `entryRailIndex`).
  if (entry.kind !== "nominate" && rail.indexOf(charted) < rail.indexOf(opening as Step)) {
    return opening;
  }
  return step;
}

/**
 * THE STEP AFTER THE VOTE, for a link whose caller knows the pair's pledge offer (C1): the step
 * the server opens there, by its own rule (`railFor` over `withPledgeOffer`, as `resolveFlow`
 * decides), so the link lands without a redirect. An offering pair links Pledge; any other links
 * Shape through the door (`door=1`), which redirects only when the server's answer changed after
 * the caller read it (and serves shared and old links, which know nothing). A state that does not
 * vote on a whole pair is returned as it is.
 */
export function stepAfterVote(state: FlowUrlState, offer: boolean): FlowUrlState {
  if (!hasPair(state)) return state;
  const rail = railFor(withPledgeOffer(entryOf(state), offer));
  const vote = rail.indexOf("vote");
  if (vote === -1) return state;
  return rail[vote + 1] === "pledge" ? { ...state, step: "pledge", door: false } : { ...state, step: "comment", door: true };
}

/**
 * THE ONE WAY A CALLER BUILDS A LINK INTO THE FLOW — the URL twin of
 * `useNominateFlow().open(config, entry)`. Callers: every page's flow link (cards, leaderboards,
 * the nomination page's `_lib/flowHrefs.ts`, the shell's CTA).
 *
 * `guest` must be the nominee's PROFILE SLUG; an X handle is refused (the route
 * does not resolve handles), and the entry then degrades to the picker exactly
 * as a stale link would. `returnTo` is usually the caller's own path, so Close
 * and the takeovers' final exits come back to it.
 *
 * `pledgeOffer` is the pair's pledge offer (the server's, `app/_shared/lib/pledgeOffers.ts`, or the
 * nomination page's `pledgeReady`): a quick or voted entry then links the step the server opens
 * (`stepAfterVote`). Without it the link takes the door, the safety net for links that cannot know.
 */
export function nominateFlowHref(options: {
  entry?: EntryKind;
  podcast?: string | null;
  guest?: string | null;
  /** A voted entry that continues into the pledge step (the caller's `pledgeCtaReady`). */
  pledge?: boolean;
  /** The pair's pledge offer, when the caller knows it (quick and voted entries). */
  pledgeOffer?: boolean;
  /** A rally entry opened from the fan's own ordinal. */
  voterCard?: boolean;
  /** A voice entry opened on the recorder (the Featured Videos CTA). */
  record?: boolean;
  returnTo?: string | null;
  /** How the exits return to `returnTo` (`ret`); omit for the default (history when nothing was written). */
  returnMode?: FlowReturn | null;
}): string {
  const base = parseFlowUrl(new URLSearchParams());
  const entry = options.entry ?? "nominate";
  const state: FlowUrlState = {
    ...base,
    entry,
    podcast: slugish(options.podcast ?? null),
    guest: slugish(options.guest ?? null),
    votedPledge: Boolean(options.pledge) && entry === "voted",
    card: options.voterCard ? "voter" : null,
    view: options.record ? "record" : null,
    back: safeReturnPath(options.returnTo),
    ret: options.returnMode ?? null,
  };
  const known = options.pledgeOffer !== undefined && (entry === "quick" || entry === "voted");
  return flowHref(known ? stepAfterVote(state, Boolean(options.pledgeOffer)) : state);
}
