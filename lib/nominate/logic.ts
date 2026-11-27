import type { LiveShow, LiveSpeaker, PairStatus } from "./liveData";

/**
 * The stage's two shapes now come from the live data layer. The old names are
 * kept as aliases so every component's `import type { Speaker }` still reads
 * naturally — what changed is where the facts come from, not what a speaker is.
 */
export type Speaker = LiveSpeaker;
export type Show = LiveShow;

/**
 * Every decision the stage makes, kept out of the components so the
 * interesting behaviour is testable without rendering: which side is next to
 * fill, what a search returns, whether a pairing already exists, and what the
 * payoff is allowed to claim.
 */

export type Side = "speaker" | "show";
export type Step =
  | "vote"
  | "comment"
  | "pledge"
  | "pay"
  | "boost"
  | "boostPay"
  | "backingComment"
  | "rally"
  | "done";

/**
 * Every step this flow can walk, IN ORDER.
 *
 * The order is load-bearing, not cosmetic: every entry's rail is a SUBSEQUENCE
 * of this array (NominateFlow's `railIndex` and the `reached` comparison both
 * index into it), so a new member has to be inserted where every rail stays in
 * order rather than appended. Pledge and Pay sit between Vote and Comment
 * because that is where they fall in the journey since 2026-10-07 (C1): Vote ·
 * Pledge · Shape · Rally, so the money is asked for while the vote is fresh and
 * Shape follows either way. That keeps ["vote","pledge","comment","rally"] and
 * ["vote","comment","rally"] both valid subsequences of one list. Boost and its
 * pay screen sit after them for the same reason: no rail charts pledge AND
 * boost, so their relative order only has to keep each family's own rail a
 * subsequence, and ["boost","boostPay","rally"] does.
 *
 * `backingComment` sits after BOTH money families and before Rally, which is the
 * only position that works: it is the comment step a fan is offered once their
 * pledge OR their boost has landed, so ["pledge","backingComment","rally"] and
 * ["boost","boostPay","backingComment","rally"] both have to stay subsequences.
 * Anywhere earlier and the boost rail runs backwards. On a journey rail, which
 * charts `comment` after the pledge, it is drawn on that Shape pip instead
 * (`railStepFor`), so the rail never shows two Shapes.
 */
export const STEPS: Step[] = [
  "vote",
  "pledge",
  "pay",
  "comment",
  "boost",
  "boostPay",
  "backingComment",
  "rally",
  "done",
];

/**
 * Labels for the progress rail: one term per concept, per docs/german-copy.md.
 * This is the ONE place a rail label is spelled out - the rail, its pips,
 * their aria-labels and the live-region announcement all read from this map,
 * for every entry (vote, pledge, boost). Picking the pair IS the vote.
 *
 * `pay` KEEPS A LABEL AND NEVER APPEARS ON A RAIL. Paying is not a stage of the
 * journey a fan is choosing between, it is how the Pledge stage finishes, so the
 * rail carries one "Pledge" entry the whole time (see `railFor` and
 * `railStepFor`). The label survives because the live region still announces the
 * step by name, and "Pledge" is what it announces on both.
 */
export const STEP_LABELS: Record<Step, string> = {
  vote: "Vote",
  comment: "Shape",
  pledge: "Pledge",
  pay: "Pay",
  boost: "Boost",
  boostPay: "Pay",
  /* Its own step, the same word on the rail: a fan is being asked to shape the
     conversation, and calling it anything else would invent a second name for
     one concept. */
  backingComment: "Shape",
  rally: "Rally",
  done: "Done",
};

/**
 * The rail entry a step is drawn under.
 *
 * Only `pay` maps to something other than itself: payment happens INSIDE the
 * Pledge step, so a fan on the card form is still on "Pledge" as far as the rail
 * and the announcement are concerned. Everything that indexes into a rail
 * (`railIndex`, `reached`) goes through this, or a fan on the pay step would
 * index to -1 and the rail would read as if no step were current.
 */
export function railStepFor(step: Step, rail?: Step[]): Step {
  if (step === "pay") return "pledge";
  // Boost's checkout screen is how the Boost step finishes, exactly as pay is
  // how Pledge does — one rail entry from the amount through the card form.
  if (step === "boostPay") return "boost";
  /*
   * The journey's Shape after a pledge (C1). The pledge wrote the vote, so the step
   * that follows attaches words to it (`backingComment`), but the rail charts ONE
   * Shape (`comment`) for the fan who pledged and the fan who skipped alike.
   */
  if (step === "backingComment" && rail?.includes("comment") && !rail.includes("backingComment")) return "comment";
  return step;
}

/*
 * `nextStep` / `prevStep` are GONE, and the pledge steps are why.
 *
 * They walked STEPS adjacency, which was the same thing as "the next step of this
 * journey" only while every entry walked the whole list. It no longer is: with
 * Pledge and Pay in the array, `prevStep("rally")` answers "pay", which is wrong
 * for three of the four entries, whose rails do not contain it. The flow has always
 * navigated by its RAIL (`railFor`, a subsequence of STEPS), and both helpers had
 * ZERO call sites outside their own test — so a helper that now returns a plausible
 * wrong answer is removed rather than restated around one. `isStepSubsequence` is
 * the property that actually matters, and it is pinned.
 */

/**
 * Which socket is next to fill, and therefore which one wears the marching
 * ants and which rail is live. An explicit focus wins so that tapping an
 * empty socket moves the ants there even when both are empty, matching the
 * production hero's behaviour (components/engage/PreviewHero.tsx).
 */
export function activeSide(
  speaker: Speaker | null,
  show: Show | null,
  focused: Side | null
): Side | null {
  if (focused === "speaker" && !speaker) return "speaker";
  if (focused === "show" && !show) return "show";
  if (!speaker) return "speaker";
  if (!show) return "show";
  return null;
}

function normalize(query: string): string {
  return query.trim().toLowerCase();
}

/**
 * Name or handle, case-insensitive, substring. An empty query filters nothing.
 *
 * A leading "@" is stripped, because handles are stored bare ("saylor") and
 * the field invites the prefixed form ("e.g. @naval"). Without this the
 * placeholder is a promise the filter breaks: typing exactly what it asks for
 * returns nothing.
 */
export function filterSpeakers(list: Speaker[], query: string): Speaker[] {
  const q = normalize(query).replace(/^@/, "");
  if (q === "") return list;
  return list.filter(
    (s) => s.name.toLowerCase().includes(q) || (s.handle ?? "").toLowerCase().includes(q)
  );
}

export function filterShows(list: Show[], query: string): Show[] {
  const q = normalize(query);
  if (q === "") return list;
  return list.filter((s) => s.name.toLowerCase().includes(q));
}

/** One person who already asked for a pairing: a face on the payoff card. */
export interface Fan {
  id: string;
  name: string;
  /** Raw profile image url; the caller proxies it. Empty when they have none. */
  imageUrl: string;
  initials: string;
}

export interface Payoff {
  /**
   * "join" when this nomination is already open, "first" when it is provably
   * not, and "unknown" when we have not been able to check.
   *
   * The third state is the one live data forced. Against a frozen array the
   * answer was always instant and always available, so "not found" and "not
   * checked" were the same thing. Against an endpoint they are not, and
   * collapsing them would make a failed request say "Nobody has asked for this
   * one yet" about a nomination that may have thousands of votes.
   */
  kind: "join" | "first" | "unknown";
  headline: string;
  /** The chip: the position this fan's vote would take. Null while unknown. */
  pill: string | null;
  line: string;
  /** Current real count. Null while unknown, 0 only when known to be nobody. */
  votes: number | null;
  /** The vote this fan would cast. Null while unknown. */
  yourVote: number | null;
  /** The real nomination page, when one exists. */
  href: string | null;
}

/**
 * The payoff sentence, derived rather than templated.
 *
 * Pair two names that already have an open nomination and the card states the
 * real count and which vote the fan would be casting. Pair anything else and
 * it states that nobody has asked yet. Both are true of production, and the
 * second is the more interesting half: 22 pairings exist, every other
 * combination of the two rails does not, so a single generic congratulation
 * would be inventing a number most of the time.
 */
export function payoffFromStatus(
  speaker: Speaker,
  show: Show,
  status: PairStatus | null
): Payoff {
  // No trailing period: the headline is a display name pair, not a sentence,
  // and the full stop read as one (review item 10).
  const headline = `${speaker.name} on ${show.name}`;

  /*
   * `null` is "not checked", which is a different sentence from either real
   * answer. It says what it knows — the pairing — and makes no claim about
   * demand, rather than filling the gap with a zero.
   */
  if (!status) {
    return {
      kind: "unknown",
      headline,
      votes: null,
      yourVote: null,
      href: null,
      pill: null,
      line: "Checking whether this one is already open.",
    };
  }

  const existing = status.exists ? { votes: status.votes, href: status.href } : null;
  /*
   * The chip carries the position and the line carries the context, and
   * neither repeats the other. They used to: the chip read "#891 your vote"
   * directly above a line ending "You would be vote 891", which is the same
   * fact stated twice in the same breath.
   */
  if (existing) {
    return {
      kind: "join",
      headline,
      votes: existing.votes,
      yourVote: existing.votes + 1,
      href: existing.href,
      pill: `You'd be voter #${(existing.votes + 1).toLocaleString("en-US")}`,
      line: `${existing.votes.toLocaleString("en-US")} fans have already asked for this.`,
    };
  }
  return {
    kind: "first",
    headline,
    votes: 0,
    yourVote: 1,
    href: null,
    pill: "You'd be voter #1",
    // Ankit's copy, verbatim (review item 3).
    line: "You'll be the first to champion this episode",
  };
}

/**
 * The rally link with the sharer's invite code attached.
 *
 * ?ref= is how a share is attributed back to the fan who made it (the engage
 * modal threads signature.invite_code the same way), so the rally entry must
 * carry it or the cutover silently breaks attribution. Appended with the right
 * separator for URLs that already carry a query, and never appended twice.
 */
export function withInviteRef(url: string, inviteCode?: string | null): string {
  if (!url || !inviteCode) return url;
  if (/[?&]ref=/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}ref=${encodeURIComponent(inviteCode)}`;
}

/**
 * How the flow opens. "nominate" is the full journey; "quick" is a card's Vote
 * button (locked pair, starts at Comment, and the vote is written HERE); "voice"
 * is the already-voted comment entry (locked pair, starts at Comment); "rally" is
 * share-only over an existing nomination (locked pair, Rally alone); "pledge"
 * is the pledge takeover (locked pair, Pledge → Rally); "voted" is the
 * nomination page's own vote continuing into the flow.
 */
export type FlowEntry =
  /*
   * `pledge` on the three journey entries (nominate, quick, voted) is the SERVER's answer
   * to "does this pair take a pledge here" (`journeyOffersPledge`): with it, the rail is
   * Vote · Pledge · Shape · Rally (C1, 2026-10-07).
   */
  | { kind: "nominate"; pledge?: boolean }
  /**
   * A CARD'S VOTE BUTTON (2026-08-18).
   *
   * Every nomination card in the app — explore, the landing grid, the podcast
   * and speaker leaderboards, the wall, the fan home — hands the whole pair over
   * and asks for a vote on it. So the pair is LOCKED (there is no picker: the fan
   * chose by pressing that card's button) and the flow opens on Comment.
   *
   * IT IS NOT `voted`, and the difference is the only one that matters here: a
   * voted entry inherits a signature that already exists and attaches words to
   * it, while this entry has no signature yet and WRITES one at the comment
   * commit — comment and vote in the same request, which is what puts the
   * comment in front of the Slack notifier that fires on INSERT.
   *
   * Sign-in is therefore asked for at that commit and nowhere earlier: a fan who
   * has not signed in still reads the pairing, writes their reason, and is only
   * then asked who they are.
   */
  | { kind: "quick"; pledge?: boolean }
  | { kind: "voice"; lockedView?: "record" | "comment" | null }
  | {
      kind: "rally";
      inviteCode?: string | null;
      /**
       * The sharer's own position on the board, when they reached this step by
       * clicking it ("You are voter #13"). It puts a Voter #N card in front of
       * the tone cards; null and the rally step offers the tone cards alone.
       * A REAL READ OR NOTHING — a guessed ordinal would be a false claim about
       * where someone stands on a public board.
       */
      voterNumber?: number | null;
    }
  | { kind: "pledge" }
  /**
   * THE BOOST TAKEOVER (t123). Locked pair, Boost → Pay → Rally on the real
   * embedded-Checkout path. Mirrors the pledge entry's shape: a boost is a
   * claim about an existing nomination, so the whole pair arrives up front,
   * and `resolveEntry` degrades an unboostable pair to the full journey.
   */
  | { kind: "boost" }
  /**
   * THE JOURNEY THAT STARTED ON THE PAGE (items 22 + 31).
   *
   * A fan who votes in the nomination page's own sign form used to land on a
   * toast. They now continue into this flow at Pledge (when the pair offers one),
   * then Comment, then Rally — one click, and the vote they already cast is NEVER
   * cast again: the comment step attaches words to the existing signature exactly
   * as the voice entry does.
   *
   * `pledge` is the caller's answer to "is there a pledge takeover to open at
   * all" (the page's `pledgeCtaReady`: the show takes pledges and the cutover
   * flag is on). `resolveEntry` drops it for a pair that cannot carry a pledge,
   * so the rail never charts a step the flow would refuse.
   */
  | { kind: "voted"; pledge?: boolean };

/**
 * Can this pairing carry a pledge at all?
 *
 * Names and faces are enough to vote, comment and share. A pledge additionally
 * needs the MONEY identity: the podcast UUID the pledge row is keyed on, and a
 * nominee the server can resolve to a profile row (`fetchPodcastPledgeContext`
 * takes a slug first and falls back to the handle, so either identifier works
 * and an X-less nominee is representable through its slug).
 *
 * A speaker pulled out of web search is excluded by construction rather than by
 * a separate check: they have no profile in our database, so `slug` and `handle`
 * are both null and there is nothing for the server to resolve. Offering a
 * pledge step there would take a fan to a payment form that cannot be prepared.
 */
export function canPledgeFor(speaker: Speaker | null, show: Show | null): boolean {
  if (!speaker || !show) return false;
  if (!show.id) return false;
  /*
   * THE IDENTIFIER SET IS THE BENEFICIARY READ\'S, NOT THE WIRE\'S, and the two are
   * not the same.
   *
   * The pledge route resolves a slug OR a handle, so a slug-only nominee is pledgeable
   * in principle. But `useNominationBeneficiary` keys on `nominee_profile_id` or
   * `nominee_x_handle` and has NO slug branch, so a slug-only nominee resolves to
   * `unconfigured` — whose sentence is "This nomination is not accepting pledges yet",
   * a false claim about a nomination whose beneficiary may well be set.
   *
   * So the NARROWER set wins and the fan gets the journey they can actually finish. An
   * X-less nominee is unaffected, which is the case P1 exists for: they carry a profile
   * id. The seam to widen is the beneficiary hook (another track owns that file this
   * phase) — when it accepts a slug, `speaker.slug` joins this condition.
   */
  return !!(speaker.profileId || speaker.handle);
}

/**
 * Can this pairing carry a boost at all?
 *
 * Same identifier set as `canPledgeFor` — the boost-checkout route resolves the
 * nominee by profile id first and canonical handle second, so a speaker with
 * neither (a web-search pick) has nothing for the server to key the boost row
 * on. Narrower concerns like the beneficiary read do not apply: a boost has no
 * beneficiary.
 */
export function canBoostFor(speaker: Speaker | null, show: Show | null): boolean {
  if (!speaker || !show) return false;
  if (!show.id) return false;
  return !!(speaker.profileId || speaker.handle);
}

/**
 * The entry the flow can actually honour. Voice, rally and pledge are claims
 * about an EXISTING nomination, so all three need the whole pair up front — an
 * entry that arrives without one degrades to the full journey rather than
 * rendering a comment box about half a pairing.
 *
 * Quick is not a claim about an existing nomination, but it needs the pair for
 * the same structural reason: its whole premise is that the fan already chose by
 * pressing a card, so a half-adapted pair (a card with no podcast id, an X-less
 * nominee a caller sent by handle alone) has no locked subject and gets the
 * picker instead of a comment box about half a pairing.
 *
 * Pledge degrades on one more condition, for the same reason and stated in
 * `canPledgeFor`: a pair with no podcast UUID or no resolvable nominee cannot
 * be pledged to, so the fan gets the journey they CAN complete instead of a
 * payment step that would refuse.
 */
export function resolveEntry(
  entry: FlowEntry | undefined,
  speaker: Speaker | null,
  show: Show | null,
  /**
   * Is the pledging UI on at all (`lib/pledging/pledgingUi`)? Threaded in as an
   * argument rather than read here so this stays pure and the whole matrix is
   * testable without a browser.
   *
   * With it off, a VOTED entry drops its pledge step exactly as an unpledgeable pair
   * does: the journey becomes Vote -> Shape -> Rally.
   *
   * IT DELIBERATELY DOES NOT TOUCH THE BARE PLEDGE TAKEOVER. That entry is refused
   * upstream, at the engage seam, which states why (`PLEDGE_UNAVAILABLE_COPY`) instead
   * of silently opening a different journey. Degrading it to `nominate` here would also
   * be unsound in practice: the flag resolves after mount (the hydration rule), so the
   * flow's first render always sees `false`, and an entry that changed KIND a beat later
   * would leave the step machine pointing at a step the rail no longer charts. Only the
   * `voted` flag is safe to flip late, because that entry opens on Comment either way.
   */
  pledgingUiEnabled: boolean = true
): FlowEntry {
  if (!entry) return { kind: "nominate" };
  /*
   * The journey keeps its pledge step only for a pair that can carry one and only
   * while the pledging UI is on (C1); without a whole pair the picker comes first and
   * the flag means nothing yet.
   */
  if (entry.kind === "nominate") {
    return entry.pledge && speaker && show && pledgingUiEnabled && canPledgeFor(speaker, show)
      ? { kind: "nominate", pledge: true }
      : { kind: "nominate" };
  }
  if (!speaker || !show) return { kind: "nominate" };
  if (entry.kind === "quick" && entry.pledge && (!pledgingUiEnabled || !canPledgeFor(speaker, show))) {
    return { kind: "quick" };
  }
  if (entry.kind === "pledge" && !canPledgeFor(speaker, show)) return { kind: "nominate" };
  /*
   * The pledging flag deliberately does NOT gate a boost entry: boost has no
   * hostname gate (it is live in production) and no beneficiary, so the only
   * thing that can degrade it is a pair the server cannot key a boost row on.
   */
  if (entry.kind === "boost" && !canBoostFor(speaker, show)) return { kind: "nominate" };
  if (entry.kind === "voted" && entry.pledge && !pledgingUiEnabled) {
    return { kind: "voted", pledge: false };
  }
  /*
   * A voted entry degrades ITS PLEDGE STEP, not itself. The fan's vote is
   * already written; sending them back to the pair picker because this pairing
   * cannot carry a pledge would throw away the thing they just did. So the
   * journey continues and charts Comment → Rally instead.
   */
  if (entry.kind === "voted" && entry.pledge && !canPledgeFor(speaker, show)) {
    return { kind: "voted", pledge: false };
  }
  return entry;
}

/**
 * Which step an entry opens on.
 *
 * Extracted from NominateFlow so the entry contract is testable without
 * rendering, and so the rail below and this cannot disagree about where a
 * journey starts.
 */
export function entryStepFor(entry: FlowEntry): Step {
  switch (entry.kind) {
    case "voice":
      return "comment";
    /*
     * A quick or voted entry opens on Comment for the same reason voice does: its
     * pair is locked, so there is no pair stage to open on. Since C1 one that
     * offers a pledge opens on Pledge instead, the step after the vote on its rail.
     * (A quick entry's vote is then written by the pledge, or by Comment if the fan
     * skips it.)
     */
    case "voted":
    case "quick":
      return entry.pledge ? "pledge" : "comment";
    case "rally":
      return "rally";
    case "pledge":
      return "pledge";
    case "boost":
      return "boost";
    default:
      return "vote";
  }
}

/**
 * The steps an entry CHARTS, always a subsequence of STEPS.
 *
 * PAY IS NOT ON ANY RAIL, and that is the round's step-order ruling (item 23).
 * Payment is how the Pledge step finishes, not a stage the fan is choosing
 * between, so the rail shows one "Pledge" entry from the amount through the card
 * form. The step MACHINE still has a `pay` step — `railStepFor` is what maps it
 * back onto the Pledge entry for indexing and for the announcement.
 *
 * P5-R2 made pledging conditional on having voted, so a fan who provably had not
 * voted was routed through Comment first. AR-1 reversed the product rule: pledging is
 * an INDEPENDENT path, and the vote it needs is collected by the pledge step itself
 * and written at the submission. So there is no vote step in front of a bare pledge
 * entry.
 */
export function railFor(entry: FlowEntry): Step[] {
  const rail = baseRailFor(entry);
  /*
   * ── THE COMMENT STEP BOTH MONEY FLOWS EARN (2026-08-19 founder round) ──
   *
   * A takeover writes its vote BARE — `usePledgeVoteFirst` and
   * `useBoostVoteFirst` both post with an empty comment on purpose, so the money
   * step does not grow a second job — which left the two takeovers as the only
   * journeys in this flow that never ask a fan why. They ask now, after the
   * celebration and before Rally, and UNCONDITIONALLY: a fan who already has a
   * comment gets it back pre-filled and editable rather than being skipped past
   * (the founder's revision, and the same machinery the voice entry has always
   * used).
   *
   * A RAIL THAT ALREADY CHARTS `comment` NEVER GAINS A SECOND ONE. The voted
   * entry asks before the pledge and attaches to the same signature; inserting
   * another afterwards would draw two pips both reading "Shape" and ask one fan
   * one question twice.
   */
  if (rail.includes("comment")) return rail;
  if (!rail.includes("pledge") && !rail.includes("boost")) return rail;
  const at = rail.indexOf("rally");
  if (at === -1) return rail;
  return [...rail.slice(0, at), "backingComment", ...rail.slice(at)];
}

/** The rail an entry charts before the backing-comment step is inserted. */
function baseRailFor(entry: FlowEntry): Step[] {
  switch (entry.kind) {
    case "voice":
      return ["comment", "rally"];
    case "rally":
      return ["rally"];
    case "pledge":
      return ["pledge", "rally"];
    // The pledge rail's blue twin: the checkout screen folds onto the Boost
    // entry via railStepFor, so the rail reads Boost → Rally throughout.
    case "boost":
      return ["boost", "rally"];
    /*
     * Vote → Pledge → Comment → Rally (C1). Vote is charted even though it happened
     * on the page behind this flow: it is the step the fan just completed, and a
     * rail that opened on "1 Comment" would hide the act that got them here.
     * NominateFlow renders it done and refuses to navigate back to it, because
     * for a locked entry there is no pair stage to go back to.
     */
    case "voted":
      return entry.pledge ? ["vote", "pledge", "comment", "rally"] : ["vote", "comment", "rally"];
    /*
     * The same three the old engage modal charted for a card vote (vote · comment
     * · rally), and Vote is drawn the same way it is for a voted entry: as the
     * step behind them, not as a door. `entryStepFor` puts the fan on Comment, so
     * NominateFlow renders Vote done and refuses to navigate back to it — correct
     * for a locked entry, which has no pair stage to go back TO.
     *
     * The pip states which step the fan has left, not that a row exists yet. What
     * states the row exists is the "Vote recorded" overlay, and that fires on the
     * commit's own success rather than on arrival.
     */
    case "quick":
      return entry.pledge ? ["vote", "pledge", "comment", "rally"] : ["vote", "comment", "rally"];
    default:
      return entry.pledge ? ["vote", "pledge", "comment", "rally"] : ["vote", "comment", "rally"];
  }
}

/** True when `rail` appears in STEPS order. The rail's own load-bearing property. */
export function isStepSubsequence(rail: Step[]): boolean {
  let cursor = -1;
  for (const step of rail) {
    const index = STEPS.indexOf(step);
    if (index <= cursor) return false;
    cursor = index;
  }
  return true;
}

/*
 * shareMessageFor is GONE, superseded on explicit review direction: the rally
 * step now calls production's own generateShareMessage
 * (components/podcast/v3/universal-share/shareMessageUtils), so the copy is the
 * engage modal's verbatim and cannot drift from it. The honesty branch this
 * function carried ("just started a nomination" vs "just voted") is moot where
 * it is used: by the rally step the vote has committed, so "voted" is true even
 * for a pairing that did not exist five minutes ago.
 */

export interface Recommendation {
  speaker: Speaker;
  show: Show;
  votes: number;
  href: string;
  /** Why this one is being offered, which is also what the card says. */
  reason: "same-show" | "same-speaker" | "trending";
}

/**
 * What to offer a fan next. Every card is a REAL open nomination with its
 * real count, never a generated pairing: this deck asks for a vote, and a
 * vote on an invented nomination would be a request nobody can act on.
 *
 * Ordered by how close it sits to what they just did. Other guests wanted on
 * the same show come first (they already like that room), then other rooms
 * wanted for the same person, then whatever is simply most wanted. The
 * current pairing is excluded, and ties fall through to votes then to a
 * stable key so the deck cannot reshuffle between renders.
 */
/*
 * recommendationsFor is GONE, deliberately. It ranked a scan over the frozen
 * 22 pairings; the deck now reads /api/v2/nominations/recommended, which is the
 * endpoint production's own RecommendedNominationsStep uses. The Recommendation
 * shape above survives because it is what the deck renders.
 */

/** The ladder a nomination climbs. Used only to scale a progress bar. */
export const MILESTONES = [100, 500, 1000, 2500, 10000];

/**
 * The next rung above a count, so a progress bar has an honest denominator
 * rather than an invented goal. Past the top rung the ladder stops and the
 * bar reads full.
 */
export function nextMilestone(votes: number): number {
  return MILESTONES.find((m) => m > votes) ?? MILESTONES[MILESTONES.length - 1];
}

/** Percent toward the next rung, floored so a real nomination never reads as nothing. */
export function milestoneProgress(votes: number): number {
  const target = nextMilestone(votes);
  return Math.min(100, Math.max(4, Math.round((votes / target) * 100)));
}

/** Initials for a face with no usable photo. Array.from so astral names survive. */
export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => Array.from(part)[0] ?? "")
    .join("")
    .toUpperCase();
}

/**
 * A web-search result, turned into a speaker this stage can pair.
 *
 * Three things are deliberate:
 *
 * - The key is namespaced `web:<person_key>`, so it can never collide with a
 *   real handle and `findPairing` can never match it. That is what makes the
 *   payoff card say "Nobody has asked for this one yet" for someone reached
 *   through the web, which is exactly true.
 * - Every count is zero and `openOn` is empty, so `speakerCaption` returns
 *   null and the tile makes no claim about demand that does not exist.
 * - The X handle a web search reports is NOT adopted. It is an unverified
 *   model claim until creation-time verification runs against Apify
 *   (services/webPeopleSearch/verifyX.ts), and production hides it on the
 *   result card for that reason. Carrying it here would put an unverified
 *   @handle on a real person's face on the share card three steps later.
 *
 * `shortName` is the first word, matching how the landing data reads.
 */
export function speakerFromWebPerson(
  person: { person_key: string; name: string; image_url?: string },
  searchId = ""
): Speaker {
  const url = person.image_url ?? "";
  return {
    // Namespaced so it can never collide with a real slug or handle, and so
    // the pair lookup can recognise a web pick and skip the request entirely.
    key: `web:${person.person_key}`,
    slug: null,
    handle: null,
    name: person.name,
    shortName: person.name.split(/\s+/)[0] ?? person.name,
    imageUrl: /^https?:\/\//i.test(url) ? url : "",
    // KNOWN zero rather than unknown: this person has no profile in our
    // database, so no nomination can exist for them. That is why the payoff can
    // say "nobody has asked for this one yet" without checking.
    openCount: 0,
    totalVotes: 0,
    // Carried so the commit can mint the real profile. An empty searchId means
    // the search was not cached, and commitVote reports that rather than
    // failing opaquely.
    web: { searchId, personKey: person.person_key },
  };
}

/** True for a speaker this session pulled off the web rather than out of prod. */
export function isWebSpeaker(speaker: Speaker): boolean {
  return speaker.key.startsWith("web:");
}

/*
 * The speaker category filter is GONE, and this is the honest reason.
 *
 * It assigned a category by HASHING a handle, because no data backed it. Real
 * categories now drive the SHOW rail (liveData.ts CATEGORY_OPTIONS, from
 * constants/categories.ts, over the categories a podcast row actually carries).
 * Speakers get the same treatment the moment there is anything to read:
 * measured on prod 2026-08-10, all 84 speaker rows carry an EMPTY categories
 * array and get_user_list does not return the column at all. The seeding
 * section already exists; it needs running, not building.
 */

export type RailTab = "favorites" | "trending" | "most";

export const RAIL_TABS: { id: RailTab; label: string }[] = [
  { id: "favorites", label: "Favorites" },
  { id: "trending", label: "Trending" },
  { id: "most", label: "Most Votes" },
];

/**
 * The rail's three orderings, matching the production picker's tabs.
 *
 * TWO OF THE THREE ARE NOW THE SERVER'S JOB, and that is the point of the
 * change. Against the frozen snapshot the whole roster was in memory, so the
 * client could rank it: "trending" meant PEAK demand, the biggest single
 * nomination, explicitly not time-based because nothing in the snapshot carried
 * a timestamp. Live, the endpoints rank a PAGE:
 *
 * - trending  votes_count_period, a genuinely windowed count now that
 *             /api/v2/kols defaults period_days (constants/trending.ts). This
 *             is the ordering the snapshot could not express.
 * - most      votes_count, lifetime signatures.
 * - favorites the ones this fan picked during the session. There is no account
 *             here, so a personal list can only be what they have done; it
 *             starts empty and says so.
 *
 * So for trending and most this function DELIBERATELY PRESERVES SERVER ORDER.
 * Re-sorting here would rank the twelve rows of page one and present that as a
 * ranking of everyone — and with a search it would reorder relevance by a
 * count the search endpoint does not even return.
 */
function orderByFavorites<T extends { key: string }>(list: T[], favorites: string[]): T[] {
  return list
    .filter((item) => favorites.includes(item.key))
    .sort((a, b) => favorites.indexOf(b.key) - favorites.indexOf(a.key));
}

export function sortSpeakersBy(list: Speaker[], tab: RailTab, favorites: string[]): Speaker[] {
  return tab === "favorites" ? orderByFavorites(list, favorites) : list;
}

export function sortShowsBy(list: Show[], tab: RailTab, favorites: string[]): Show[] {
  return tab === "favorites" ? orderByFavorites(list, favorites) : list;
}

/*
 * sortSpeakers / sortShows are GONE: the endpoints rank the page. Sorting here
 * would rank twelve rows and present that as a ranking of everyone.
 */

/**
 * A speaker's one-line caption.
 *
 * Someone reached through web search has no open nomination at all, and a
 * naive `length > 1 ? "N open" : "1 open"` would confidently tell a fan that a
 * person nobody has ever nominated has one nomination open. Zero returns null
 * and the tile carries their name alone. When the nomination count is known,
 * the vote total rides along on the same line if we have it; a count we
 * were never given (a search row) stays absent rather than becoming "0".
 */
export function speakerCaption(speaker: Speaker): string | null {
  const open = speaker.openCount;
  /*
   * null and 0 are different facts and both render as no caption, for
   * different reasons. null is "the endpoint that found them does not report
   * counts" — a search row — so any number would be invented. 0 is known, and
   * "0 nominations open" is true but says nothing a fan needs. Either way the
   * tile carries the name alone; what matters is that null never becomes "0".
   */
  if (open === null || open === 0) return null;
  const nominationsPart = `${open.toLocaleString("en-US")} ${open === 1 ? "nomination" : "nominations"}`;
  const votes = speaker.totalVotes;
  if (votes === null) return nominationsPart;
  return `${nominationsPart} · ${votes.toLocaleString("en-US")} ${votes === 1 ? "vote" : "votes"}`;
}

/**
 * A show's one-line caption. Only the shows we pulled totals for get a
 * number; the rest carry their name alone rather than a fabricated stat.
 */
export function showCaption(show: Show): string | null {
  // The search branch returns basic details only, so a searched show has no
  // totals and carries its name alone rather than a fabricated stat.
  const nominations = show.totals?.nominations ?? null;
  if (nominations === null || nominations === 0) return null;
  const nominationsPart = `${nominations.toLocaleString("en-US")} ${nominations === 1 ? "nomination" : "nominations"}`;
  const votes = show.totals?.votes ?? null;
  if (votes === null) return nominationsPart;
  return `${nominationsPart} · ${votes.toLocaleString("en-US")} ${votes === 1 ? "vote" : "votes"}`;
}

/** Splits a rail into `count` columns, round robin, so drift never syncs. */
export function intoColumns<T>(items: T[], count: number): T[][] {
  const cols: T[][] = Array.from({ length: count }, () => []);
  items.forEach((item, i) => cols[i % count].push(item));
  return cols;
}

/**
 * Resolve a pre-seeded pair from URL params.
 *
 * The page is deep-linkable — `/nominate?speaker=saylor&show=the-joe-rogan-…`
 * — so a link can carry either side, both, or neither. The modal passes the
 * same shapes as props instead.
 *
 * An unknown id resolves to null rather than throwing or inventing a
 * placeholder: a stale link should open the flow empty on that side, which is
 * exactly what a fan can recover from, not an error page.
 */
export function resolveSeed(
  speakers: Speaker[],
  shows: Show[],
  params: { speaker?: string | null; show?: string | null }
): { speaker: Speaker | null; show: Show | null } {
  const wanted = (params.speaker ?? "").trim().replace(/^@/, "").toLowerCase();
  const slug = (params.show ?? "").trim().toLowerCase();
  /*
   * A link can carry either identifier, because guest URLs are canonical on
   * slug while older ones carry the handle (d10). So a seed matches on key,
   * slug OR handle rather than assuming which one it was given.
   */
  const matches = (s: Speaker) =>
    [s.key, s.slug, s.handle].some((id) => (id ?? "").toLowerCase() === wanted);
  return {
    speaker: wanted ? speakers.find(matches) ?? null : null,
    show: slug ? shows.find((w) => w.slug.toLowerCase() === slug) ?? null : null,
  };
}

/** How long the voted moment holds before it hands over to the comment step. */
export const VOTED_MS = 2600;

/** Which mount of the flow a pledge came from: the page or the engage modal. */
export type NominateSurface = "nominate_page" | "engage_modal";
