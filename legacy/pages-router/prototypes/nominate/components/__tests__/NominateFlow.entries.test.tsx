/**
 * The flow's four entries, at the composition level.
 *
 * Two concurrent review rounds have now landed on NominateFlow in one day, so
 * the entry wiring gets pinned structurally: which step an entry opens on,
 * which rail it charts, what the steps are told about their variant, and that
 * a locked entry drops Reset. The steps themselves are stubbed — their import
 * graph reaches useShare (which constructs the supabase client at module
 * load) and the real recorder; this suite is about the step MACHINE.
 *
 * The pledge entry widened that graph: it reaches `usePodcastPledge` (and through
 * it `utils/auth`, which constructs the supabase client at import) and Stripe's
 * provider. Both are stubbed for the same reason the steps are — the money path has
 * its own suite (lib/pledging/__tests__/commitPledge.test.ts), and this one has to
 * stay a test of the machine rather than of the environment.
 */
import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NominateFlow } from "../NominateFlow";
import type { Show, Speaker } from "../data";

// The pair stage's rotating pairs: a TanStack read this suite has no client for.
jest.mock("@/hooks/queries/useTeaserNominations", () => ({
  useTeaserNominations: () => ({ data: [] }),
}));
jest.mock("../useLiveRails", () => ({
  // The flow reads these at mount; an empty list is the common real answer.
  useNominationCatalysts: jest.fn(() => ({ catalysts: [], researching: false })),
  useCatalystResearch: jest.fn(() => null),
  useNominationCustomCards: jest.fn(() => []),
  usePairStatus: jest.fn(() => ({
    data: { exists: true, votes: 20, href: "/podcasts/dwarkesh/guests/demis" },
    isPending: false,
    isError: false,
  })),
  resolvedPairStatus: (
    speaker: unknown,
    show: unknown,
    query: { data?: unknown }
  ) => (speaker && show ? query.data ?? null : null),
}));

jest.mock("../PairStage", () => ({
  PairStage: () => <div data-testid="pair-stage" />,
}));

jest.mock("../NextUpStep", () => ({
  NextUpStep: () => <div data-testid="next-up" />,
}));

jest.mock("../VoiceRecordPanel", () => ({
  VoiceRecordPanel: () => <div data-testid="voice-recorder" />,
}));

jest.mock("../Steps", () => ({
  CommentStep: (props: {
    variant?: string;
    initialMode?: string;
    hideBack?: boolean;
    notice?: React.ReactNode;
    comment?: string;
    onContinue?: () => void;
  }) => (
    <div
      data-testid="comment-step"
      data-variant={props.variant ?? "vote"}
      data-initial-mode={props.initialMode ?? "write"}
      data-hide-back={String(props.hideBack ?? false)}
      data-comment={props.comment ?? ""}
    >
      {props.notice}
      {/* The real step's two forward controls both call `onContinue`; one stand-in
          is enough to walk a journey through it. */}
      <button type="button" onClick={props.onContinue}>
        Skip for now
      </button>
    </div>
  ),
  RallyStep: (props: {
    variant?: string;
    inviteCode?: string | null;
    hideBack?: boolean;
    deferLabel?: string;
    pledge?: { amountCents: number } | null;
    boost?: { amountCents: number } | null;
    voterNumber?: number | null;
    countIncludesYou?: boolean;
    comment?: string | null;
  }) => (
    <div
      data-testid="rally-step"
      data-variant={props.variant ?? "after-vote"}
      data-invite-code={props.inviteCode ?? ""}
      data-hide-back={String(props.hideBack ?? false)}
      data-defer-label={props.deferLabel ?? "Share later"}
      data-pledge-cents={props.pledge ? String(props.pledge.amountCents) : ""}
      data-boost-cents={props.boost ? String(props.boost.amountCents) : ""}
      data-voter-number={props.voterNumber ?? ""}
      data-counts-you={String(props.countIncludesYou ?? false)}
      data-comment={props.comment ?? ""}
    />
  ),
}));

/*
 * The vote-writing commit. Captured the same way the voice one is, because the quick
 * entry (a card's Vote button) writes its vote HERE — so a test that never drives
 * `onCommitted` never exercises the thing that distinguishes it from the already-voted
 * entries. `resume` is captured too: it is what an OAuth restore re-arms.
 */
const mockVoteCommit: {
  args: { onCommitted?: (result: unknown) => void } | null;
  commit: jest.Mock;
  resume: jest.Mock;
  /** Set by a test that needs the sign-in dialog on screen. */
  needsAuth: boolean;
  pendingComment: string | null;
} = { args: null, commit: jest.fn(), resume: jest.fn(), needsAuth: false, pendingComment: null };
jest.mock("../useVoteCommit", () => ({
  useVoteCommit: (args: { onCommitted?: (result: unknown) => void }) => {
    mockVoteCommit.args = args;
    return {
      commit: mockVoteCommit.commit,
      status: "idle",
      needsAuth: mockVoteCommit.needsAuth,
      cancelAuth: jest.fn(),
      pendingComment: mockVoteCommit.pendingComment,
      resume: mockVoteCommit.resume,
    };
  },
}));

/*
 * The "Vote recorded" beat, stubbed to its one seam: the dismissal that hands over to
 * rally. The real overlay runs a timer, and a suite about the step machine should not
 * be waiting on one.
 */
jest.mock("../VotedOverlay", () => ({
  VotedOverlay: (props: { onDone: () => void }) => (
    <div data-testid="voted-overlay">
      <button type="button" onClick={props.onDone}>
        dismiss recorded vote
      </button>
    </div>
  ),
}));

/*
 * The already-voted commit. Its args are captured so a test can fire `onSaved` the way a
 * real comment PUT does — that callback is what moves an already-voted entry off the
 * comment step, so driving it exercises the wiring rather than a step nobody navigated to.
 */
const voiceHookArgs: {
  current: { enabled?: boolean; onSaved?: (comment: string) => void } | null;
} = { current: null };
/*
 * The signature the comment step attaches to. Settable so the 2026-08-19
 * revision can be pinned from both sides: a fan with no comment writes a fresh
 * one, and a fan who already has one gets it back PRE-FILLED rather than being
 * skipped past.
 */
const voiceState: { existingComment: string | null; committed: string[] } = {
  existingComment: null,
  committed: [],
};
jest.mock("../useVoiceCommit", () => ({
  useVoiceCommit: (args: { enabled?: boolean; onSaved?: (comment: string) => void }) => {
    voiceHookArgs.current = args;
    return {
      /* Reports saved, the way the real hook does for an unchanged or empty box —
         which is what makes "Skip" a navigation rather than a deletion. */
      commit: (comment: string) => {
        voiceState.committed.push(comment);
        args.onSaved?.(comment);
      },
      status: "idle",
      needsAuth: false,
      cancelAuth: jest.fn(),
      existingComment: voiceState.existingComment,
    };
  },
}));

/*
 * The OAuth survival record. Held in a settable slot so the restore can be exercised
 * from both directions — the record this flow may spend, and the one it must not.
 * Defaults to null, which is the behaviour every test that does not set one expects.
 *
 * `recordMatchesPair` is the REAL implementation: the locked-pair guard is the whole
 * point of these tests, and a stubbed comparison would pass for broken code.
 * Reads never consume (that is the model this file's module ships), so "was it
 * spent" is asked of `clearPendingFlow`, not of the slot.
 */
const mockPendingFlow: { record: Record<string, unknown> | null } = { record: null };
jest.mock("../pendingFlow", () => {
  const actual = jest.requireActual<typeof import("../pendingFlow")>("../pendingFlow");
  return {
    recordMatchesPair: actual.recordMatchesPair,
    peekPendingFlow: () => mockPendingFlow.record,
    clearPendingFlow: jest.fn(),
    savePendingFlow: jest.fn(),
    speakerFromRecord: (record: { speaker: unknown }) => record.speaker,
    showFromRecord: (record: { show: unknown }) => record.show,
  };
});

/* The pledge steps, stubbed to report what the machine told them. */
jest.mock("../PledgeSteps", () => ({
  PledgeAmountStep: (props: {
    amountCents?: number | null;
    configuredPresets?: number[] | null;
    onContinue?: () => void;
    castsVote?: boolean;
    identity?: {
      fields: { firstName: string; lastName: string; email: string };
      onFields: (fields: { firstName: string; lastName: string; email: string }) => void;
    } | null;
    signedInAs?: { name: string; email: string } | null;
    verification?: { onComplete: (code: string) => void } | null;
    stats?: { totalAmountCents: number; uniqueBackers: number } | null;
    commitError?: string | null;
    publicChoiceLocked?: boolean;
  }) => (
    <div
      data-testid="pledge-step"
      data-amount={String(props.amountCents ?? "")}
      data-presets={(props.configuredPresets ?? []).join(",")}
      data-casts-vote={String(props.castsVote ?? false)}
      data-asks-identity={String(Boolean(props.identity))}
      data-identity-email={props.identity?.fields.email ?? ""}
      data-signed-in-as={props.signedInAs ? `${props.signedInAs.name}|${props.signedInAs.email}` : ""}
      data-verifying-email={String(Boolean(props.verification))}
      data-stats={props.stats ? `${props.stats.totalAmountCents}:${props.stats.uniqueBackers}` : ""}
      data-commit-error={props.commitError ?? ""}
      data-public-locked={String(props.publicChoiceLocked ?? false)}
    >
      <button type="button" onClick={props.onContinue}>
        continue to payment
      </button>
      {/* The two callbacks the real step owns, reachable so the OTP seam can be driven. */}
      {props.identity ? (
        <button
          type="button"
          onClick={() =>
            props.identity?.onFields({
              firstName: "Typed",
              lastName: "Fan",
              email: "typed@example.com",
            })
          }
        >
          type identity
        </button>
      ) : null}
      {props.verification ? (
        <button type="button" onClick={() => props.verification?.onComplete("123456")}>
          submit code
        </button>
      ) : null}
    </div>
  ),
  PledgePayStep: (props: { expiresAt?: string | null; paymentSlot?: React.ReactNode }) => (
    <div data-testid="pay-step" data-expires-at={props.expiresAt ?? ""}>
      {props.paymentSlot}
    </div>
  ),
  PledgePaymentForm: () => <div data-testid="payment-form" />,
  PledgeNotice: (props: {
    title?: string;
    body: string;
    testId?: string;
    action?: React.ReactNode;
  }) => (
    <div data-testid={props.testId ?? "pledge-notice"}>
      {props.title}
      {props.body}
      {props.action}
    </div>
  ),
  /*
   * The shared "Registering your pledge" panel NominateFlow now renders directly
   * (once, spanning the OTP+vote leg and the pay-step-preparing leg) rather than
   * through PledgeAmountStep/PledgePayStep — see `pledgeRegistering` in the flow.
   */
  PledgeRegistering: () => <div data-testid="pledge-registering" />,
}));

jest.mock("../PairChip", () => ({
  PairChip: () => <div data-testid="pair-chip" />,
}));

/*
 * The pledge commit, stubbed per test. `pledgeCommitState` is the seam: a test
 * sets it to the state it wants the machine to face (paused, confirming, ready).
 */
const pledgeCommitState: Record<string, unknown> = {};
function setPledgeCommit(state: Record<string, unknown>) {
  for (const key of Object.keys(pledgeCommitState)) delete pledgeCommitState[key];
  Object.assign(pledgeCommitState, state);
}
/*
 * The args the flow hands the hook, captured so a test can fire `onConfirmed` the way
 * the real commit does. That callback IS the confirmed transition — it is what moves the
 * flow to rally — so driving it exercises the wiring instead of asserting against a
 * step the machine was never told to render.
 */
const pledgeHookArgs: { current: { onConfirmed?: (pledge: unknown) => void } | null } = {
  current: null,
};
jest.mock("../usePledgeCommit", () => ({
  usePledgeCommit: (args: { onConfirmed?: (pledge: unknown) => void }) => ({
    ...((pledgeHookArgs.current = args), {}),
    status: "idle",
    beneficiaryState: { status: "loading" },
    beneficiary: null,
    intent: null,
    expiresAt: null,
    consentText: null,
    message: null,
    pledge: null,
    preparing: false,
    submitting: false,
    error: null,
    canSubmit: false,
    submit: jest.fn(),
    ...pledgeCommitState,
  }),
}));

/* The has-voted read, stubbed so all three answers are reachable. */
const voteGate = { value: "voted" as "unknown" | "voted" | "needs-vote" };
jest.mock("../usePledgeVoteGate", () => ({
  usePledgeVoteGate: () => voteGate.value,
}));

/*
 * The identity mint (AR-1), stubbed. `ensure` is the seam a test drives: it decides
 * whether Continue advances, so a test can hold the flow on the pledge step the way a
 * failed vote write does.
 */
const voteFirst = {
  needsIdentity: false,
  working: false,
  status: "idle" as "idle" | "working" | "done" | "failed",
  message: null as string | null,
  /** What a shallow session already knows, which the flow prefills the fields from. */
  knownIdentity: null as { firstName: string; lastName: string; email: string } | null,
  /** Whether a signature for this fan and pairing already exists (the hook's own read). */
  hasExistingVote: false,
  ensure: jest.fn(async () => true),
};
jest.mock("../usePledgeVoteFirst", () => ({
  usePledgeVoteFirst: (args: { onVoted?: (s: unknown, w: unknown) => void }) => {
    voteFirstArgs.current = args;
    return { ...voteFirst };
  },
}));
const voteFirstArgs: { current: { onVoted?: (s: unknown, w: unknown) => void } | null } = {
  current: null,
};

const mockPledgeOtp = {
  showOtpInput: false,
  isLoading: false,
  error: null as string | null,
  requestOtp: jest.fn(async () => undefined),
  verifyOtp: jest.fn(async () => ({ userId: "supabase-user-1" })),
  resetOtpState: jest.fn(),
};
jest.mock("@/hooks/useOtpVerification", () => ({
  useOtpVerification: () => ({ ...mockPledgeOtp }),
}));

/*
 * The board read (AR-3). It is the SAME hook the page's Pledges section uses, so it is
 * stubbed rather than given a QueryClient: this suite is about the machine.
 */
const pledgeBoard = {
  stats: { total_amount_cents: 0, unique_backers: 0, pledge_count: 0, private_backer_count: 0 },
  isLoading: false,
  isError: false,
};
jest.mock("@/components/nomination/useNominationPledgeData", () => ({
  useNominationPledgeData: () => ({
    ...pledgeBoard,
    board: { entries: [], named_backer_count: 0 },
    myPledgeCents: 0,
    privateBackerCount: 0,
    allBackersPrivate: false,
  }),
}));

/*
 * The boost takeover's I/O (t123), stubbed for the same reason every other hook here is:
 * this suite is about the machine. `boostVoteFirst.ensure` and `boostHookArgs.current.onConfirmed`
 * are the two seams a test drives — the vote-at-Continue and the server-confirmed transition.
 */
const boostVoteFirst = {
  needsIdentity: false,
  working: false,
  status: "idle" as "idle" | "working" | "done" | "failed",
  message: null as string | null,
  knownIdentity: null as { firstName: string; lastName: string; email: string } | null,
  hasExistingVote: false,
  ensure: jest.fn(async () => true),
};
jest.mock("../useBoostVoteFirst", () => ({
  useBoostVoteFirst: () => ({ ...boostVoteFirst }),
}));

const boostHookArgs: {
  current: { onConfirmed?: (boost: { amountCents: number; boostId: string }) => void } | null;
} = { current: null };
const boostCommitState: Record<string, unknown> = {};
jest.mock("../useBoostCommit", () => ({
  useBoostCommit: (args: { onConfirmed?: (boost: { amountCents: number; boostId: string }) => void }) => ({
    ...((boostHookArgs.current = args), {}),
    status: "idle",
    message: null,
    boost: null,
    checkoutOptions: { fetchClientSecret: async () => "cs_test", onComplete: () => undefined },
    retry: jest.fn(),
    preparing: false,
    error: null,
    ...boostCommitState,
  }),
}));

jest.mock("@/hooks/useNominationBoostSummary", () => ({
  useNominationBoostSummary: () => ({ summary: null, isLoading: false, error: null, mutate: jest.fn() }),
}));

jest.mock("../BoostSteps", () => ({
  BoostAmountStep: (props: {
    amountCents?: number | null;
    onContinue?: () => void;
    castsVote?: boolean;
    identity?: unknown;
    signedInAs?: { name: string; email: string } | null;
    commitError?: string | null;
    publicChoiceLocked?: boolean;
  }) => (
    <div
      data-testid="boost-step"
      data-amount={String(props.amountCents ?? "")}
      data-casts-vote={String(props.castsVote ?? false)}
      data-asks-identity={String(Boolean(props.identity))}
      data-signed-in-as={props.signedInAs ? `${props.signedInAs.name}|${props.signedInAs.email}` : ""}
      data-commit-error={props.commitError ?? ""}
      data-public-locked={String(props.publicChoiceLocked ?? false)}
    >
      <button type="button" onClick={props.onContinue}>
        continue to boost payment
      </button>
    </div>
  ),
  BoostPayStep: (props: { status: string; checkoutOptions: unknown }) => (
    <div data-testid="boost-pay-step" data-status={props.status} data-has-checkout={String(Boolean(props.checkoutOptions))} />
  ),
}));

jest.mock("../BoostCelebration", () => ({
  BoostCelebration: (props: { amountCents: number; onDone: () => void }) => (
    <div data-testid="boost-celebration" data-amount={String(props.amountCents)}>
      <button type="button" onClick={props.onDone}>
        rally the others
      </button>
    </div>
  ),
}));

jest.mock("@stripe/react-stripe-js", () => ({
  Elements: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="stripe-elements">{children}</div>
  ),
}));

jest.mock("@stripe/stripe-js", () => ({ loadStripe: () => Promise.resolve(null) }));

/*
 * Rendered only while OPEN, so every test that does not open it sees the DOM it saw
 * before. Its one seam is `onBeforeOAuthRedirect` — the moment the flow decides what
 * to persist for the trip through X or Google.
 */
jest.mock("@/components/auth/AuthenticationDialog", () => ({
  AuthenticationDialog: (props: { open?: boolean; onBeforeOAuthRedirect?: () => void }) =>
    props.open ? (
      <button type="button" onClick={props.onBeforeOAuthRedirect}>
        leave for oauth
      </button>
    ) : null,
}));

const speaker: Speaker = {
  key: "demis-hassabis",
  slug: "demis-hassabis",
  profileId: "11111111-1111-4111-8111-111111111111",
  handle: "demishassabis",
  name: "Demis Hassabis",
  shortName: "Demis",
  imageUrl: "",
  openCount: 1,
  totalVotes: 20,
};

const show: Show = {
  key: "dwarkesh",
  slug: "dwarkesh",
  id: "00000000-0000-4000-8000-000000000001",
  name: "Dwarkesh Podcast",
  imageUrl: "",
  totals: { nominations: 10, votes: 200 },
  domains: [],
};

/*
 * The mutable stubs are module-level, so they are reset per test: a leaked
 * `needsIdentity` or a leaked `isLoading` silently changes what the NEXT test is
 * measuring, and the AR-1 assertions are all about which of those the machine saw.
 */
beforeEach(() => {
  voiceState.existingComment = null;
  voiceState.committed = [];
  mockPendingFlow.record = null;
  mockVoteCommit.args = null;
  mockVoteCommit.commit = jest.fn();
  mockVoteCommit.resume = jest.fn();
  mockVoteCommit.needsAuth = false;
  mockVoteCommit.pendingComment = null;
  (jest.requireMock("../pendingFlow") as { clearPendingFlow: jest.Mock }).clearPendingFlow.mockClear();
  voteGate.value = "voted";
  voteFirst.needsIdentity = false;
  voteFirst.working = false;
  voteFirst.status = "idle";
  voteFirst.message = null;
  voteFirst.knownIdentity = null;
  voteFirst.hasExistingVote = false;
  voteFirst.ensure = jest.fn(async () => true);
  mockPledgeOtp.showOtpInput = false;
  mockPledgeOtp.isLoading = false;
  mockPledgeOtp.error = null;
  mockPledgeOtp.requestOtp.mockClear();
  mockPledgeOtp.verifyOtp.mockClear();
  mockPledgeOtp.resetOtpState.mockClear();
  pledgeBoard.stats = {
    total_amount_cents: 0,
    unique_backers: 0,
    pledge_count: 0,
    private_backer_count: 0,
  };
  pledgeBoard.isLoading = false;
  pledgeBoard.isError = false;
  boostVoteFirst.needsIdentity = false;
  boostVoteFirst.working = false;
  boostVoteFirst.status = "idle";
  boostVoteFirst.message = null;
  boostVoteFirst.knownIdentity = null;
  boostVoteFirst.hasExistingVote = false;
  boostVoteFirst.ensure = jest.fn(async () => true);
  for (const key of Object.keys(boostCommitState)) delete boostCommitState[key];
  boostHookArgs.current = null;
});

describe("NominateFlow entries", () => {
  it("opens the full journey on the pair stage, with Reset and the 3-step rail", () => {
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} />);
    // A seeded pair still starts at the vote step (both sides swappable).
    expect(screen.getByTestId("pair-stage")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Progress" })).toHaveTextContent(
      /Vote.*Shape.*Rally/
    );
    expect(screen.getByRole("button", { name: /reset/i })).toBeInTheDocument();
  });

  it("opens a voice entry on the comment step: voice variant, two-step rail, no Reset", () => {
    render(
      <NominateFlow
        initialSpeaker={speaker}
        initialShow={show}
        entry={{ kind: "voice", lockedView: "record" }}
      />
    );
    const step = screen.getByTestId("comment-step");
    expect(step).toHaveAttribute("data-variant", "voice");
    expect(step).toHaveAttribute("data-initial-mode", "record");
    expect(step).toHaveAttribute("data-hide-back", "true");
    const rail = screen.getByRole("navigation", { name: "Progress" });
    expect(rail).toHaveTextContent(/Shape.*Rally/);
    expect(rail).not.toHaveTextContent(/Vote/);
    expect(screen.queryByRole("button", { name: /reset/i })).not.toBeInTheDocument();
  });

  it("opens a rally entry on the rally step alone: share variant, ?ref code, Done exit, no rail", () => {
    render(
      <NominateFlow
        initialSpeaker={speaker}
        initialShow={show}
        entry={{ kind: "rally", inviteCode: "abc123" }}
      />
    );
    const step = screen.getByTestId("rally-step");
    expect(step).toHaveAttribute("data-variant", "share");
    expect(step).toHaveAttribute("data-invite-code", "abc123");
    expect(step).toHaveAttribute("data-hide-back", "true");
    expect(step).toHaveAttribute("data-defer-label", "Done");
    expect(screen.queryByRole("navigation", { name: "Progress" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /reset/i })).not.toBeInTheDocument();
  });

  /*
   * The degrade: a voice or rally entry that arrived without its pair opens
   * the full journey instead of a locked step about half a pairing.
   */
  it("degrades a pairless locked entry to the full journey", () => {
    render(<NominateFlow initialSpeaker={speaker} initialShow={null} entry={{ kind: "voice" }} />);
    expect(screen.getByTestId("pair-stage")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Progress" })).toHaveTextContent(/Vote/);
  });

  /* ── The page's own vote, continuing (items 22 + 31) ─────────────── */

  /*
   * The journey a fan starts by voting in the nomination page's sign form. It opens at
   * COMMENT and the vote it continues from is never cast again: the comment step is the
   * already-voted one, whose commit attaches to the existing signature.
   *
   * RESTATED (C1, 2026-10-07). The shared step order is now Vote · Pledge · Shape · Rally.
   * This legacy flow resolves its pledging flag after mount, so it opens on Shape and the
   * Pledge pip sits behind the fan. The live App Router flow decides on the server and
   * opens on Pledge; this parked flow is not where that journey runs.
   */
  it("opens a voted entry on the comment step, with the shared Vote, Pledge, Shape, Rally rail", () => {
    render(
      <NominateFlow
        initialSpeaker={speaker}
        initialShow={show}
        entry={{ kind: "voted", pledge: true }}
      />
    );

    const step = screen.getByTestId("comment-step");
    expect(step).toHaveAttribute("data-variant", "voice");
    expect(step).toHaveAttribute("data-hide-back", "true");
    const rail = screen.getByRole("navigation", { name: "Progress" });
    expect(rail).toHaveTextContent(/Vote.*Pledge.*Shape.*Rally/);
    expect(rail).not.toHaveTextContent(/Pay/);
    expect(screen.getByRole("status")).toHaveTextContent("Step 3 of 4: Shape");
    // Locked entry: no pair to re-pick, so no Reset.
    expect(screen.queryByRole("button", { name: /reset/i })).not.toBeInTheDocument();
  });

  /*
   * THE VOTE IS HISTORY, NOT A DESTINATION. It is charted so the rail shows the act that
   * got the fan here, but there is no pair stage behind a locked entry, so it must not be
   * a door. Every rail entry from the comment step onwards stays reachable.
   */
  it("never lets a voted entry navigate back to the vote step", () => {
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "voted" }} />);
    expect(screen.queryByRole("button", { name: /go to vote/i })).not.toBeInTheDocument();
    expect(screen.getByTestId("comment-step")).toBeInTheDocument();
  });

  it("routes a voted entry's saved comment to the pledge step", () => {
    render(
      <NominateFlow
        initialSpeaker={speaker}
        initialShow={show}
        entry={{ kind: "voted", pledge: true }}
      />
    );
    expect(voiceHookArgs.current?.enabled).toBe(true);

    act(() => voiceHookArgs.current?.onSaved?.("Because the argument matters."));
    expect(screen.getByTestId("pledge-step")).toBeInTheDocument();
  });

  /*
   * A show that does not take pledges (or a cutover flag that is off) is the caller's
   * answer, and the rail must not chart a step the flow would refuse. The journey still
   * runs; it is Comment -> Rally.
   */
  it("charts no pledge step when the caller says there is no pledge to open", () => {
    render(
      <NominateFlow
        initialSpeaker={speaker}
        initialShow={show}
        entry={{ kind: "voted", pledge: false }}
      />
    );
    const rail = screen.getByRole("navigation", { name: "Progress" });
    expect(rail).toHaveTextContent(/Vote.*Shape.*Rally/);
    expect(rail).not.toHaveTextContent(/Pledge/);

    act(() => voiceHookArgs.current?.onSaved?.(""));
    expect(screen.getByTestId("rally-step")).toBeInTheDocument();
  });

  /*
   * The pledge-specific degrade, and it degrades the STEP rather than the entry: the
   * fan's vote is already written, so sending them back to the pair picker would throw
   * away the thing they just did.
   */
  it("drops only the pledge step for a pair that cannot carry one", () => {
    render(
      <NominateFlow
        initialSpeaker={speaker}
        initialShow={{ ...show, id: null }}
        entry={{ kind: "voted", pledge: true }}
      />
    );
    expect(screen.getByTestId("comment-step")).toBeInTheDocument();
    expect(screen.queryByTestId("pair-stage")).not.toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Progress" })).not.toHaveTextContent(/Pledge/);
  });

  /*
   * THE COUNT ALREADY INCLUDES THEM. The vote was written before this flow opened, so the
   * pair read counts it and votes + 1 would put a vote on the share card nobody cast.
   */
  it("tells the rally step the pair count already counts this fan", () => {
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "voted" }} />);
    act(() => voiceHookArgs.current?.onSaved?.(""));

    const rally = screen.getByTestId("rally-step");
    expect(rally).toHaveAttribute("data-counts-you", "true");
    expect(rally).toHaveAttribute("data-variant", "after-vote");
    expect(rally).toHaveAttribute("data-defer-label", "Done");
  });

  /* ── Rally from the fan's own position (item 29) ─────────────────── */

  it("carries a voter number into the rally step", () => {
    render(
      <NominateFlow
        initialSpeaker={speaker}
        initialShow={show}
        entry={{ kind: "rally", inviteCode: "abc123", voterNumber: 13 }}
      />
    );
    expect(screen.getByTestId("rally-step")).toHaveAttribute("data-voter-number", "13");
  });

  it("carries none when the fan did not arrive through their ordinal", () => {
    render(
      <NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "rally" }} />
    );
    expect(screen.getByTestId("rally-step")).toHaveAttribute("data-voter-number", "");
  });

  /*
   * THE BUG: a standalone rally entry has no Comment step of its own, so
   * `comment` used to stay "" for its whole life — even when the fan had
   * already said something (an earlier pass through the full journey, or a
   * comment left via the sign form) and that comment sits on the signature
   * right now. The rally step's opening line blends `comment` into the share
   * message the same way production's ChangeOrgRallyStep does, so silence
   * here was a real regression: production folds an existing comment in,
   * this flow's rally-only entry dropped it. Reading it costs nothing new —
   * `useVoiceCommit`'s read is d12-sanctioned read-only — it is never PUT
   * back, because a rally entry never commits a comment of its own.
   */
  it("reads the signature's existing comment into a standalone rally entry", () => {
    voiceState.existingComment = "Because the alignment argument needs airing.";
    render(
      <NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "rally" }} />
    );
    expect(voiceHookArgs.current?.enabled).toBe(true);
    expect(screen.getByTestId("rally-step")).toHaveAttribute(
      "data-comment",
      "Because the alignment argument needs airing."
    );
  });

  it("carries no comment into a rally entry when none exists yet", () => {
    render(
      <NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "rally" }} />
    );
    expect(screen.getByTestId("rally-step")).toHaveAttribute("data-comment", "");
  });

  /* ── The pledge entry (P5) ──────────────────────────────────────── */

  /*
   * ITEM 23: PAY IS NOT A RAIL ENTRY. Payment is how the Pledge step finishes, not a
   * stage the fan chooses between, so the rail carries one Pledge entry from the amount
   * through the card form. Asserted on BOTH steps, because the interesting half is that
   * the rail does not change under the fan when they continue to payment.
   */
  /*
   * RESTATED for the 2026-08-19 founder revision: the rail is Pledge -> Comment ->
   * Rally now, because a takeover writes its vote bare and the fan is asked why
   * once the money has landed. Pay is still not on it, which is what this test was
   * always about.
   */
  it("opens a pledge entry on the pledge step: Pledge, Comment, Rally, no Pay, no Reset", () => {
    voteGate.value = "voted";
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    expect(screen.getByTestId("pledge-step")).toBeInTheDocument();
    const rail = screen.getByRole("navigation", { name: "Progress" });
    expect(rail).toHaveTextContent(/Pledge.*Shape.*Rally/);
    expect(rail).not.toHaveTextContent(/Pay/);
    expect(rail).not.toHaveTextContent(/Vote/);
    expect(screen.queryByRole("button", { name: /reset/i })).not.toBeInTheDocument();
  });

  it("keeps the fan on the Pledge rail entry while they are paying", () => {
    voteGate.value = "voted";
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);
    fireEvent.click(screen.getByRole("button", { name: /continue to payment/i }));

    expect(screen.getByTestId("pay-step")).toBeInTheDocument();
    const rail = screen.getByRole("navigation", { name: "Progress" });
    expect(rail).not.toHaveTextContent(/Pay/);
    // Still step 1 of 2, and still named Pledge: the pay step indexes onto its rail entry
    // rather than onto -1, which would have left the rail with no current step at all.
    expect(screen.getByRole("status")).toHaveTextContent("Step 1 of 3: Pledge");
  });

  /*
   * AR-1 REPLACED THE ROUTING, and this test states the new contract rather than the
   * old one.
   *
   * P5-R2 sent a fan who had not voted to the Comment step first, so the rail became
   * ["comment","pledge","pay","rally"]. Pledging is an independent path now: the pledge
   * step stays put, the fan is TOLD that pledging also casts their vote, and the vote is
   * written by the step's own submission.
   */
  it("keeps a fan who has not voted on the pledge step, and tells them it casts their vote", () => {
    voteGate.value = "needs-vote";
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    const step = screen.getByTestId("pledge-step");
    expect(step).toBeInTheDocument();
    expect(step).toHaveAttribute("data-casts-vote", "true");
    expect(screen.queryByTestId("comment-step")).not.toBeInTheDocument();
    const rail = screen.getByRole("navigation", { name: "Progress" });
    /*
     * RESTATED for the 2026-08-19 founder revision. The property AR-1 established
     * is that the fan is not ROUTED THROUGH Comment before pledging, and that is
     * still true: the rail's Comment entry now sits AFTER Pledge, so the order is
     * what is asserted rather than the word's absence.
     */
    expect(rail).toHaveTextContent(/Pledge.*Shape.*Rally/);
    expect(rail).not.toHaveTextContent(/Shape.*Pledge/);
  });

  /*
   * An unresolved read writes the vote too, and that is the safe direction: the write is
   * idempotent, while skipping it would leave a pledge keyed to a nomination the fan
   * never voted for — which the server's own gate refuses anyway.
   */
  it("still casts the vote when the has-voted read never resolved", () => {
    voteGate.value = "unknown";
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    const step = screen.getByTestId("pledge-step");
    expect(step).toHaveAttribute("data-casts-vote", "true");
    // Same restatement: Comment follows Pledge, it does not precede it.
    expect(screen.getByRole("navigation", { name: "Progress" })).toHaveTextContent(
      /Pledge.*Shape.*Rally/
    );
  });

  it("asks for nothing and casts nothing for a fan whose vote already exists", () => {
    voteGate.value = "voted";
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    const step = screen.getByTestId("pledge-step");
    expect(step).toHaveAttribute("data-casts-vote", "false");
    expect(step).toHaveAttribute("data-asks-identity", "false");
  });

  /*
   * The identity block is asked for on a NARROWER condition than the vote sentence: a
   * signed-in fan who has not voted types nothing and still has a vote cast in their
   * name. Both conditions are the flow's, so both are pinned here.
   */
  it("asks who is pledging only when it holds no identity", () => {
    voteGate.value = "needs-vote";
    voteFirst.needsIdentity = true;
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    const step = screen.getByTestId("pledge-step");
    expect(step).toHaveAttribute("data-asks-identity", "true");
    expect(step).toHaveAttribute("data-casts-vote", "true");
  });

  it("requires email verification before a signed-out pledge can advance", async () => {
    voteGate.value = "needs-vote";
    voteFirst.needsIdentity = true;
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /continue to payment/i }));
    });

    expect(mockPledgeOtp.requestOtp).toHaveBeenCalledTimes(1);
    expect(voteFirst.ensure).not.toHaveBeenCalled();
    expect(screen.getByTestId("pledge-step")).toBeInTheDocument();
    expect(screen.queryByTestId("pay-step")).not.toBeInTheDocument();
  });

  /*
   * THE VOTE IS THE IDENTITY MINT, so its failure holds the fan on this step. Advancing
   * would arm the authenticated prepare call, which the server refuses without a vote —
   * a refusal the fan would meet after choosing an amount.
   */
  it("does not advance to payment when the vote could not be recorded", async () => {
    voteGate.value = "needs-vote";
    voteFirst.ensure = jest.fn(async () => false);
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /continue to payment/i }));
    });

    expect(voteFirst.ensure).toHaveBeenCalled();
    expect(screen.getByTestId("pledge-step")).toBeInTheDocument();
    expect(screen.queryByTestId("pay-step")).not.toBeInTheDocument();
  });

  it("advances to payment once the vote is recorded", async () => {
    voteGate.value = "needs-vote";
    voteFirst.ensure = jest.fn(async () => true);
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /continue to payment/i }));
    });

    expect(screen.getByTestId("pay-step")).toBeInTheDocument();
  });

  /*
   * A fan whose vote already exists is not asked to cast it again — and a DEEPLY verified
   * one is not asked to prove who they are either. Both halves are pinned: the second is
   * what keeps the fix below from taxing everyone with an email code.
   */
  it("advances without a vote write when the fan has already voted", async () => {
    voteGate.value = "voted";
    voteFirst.ensure = jest.fn(async () => true);
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /continue to payment/i }));
    });

    expect(voteFirst.ensure).not.toHaveBeenCalled();
    expect(mockPledgeOtp.requestOtp).not.toHaveBeenCalled();
    expect(screen.getByTestId("pay-step")).toBeInTheDocument();
  });

  /*
   * THE SIGNED-IN FAN, and the live defect this suite now exists for.
   *
   * Ankit hit it on a nomination whose rail already said "You are voter #15": the step
   * emailed him a six-digit code to prove the address he was signed in with, and then
   * refused to continue. Both halves are pinned here — nothing is asked, nothing is
   * verified, and the identity that WILL be used is named rather than left implicit.
   *
   * `needsIdentity` is what carries the fix (see `pledgeNeedsIdentity`: a session at any
   * level has already proved an address); this asserts the flow does the right thing with
   * that answer rather than re-deriving it.
   */
  it("asks a signed-in fan for nothing, verifies nothing, and names who is pledging", async () => {
    voteGate.value = "voted";
    voteFirst.needsIdentity = false;
    voteFirst.hasExistingVote = true;
    voteFirst.knownIdentity = { firstName: "Ankit", lastName: "Bhatia", email: "a@dlogos.xyz" };
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    const step = screen.getByTestId("pledge-step");
    expect(step).toHaveAttribute("data-asks-identity", "false");
    expect(step).toHaveAttribute("data-verifying-email", "false");
    expect(step).toHaveAttribute("data-signed-in-as", "Ankit Bhatia|a@dlogos.xyz");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /continue to payment/i }));
    });

    expect(mockPledgeOtp.requestOtp).not.toHaveBeenCalled();
    expect(voteFirst.ensure).not.toHaveBeenCalled();
    expect(screen.getByTestId("pay-step")).toBeInTheDocument();
  });

  /*
   * A signed-in fan who has NOT voted still gets a vote written, and still no code. The two
   * preconditions are separate, so fixing the identity question must not also skip the vote.
   */
  it("writes the vote for a signed-in fan who owes one, without a code", async () => {
    voteGate.value = "needs-vote";
    voteFirst.needsIdentity = false;
    voteFirst.knownIdentity = { firstName: "Ankit", lastName: "Bhatia", email: "a@dlogos.xyz" };
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /continue to payment/i }));
    });

    expect(mockPledgeOtp.requestOtp).not.toHaveBeenCalled();
    expect(voteFirst.ensure).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("pay-step")).toBeInTheDocument();
  });

  /*
   * THE RACE, at the level the fan meets it. The gate latched "needs-vote" before the read
   * landed, so the write goes out and the server answers 409 / already-signed. `ensure`
   * reports that as success — a vote exists, which is the requirement — so the transition
   * happens and no refusal is rendered.
   */
  it("proceeds to payment when the vote write comes back already-signed", async () => {
    voteGate.value = "needs-vote";
    voteFirst.hasExistingVote = true;
    voteFirst.ensure = jest.fn(async () => true);
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /continue to payment/i }));
    });

    expect(screen.getByTestId("pay-step")).toBeInTheDocument();
    expect(screen.queryByTestId("pledge-step")).not.toBeInTheDocument();
  });

  /*
   * THE ANONYMOUS FAN, who is the one case the code step exists for: a card cannot be saved
   * against an address nobody has proved. Kept deliberately with a RESOLVED "voted" read,
   * because identity and the vote are separate preconditions and this pins that the first
   * one still stands on its own.
   */
  it("verifies a visitor the flow cannot identify, whatever the vote read says", async () => {
    voteGate.value = "voted";
    voteFirst.needsIdentity = true;
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    const step = screen.getByTestId("pledge-step");
    expect(step).toHaveAttribute("data-asks-identity", "true");
    /* It asks who they are without claiming it is about to cast a vote they already cast. */
    expect(step).toHaveAttribute("data-casts-vote", "false");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /continue to payment/i }));
    });

    expect(mockPledgeOtp.requestOtp).toHaveBeenCalledTimes(1);
    expect(voteFirst.ensure).not.toHaveBeenCalled();
    expect(screen.getByTestId("pledge-step")).toBeInTheDocument();
    expect(screen.queryByTestId("pay-step")).not.toBeInTheDocument();
  });

  /*
   * And the code alone is enough to advance them. `verifyOtp` is what links the Supabase
   * user to the profile (DEEP_LOGIN_EMAIL), so nothing else is owed — a signature write
   * here would be a second mutation against a row the endpoint answers 409 for.
   */
  it("advances an existing voter on the code alone, writing no second signature", async () => {
    voteGate.value = "voted";
    voteFirst.needsIdentity = true;
    mockPledgeOtp.showOtpInput = true;
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    expect(screen.getByTestId("pledge-step")).toHaveAttribute("data-verifying-email", "true");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /submit code/i }));
    });

    expect(mockPledgeOtp.verifyOtp).toHaveBeenCalledTimes(1);
    expect(voteFirst.ensure).not.toHaveBeenCalled();
    expect(screen.getByTestId("pay-step")).toBeInTheDocument();
  });

  /*
   * THE FLICKER (Ankit hit it live, in production), fixed in two parts.
   *
   * Submitting the code runs two sequential awaits — `verifyOtp`, then (when this
   * pledge owes a vote) `voteFirst.ensure`. `verifyOtp`'s own `authenticate()` call
   * mints the session `pledgeNeedsVerifiedIdentity` reads, so it can flip to
   * `false` the instant `verifyOtp` resolves — a render before the vote write has
   * even finished. `verification` used to key off that same flag alongside
   * `showOtpInput`, so a render caught in that gap found it null and fell through
   * to the bare amount card with the newly-known identity printed on it:
   * `pledgeVerifying` (part one) spans both awaits so no render in that window can
   * see it any other way.
   *
   * That still left a SECOND flicker: the OTP leg's own "Registering your pledge"
   * lived inside `PledgeAmountStep`, and the pay-step's identical-looking one
   * lived inside `PledgePayStep` — TWO mounts of `<PledgeRegistering>` back to
   * back the moment `step` crosses from "pledge" to "pay", each restarting its own
   * rotating-line state and entrance animation. `pledgeRegistering` (part two)
   * hoists ONE instance above both steps, spanning the vote write AND the
   * pay-step's own prepare call, so `PledgeAmountStep`/`PledgePayStep` never
   * render at all during either leg — this test pins that neither testid appears
   * until the whole registering window has actually ended.
   */
  it("shows one continuous registering panel across the vote write and the pay-step prepare, even once needsIdentity flips under it", async () => {
    voteGate.value = "needs-vote";
    voteFirst.needsIdentity = true;
    mockPledgeOtp.showOtpInput = true;

    let resolveEnsure: (value: boolean) => void = () => undefined;
    voteFirst.ensure = jest.fn(
      () => new Promise<boolean>((resolve) => { resolveEnsure = resolve; })
    );
    // The pay-step's own prepare call, held open too, so the test can prove the
    // SAME registering panel — never the amount card, never a second mount —
    // covers this leg as well.
    setPledgeCommit({ status: "preparing", preparing: true });

    const { rerender } = render(
      <NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /submit code/i }));
    });

    // `verifyOtp` (the default mock) has already resolved and the flow has
    // moved on to the vote write, which this test holds open. Neither step
    // component is mounted — only the shared registering panel is.
    expect(voteFirst.ensure).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("pledge-registering")).toBeInTheDocument();
    expect(screen.queryByTestId("pledge-step")).not.toBeInTheDocument();
    expect(screen.queryByTestId("pay-step")).not.toBeInTheDocument();

    // Exactly the race: the session `verifyOtp` minted has now been read
    // elsewhere and `needsIdentity` has flipped, while the vote write this
    // instance is still waiting on has not resolved.
    voteFirst.needsIdentity = false;
    rerender(
      <NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />
    );

    // Still the same registering panel — never the bare amount card the stale
    // flag used to fall through to.
    expect(screen.getByTestId("pledge-registering")).toBeInTheDocument();
    expect(screen.queryByTestId("pledge-step")).not.toBeInTheDocument();
    expect(screen.queryByTestId("pay-step")).not.toBeInTheDocument();

    await act(async () => {
      resolveEnsure(true);
    });

    // The vote write is done and `step` has crossed to "pay" — but the pay
    // step's own prepare call is still held open, so the SAME registering
    // panel carries straight through with no gap and no second mount.
    expect(mockPledgeOtp.resetOtpState).toHaveBeenCalled();
    expect(screen.getByTestId("pledge-registering")).toBeInTheDocument();
    expect(screen.queryByTestId("pay-step")).not.toBeInTheDocument();

    // Only once the prepare call itself resolves does the review/pay content
    // finally take over.
    setPledgeCommit({ status: "ready", preparing: false });
    rerender(
      <NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />
    );
    expect(screen.getByTestId("pay-step")).toBeInTheDocument();
    expect(screen.queryByTestId("pledge-registering")).not.toBeInTheDocument();
  });

  /*
   * The fan who owes a vote still gets exactly one, written with the verified capability
   * — the behaviour AR-1 shipped, preserved through the reordering.
   */
  it("writes exactly one vote when a fan who owes one verifies", async () => {
    voteGate.value = "needs-vote";
    voteFirst.needsIdentity = true;
    mockPledgeOtp.showOtpInput = true;
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /submit code/i }));
    });

    expect(voteFirst.ensure).toHaveBeenCalledTimes(1);
    expect(voteFirst.ensure).toHaveBeenCalledWith(
      { firstName: "", lastName: "", email: "" },
      { verifiedIdentity: true }
    );
    expect(screen.getByTestId("pay-step")).toBeInTheDocument();
  });

  /*
   * A failed vote write still holds the fan on the step after verification — the code
   * proved who they are, it did not create the signature the prepare call needs.
   */
  it("holds a verified fan on the step when the vote write fails", async () => {
    voteGate.value = "needs-vote";
    voteFirst.needsIdentity = true;
    voteFirst.ensure = jest.fn(async () => false);
    mockPledgeOtp.showOtpInput = true;
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /submit code/i }));
    });

    expect(mockPledgeOtp.resetOtpState).not.toHaveBeenCalled();
    expect(screen.queryByTestId("pay-step")).not.toBeInTheDocument();
  });

  /*
   * The fields open with what the session already holds, so the code goes to the address
   * the fan's existing signature is keyed on rather than one they retype.
   */
  it("prefills the identity fields from a shallow session", () => {
    voteGate.value = "voted";
    voteFirst.needsIdentity = true;
    voteFirst.knownIdentity = { firstName: "Ankit", lastName: "Bhatia", email: "a+2@dlogos.xyz" };
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    expect(screen.getByTestId("pledge-step")).toHaveAttribute(
      "data-identity-email",
      "a+2@dlogos.xyz"
    );
  });

  /*
   * A PREFILL, NOT A BINDING. The auth read resolves after mount, so a fan who has already
   * corrected the address must keep their correction when it lands — otherwise the code is
   * sent to an address they explicitly rejected.
   */
  it("does not overwrite a typed address when the session resolves late", async () => {
    voteGate.value = "voted";
    voteFirst.needsIdentity = true;
    voteFirst.knownIdentity = null;
    const { rerender } = render(
      <NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /type identity/i }));
    });

    voteFirst.knownIdentity = { firstName: "Stored", lastName: "Name", email: "stored@dlogos.xyz" };
    await act(async () => {
      rerender(
        <NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />
      );
    });

    expect(screen.getByTestId("pledge-step")).toHaveAttribute(
      "data-identity-email",
      "typed@example.com"
    );
  });

  /*
   * ONE TOGGLE, TWO WRITES, and the two happen at different moments. Once the vote is
   * written the step must stop offering to change the public-name choice: the signature
   * endpoint answers an existing signature with a 409 WITHOUT updating its listing, so a
   * fan who stepped back and flipped it would leave the vote listed one way and the pledge
   * the other. The step also stops saying it is about to cast a vote it already cast.
   */
  it("freezes the public-name choice once the vote is written, and stops claiming a vote", () => {
    voteGate.value = "needs-vote";
    voteFirst.status = "done";
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    const step = screen.getByTestId("pledge-step");
    expect(step).toHaveAttribute("data-public-locked", "true");
    expect(step).toHaveAttribute("data-casts-vote", "false");
  });

  it("leaves the choice live while the vote is still owed", () => {
    voteGate.value = "needs-vote";
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);
    expect(screen.getByTestId("pledge-step")).toHaveAttribute("data-public-locked", "false");
  });

  /*
   * And it does not write twice. A fan who steps back from Pay and continues again already
   * has a signature; the write would be a no-op, but asking for one hides the fact that
   * the listing can no longer change.
   */
  it("does not write the vote a second time once one exists", async () => {
    voteGate.value = "needs-vote";
    voteFirst.status = "done";
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /continue to payment/i }));
    });

    expect(voteFirst.ensure).not.toHaveBeenCalled();
    expect(screen.getByTestId("pay-step")).toBeInTheDocument();
  });

  /*
   * The step opens on a rung rather than on nothing, so the fan is adjusting a figure
   * instead of starting from a blank ladder. It is the SHOW's rung when the show has its
   * own — a configured ladder without the opening amount must not open on a tile it does
   * not carry. The opening amount is the shared one, $25 since the 2026-10-07 round.
   */
  it("opens the pledge step on $25", () => {
    voteGate.value = "voted";
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);
    expect(screen.getByTestId("pledge-step")).toHaveAttribute("data-amount", "2500");
  });

  it("opens on the show's own first rung when its ladder has no $25", () => {
    voteGate.value = "voted";
    render(
      <NominateFlow
        initialSpeaker={speaker}
        initialShow={{ ...show, pledgeAmounts: [2_000, 4_000] }}
        entry={{ kind: "pledge" }}
      />
    );
    expect(screen.getByTestId("pledge-step")).toHaveAttribute("data-amount", "2000");
  });

  /*
   * AR-3. The live board reaches the first step, and an UNRESOLVED read reaches it as
   * nothing: a zeroed read passed through as data makes the step claim this fan's is the
   * first pledge on a nomination that may have a full board (review round 1's C2).
   */
  it("hands the first step the live total and backer count", () => {
    voteGate.value = "voted";
    pledgeBoard.stats = {
      total_amount_cents: 110_000,
      unique_backers: 4,
      pledge_count: 4,
      private_backer_count: 1,
    };
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);
    expect(screen.getByTestId("pledge-step")).toHaveAttribute("data-stats", "110000:4");
  });

  it("hands the first step no board at all while the read is in flight", () => {
    voteGate.value = "voted";
    pledgeBoard.isLoading = true;
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);
    expect(screen.getByTestId("pledge-step")).toHaveAttribute("data-stats", "");
  });

  /*
   * A pledge needs the money identity, not only two names. A pair with no podcast
   * UUID degrades to the journey the fan can actually finish rather than opening a
   * payment step that could never be prepared.
   */
  it("degrades a pledge entry whose show carries no podcast id", () => {
    voteGate.value = "voted";
    render(
      <NominateFlow
        initialSpeaker={speaker}
        initialShow={{ ...show, id: null }}
        entry={{ kind: "pledge" }}
      />
    );
    expect(screen.getByTestId("pair-stage")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Progress" })).toHaveTextContent(/Vote/);
  });

  /*
   * The step-change announcement (S2). A staged flow moves nobody's focus, so
   * without a live region a screen reader is told nothing when Continue advances.
   */
  it("announces the current step in a polite live region", () => {
    voteGate.value = "voted";
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Step 1 of 3: Pledge");
  });
});

/**
 * The paths a pledge entry takes when NO pledge happens, which with saving switched off
 * is every path this phase ships on.
 */
describe("NominateFlow pledge entry without a pledge (C1)", () => {
  beforeEach(() => {
    voteGate.value = "voted";
    setPledgeCommit({});
  });

  afterEach(() => setPledgeCommit({}));

  /*
   * THE HEADLINE BUG THIS ROUND FIXED. Saving is off, so the ordinary route into rally
   * is the refusal's own "Rally support instead" — and with the variant keyed on the
   * entry kind, the step congratulated the fan on a pledge that never happened.
   */
  it("sends the rally step the share variant, with no pledge, from the refused state", () => {
    setPledgeCommit({
      status: "unavailable",
      message: "Pledging is paused right now.",
    });
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);

    // Pledge -> Pay, where the refusal renders, then out through its own action.
    fireEvent.click(screen.getByRole("button", { name: /continue to payment/i }));
    fireEvent.click(screen.getByRole("button", { name: /rally support instead/i }));

    const rally = screen.getByTestId("rally-step");
    expect(rally).toHaveAttribute("data-variant", "share");
    expect(rally).toHaveAttribute("data-pledge-cents", "");
    // Nothing to view: the exit reads Done rather than promising a nomination page for
    // a pledge that does not exist.
    expect(rally).toHaveAttribute("data-defer-label", "Done");
  });

  it("states the server's own refusal sentence, with no title over it", () => {
    setPledgeCommit({ status: "unavailable", message: "You have to vote for this first." });
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);
    fireEvent.click(screen.getByRole("button", { name: /continue to payment/i }));

    const notice = screen.getByTestId("pledge-refused");
    expect(notice).toHaveTextContent("You have to vote for this first.");
    // The fixed "Pledging is paused." title contradicted bodies like this one.
    expect(notice).not.toHaveTextContent(/paused/i);
  });

  it("congratulates only a pledge that exists", () => {
    const confirmed = {
      total_amount_cents: 2_500,
      recipient_organization_name: "Girls Who Code",
    };
    setPledgeCommit({ status: "confirmed", pledge: confirmed });
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);
    fireEvent.click(screen.getByRole("button", { name: /continue to payment/i }));

    /*
     * The real transition: the chokepoint confirms, the CELEBRATION takes the
     * moment (real money went down), and dismissing it lands on the Comment step
     * the 2026-08-19 revision put between the money and the share. Skipping it
     * reaches rally.
     */
    act(() => pledgeHookArgs.current?.onConfirmed?.(confirmed));
    expect(screen.getByText("Pledge recorded.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /rally the others/i }));

    expect(screen.getByTestId("comment-step")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /skip for now/i }));

    const rally = screen.getByTestId("rally-step");
    expect(rally).toHaveAttribute("data-variant", "after-pledge");
    expect(rally).toHaveAttribute("data-pledge-cents", "2500");
    expect(rally).toHaveAttribute("data-defer-label", "View nomination");
  });
});

/**
 * THE COMMENT STEP BOTH MONEY FLOWS EARN (founder revision, 2026-08-19).
 *
 * A takeover writes its vote bare, so its backer is never asked why. They are
 * asked after the celebration and before Rally — and, per the revision, they are
 * asked EVEN IF THEY ALREADY COMMENTED: the existing words come back pre-filled
 * and editable rather than the step being skipped.
 *
 * The three behaviours that keep that safe belong to `useVoiceCommit` and are its
 * own suite's business (prefill, PUT-onto-the-existing-row, and an unchanged or
 * empty box writing nothing). What is pinned here is that the flow reaches the
 * step, hands it the existing comment, and lets Skip through without a write.
 */
describe("the comment step after money", () => {
  function reachPledgeRally() {
    const confirmed = { total_amount_cents: 2_500, recipient_organization_name: null };
    setPledgeCommit({ status: "confirmed", pledge: confirmed });
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />);
    fireEvent.click(screen.getByRole("button", { name: /continue to payment/i }));
    act(() => pledgeHookArgs.current?.onConfirmed?.(confirmed));
    fireEvent.click(screen.getByRole("button", { name: /rally the others/i }));
  }

  it("puts the pledge flow through Comment before Rally", () => {
    reachPledgeRally();
    const comment = screen.getByTestId("comment-step");
    expect(comment).toHaveAttribute("data-variant", "pledge");
    // Back is hidden: the step behind it is a payment form for money already taken.
    expect(comment).toHaveAttribute("data-hide-back", "true");
    expect(screen.queryByTestId("rally-step")).not.toBeInTheDocument();
  });

  /*
   * THE REVISION. The earlier brief skipped the step for a fan who had already
   * commented; the founder changed it to show their words back. So an existing
   * comment must reach the step, and it must reach it as the box's VALUE.
   */
  it("pre-fills an existing comment rather than skipping the step", () => {
    voiceState.existingComment = "Because the alignment argument needs airing.";
    reachPledgeRally();
    expect(screen.getByTestId("comment-step")).toHaveAttribute(
      "data-comment",
      "Because the alignment argument needs airing."
    );
  });

  /*
   * Skip is a navigation. The hook treats an unchanged box as nothing to write,
   * which is what stops "Skip for now" blanking words that already exist — the
   * one outcome this step must never produce.
   */
  it("lets Skip through to Rally, leaving the existing comment untouched", () => {
    voiceState.existingComment = "Because the alignment argument needs airing.";
    reachPledgeRally();
    fireEvent.click(screen.getByRole("button", { name: /skip for now/i }));
    expect(screen.getByTestId("rally-step")).toBeInTheDocument();
    // Whatever went to the commit was the UNCHANGED existing text, so the hook's
    // own "nothing changed, write nothing" branch is what runs.
    expect(voiceState.committed).toEqual(["Because the alignment argument needs airing."]);
  });

  /*
   * A8. Back used to vanish on the after-pledge rally, because `railLocked` goes
   * true the moment a card is saved and it was passed straight into `hideBack`.
   * The step behind Rally is the Comment step now, and returning to it is safe.
   */
  it("keeps Back on the rally step once the comment step is behind it", () => {
    reachPledgeRally();
    fireEvent.click(screen.getByRole("button", { name: /skip for now/i }));
    expect(screen.getByTestId("rally-step")).toHaveAttribute("data-hide-back", "false");
  });
});

/**
 * TWO DESCRIBES USED TO SIT HERE AND BOTH DESCRIBED ROUTING THAT NO LONGER EXISTS.
 *
 * I2 pinned "renders the gate's sentence on the comment step it routed them to" and I3
 * pinned a late-resolution guard against a slow read yanking a fan off the payment step
 * back to a comment box. AR-1 removed the routing itself: a fan who has not voted stays
 * on the pledge step, so there is no comment step to render a gate on and nothing for a
 * late read to reach forward into.
 *
 * They are REPLACED rather than deleted, because two of the three properties they were
 * really about still matter and now live elsewhere:
 *  - that a fan is TOLD pledging casts their vote — pinned above, on the pledge step.
 *  - that the answer cannot flicker — the read is still latched, pinned as a pure rule
 *    in `pledgeLogic.test.ts` (`resolvePledgeVoteGate`).
 * The third is below, and it is deliberately weaker than it looks: a late read cannot
 * move anyone now because no code moves anyone. It is kept as the regression guard
 * against the routing coming back by accident.
 */
describe("a late has-voted read cannot move the fan (AR-1)", () => {
  it("leaves a fan on the pay step when the read lands late", () => {
    voteGate.value = "voted";
    setPledgeCommit({});
    const { rerender } = render(
      <NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />
    );

    fireEvent.click(screen.getByRole("button", { name: /continue to payment/i }));
    expect(screen.getByTestId("pay-step")).toBeInTheDocument();

    // The read now says the fan has not voted, arriving after they reached Pay.
    voteGate.value = "needs-vote";
    rerender(
      <NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />
    );

    expect(screen.getByTestId("pay-step")).toBeInTheDocument();
    expect(screen.queryByTestId("comment-step")).not.toBeInTheDocument();
  });

  it("leaves a fan on the pledge step when the read lands before they move", () => {
    voteGate.value = "voted";
    setPledgeCommit({});
    const { rerender } = render(
      <NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />
    );
    expect(screen.getByTestId("pledge-step")).toBeInTheDocument();

    voteGate.value = "needs-vote";
    rerender(
      <NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "pledge" }} />
    );
    // Same step, and now it says pledging casts the vote.
    expect(screen.getByTestId("pledge-step")).toHaveAttribute("data-casts-vote", "true");
    expect(screen.queryByTestId("comment-step")).not.toBeInTheDocument();
  });
});

/**
 * THE QUICK ENTRY: a card's Vote button (2026-08-18).
 *
 * It looks like the voted entry from the outside — locked pair, opens on Comment,
 * Vote drawn done — and is the opposite of it underneath: there is no signature yet,
 * and the comment step is what writes one. Every assertion here is about keeping
 * those two apart, because confusing them either drops a vote or casts it twice.
 */
describe("NominateFlow — a card's quick vote", () => {
  it("opens on the comment step, charting Vote, Comment and Rally, with no Reset", () => {
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "quick" }} />);

    const step = screen.getByTestId("comment-step");
    // "vote", not "voice": this step is about to cast a vote, so its copy says so.
    expect(step).toHaveAttribute("data-variant", "vote");
    expect(step).toHaveAttribute("data-hide-back", "true");
    const rail = screen.getByRole("navigation", { name: "Progress" });
    expect(rail).toHaveTextContent(/Vote.*Shape.*Rally/);
    expect(rail).not.toHaveTextContent(/Pledge/);
    expect(screen.getByRole("status")).toHaveTextContent("Step 2 of 3: Shape");
    // Locked entry: the fan picked by pressing a card, so there is no pair to re-pick.
    expect(screen.queryByRole("button", { name: /reset/i })).not.toBeInTheDocument();
  });

  /*
   * Vote is charted as the step behind them, and there is no pair stage behind a
   * locked entry — so it must not be a door. Same rule the voted entry follows.
   */
  it("never navigates back to the vote step", () => {
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "quick" }} />);
    expect(screen.queryByRole("button", { name: /go to vote/i })).not.toBeInTheDocument();
    expect(screen.queryByTestId("pair-stage")).not.toBeInTheDocument();
    expect(screen.getByTestId("comment-step")).toBeInTheDocument();
  });

  /*
   * THE LOAD-BEARING ONE. A quick entry has no signature to attach to, so it must
   * use the vote-writing commit and leave the already-voted one disarmed. If this
   * inverted, a card vote would try to PUT a comment onto a row that does not exist
   * and the vote itself would never be cast.
   */
  it("writes its own vote rather than attaching to an existing one", () => {
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "quick" }} />);
    expect(voiceHookArgs.current?.enabled).toBe(false);
    expect(mockVoteCommit.args).not.toBeNull();
  });

  /*
   * The committed row reaches the caller. The signature is what a card sets its own
   * hasSigned state from, so dropping it sends the fan back to a Vote button for a
   * vote they just cast.
   */
  it("reports the committed pair and the signature it wrote", () => {
    const onVoteCommitted = jest.fn();
    render(
      <NominateFlow
        initialSpeaker={speaker}
        initialShow={show}
        entry={{ kind: "quick" }}
        onVoteCommitted={onVoteCommitted}
      />
    );

    const signature = {
      id: "sig-1",
      invite_code: "REF7",
      first_name: "Fan",
      signature_number: 41,
    };
    act(() => mockVoteCommit.args?.onCommitted?.({ alreadySigned: false, signature }));

    expect(onVoteCommitted).toHaveBeenCalledWith(speaker, show, signature);
    // The vote genuinely happened, so the recorded-vote beat is earned.
    expect(screen.getByTestId("voted-overlay")).toBeInTheDocument();
  });

  /*
   * ?ref= ATTRIBUTION SURVIVES THE CUTOVER. The old modal threaded the committed
   * signature's invite code into its rally step; a share that loses it is a share
   * credited to nobody.
   */
  it("carries the committed invite code into the rally step", () => {
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "quick" }} />);
    act(() =>
      mockVoteCommit.args?.onCommitted?.({
        alreadySigned: false,
        signature: { id: "sig-1", invite_code: "REF7", first_name: "Fan", signature_number: 41 },
      })
    );
    fireEvent.click(screen.getByRole("button", { name: /dismiss recorded vote/i }));

    const rally = screen.getByTestId("rally-step");
    expect(rally).toHaveAttribute("data-invite-code", "REF7");
    // The vote was cast AFTER the pair read, so the count must still add this fan.
    expect(rally).toHaveAttribute("data-counts-you", "false");
  });
});

/**
 * The OAuth round trip, for the entries that WRITE a vote.
 *
 * The record re-arms a vote commit, so who may spend it is the whole question: the
 * wrong answer either loses a fan's comment or votes for a pairing they did not press.
 */
describe("NominateFlow — the OAuth pending record", () => {
  /* `path` is what the surface guard compares against; jsdom's is "/". */
  const record = (over: Record<string, unknown> = {}) => ({
    entry: "quick",
    speaker,
    show,
    comment: "Ask about scaling laws.",
    savedAt: Date.now(),
    path: window.location.pathname,
    ...over,
  });

  const pendingFlowMock = () =>
    jest.requireMock("../pendingFlow") as { clearPendingFlow: jest.Mock };

  it("restores a quick record for the same pair and re-arms the commit", () => {
    mockPendingFlow.record = record();
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "quick" }} />);

    expect(mockVoteCommit.resume).toHaveBeenCalledWith("Ask about scaling laws.");
    expect(screen.getByTestId("comment-step")).toBeInTheDocument();
    /*
     * READING DOES NOT SPEND IT. A remount between "the record was read" and "the
     * vote committed" has to find it again, or the fan is stranded with no way back
     * to what they built; the write is idempotent server-side, so a second replay
     * costs nothing.
     */
    expect(mockPendingFlow.record).not.toBeNull();
    expect(pendingFlowMock().clearPendingFlow).not.toHaveBeenCalled();
  });

  /* And the commit is what spends it — the vote it was protecting has happened. */
  it("clears the record once the vote it was protecting commits", () => {
    mockPendingFlow.record = record();
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "quick" }} />);
    expect(pendingFlowMock().clearPendingFlow).not.toHaveBeenCalled();

    act(() =>
      mockVoteCommit.args?.onCommitted?.({
        alreadySigned: false,
        signature: { id: "s1", invite_code: "R1", first_name: "F", signature_number: 1 },
      })
    );
    expect(pendingFlowMock().clearPendingFlow).toHaveBeenCalled();
  });

  /*
   * A SEEDED OPEN THAT IS NOT THIS RECORD'S is still refused, which is the hijack
   * guard develop added: a quick entry is always seeded, so the exception is drawn
   * as narrowly as it can be — the record must be about the very pair this instance
   * is locked to, where there is nothing to overwrite.
   */
  it("refuses a record for another pairing even though a quick entry is always seeded", () => {
    mockPendingFlow.record = record({ show: { ...show, slug: "another-show" } });
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "quick" }} />);

    expect(mockVoteCommit.resume).not.toHaveBeenCalled();
    expect(mockPendingFlow.record).not.toBeNull();
  });

  /* Develop's surface guard still applies to a quick entry: another page's record
   * is not this page's to restore, whatever pair it names. */
  it("refuses a record saved on a different page", () => {
    mockPendingFlow.record = record({ path: "/somewhere-else" });
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "quick" }} />);

    expect(mockVoteCommit.resume).not.toHaveBeenCalled();
  });

  /*
   * A locked entry's pair is its SUBJECT. A record saved for another pairing would
   * swap the card the fan pressed for a different one and then vote for that, so it
   * is left in place for the door it belongs to.
   */
  it("leaves a record saved for another pairing alone", () => {
    mockPendingFlow.record = record({ speaker: { ...speaker, key: "someone-else" } });
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "quick" }} />);

    expect(mockVoteCommit.resume).not.toHaveBeenCalled();
    expect(mockPendingFlow.record).not.toBeNull();
  });

  /*
   * THE GUARD THAT PREDATES THE QUICK ENTRY AND STILL HOLDS: an already-voted entry
   * must never turn a saved comment into a fresh vote.
   */
  it("never lets a voice entry consume a record", () => {
    mockPendingFlow.record = record({ entry: "nominate" });
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "voice" }} />);

    expect(mockVoteCommit.resume).not.toHaveBeenCalled();
    expect(mockPendingFlow.record).not.toBeNull();
  });

  /*
   * And a record cannot cross doors either way: a journey record is not a card vote's
   * to spend, because the pair a journey saved was one the fan could still swap.
   */
  it("refuses a record written by the other vote-writing entry", () => {
    mockPendingFlow.record = record({ entry: "nominate" });
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "quick" }} />);
    expect(mockVoteCommit.resume).not.toHaveBeenCalled();

    mockPendingFlow.record = record({ entry: "quick" });
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} />);
    expect(mockVoteCommit.resume).not.toHaveBeenCalled();
  });

  /*
   * What gets persisted when the fan leaves for X or Google, and under which door.
   * The kind travels WITH the record, because it is what the restore reads to decide
   * whether spending it would write a vote.
   */
  it("persists the quick entry's pair and comment under its own kind", () => {
    const { savePendingFlow } = jest.requireMock("../pendingFlow") as {
      savePendingFlow: jest.Mock;
    };
    savePendingFlow.mockClear();
    mockVoteCommit.needsAuth = true;
    mockVoteCommit.pendingComment = "Ask about scaling laws.";
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "quick" }} />);

    fireEvent.click(screen.getByRole("button", { name: /leave for oauth/i }));
    expect(savePendingFlow).toHaveBeenCalledWith(
      speaker,
      show,
      "Ask about scaling laws.",
      "quick"
    );
  });

  /*
   * A rally entry persists NOTHING. It writes no vote, so a record saved from it could
   * only ever be spent as one.
   */
  it("persists nothing for an entry that writes no vote", () => {
    const { savePendingFlow } = jest.requireMock("../pendingFlow") as {
      savePendingFlow: jest.Mock;
    };
    savePendingFlow.mockClear();
    mockVoteCommit.needsAuth = true;
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "voice" }} />);

    fireEvent.click(screen.getByRole("button", { name: /leave for oauth/i }));
    expect(savePendingFlow).not.toHaveBeenCalled();
  });
});

/*
 * The boost takeover (t123): the pledge entry's blue twin. Same shape assertions —
 * where it opens, what it charts, that the vote is written at Continue and its
 * failure holds the step — plus the one property that is boost's own: the
 * celebration and the rally handoff fire from the SERVER's confirmation.
 */
describe("NominateFlow boost entry", () => {
  it("opens on the boost step: Boost, Comment, Rally, no Pay, no Reset", () => {
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "boost" }} />);

    expect(screen.getByTestId("boost-step")).toBeInTheDocument();
    const rail = screen.getByRole("navigation", { name: "Progress" });
    expect(rail).toHaveTextContent(/Boost.*Rally/);
    expect(rail).not.toHaveTextContent(/Pay/);
    expect(rail).not.toHaveTextContent(/Pledge/);
    expect(rail).not.toHaveTextContent(/Vote/);
    expect(screen.queryByRole("button", { name: /reset/i })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Step 1 of 3: Boost");
  });

  it("degrades a pairless boost entry to the full journey", () => {
    render(<NominateFlow initialSpeaker={null} initialShow={show} entry={{ kind: "boost" }} />);
    expect(screen.queryByTestId("boost-step")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /reset/i })).toBeInTheDocument();
  });

  it("asks who is boosting only for a visitor with no session, and tells them it casts their vote", () => {
    boostVoteFirst.needsIdentity = true;
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "boost" }} />);
    const step = screen.getByTestId("boost-step");
    expect(step).toHaveAttribute("data-asks-identity", "true");
    expect(step).toHaveAttribute("data-casts-vote", "true");
  });

  it("names a signed-in fan and asks them for nothing", () => {
    boostVoteFirst.needsIdentity = false;
    boostVoteFirst.knownIdentity = { firstName: "Ada", lastName: "Lovelace", email: "ada@example.com" };
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "boost" }} />);
    const step = screen.getByTestId("boost-step");
    expect(step).toHaveAttribute("data-asks-identity", "false");
    expect(step).toHaveAttribute("data-signed-in-as", "Ada Lovelace|ada@example.com");
  });

  it("writes the vote at Continue and advances to checkout, keeping the Boost rail entry", async () => {
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "boost" }} />);
    fireEvent.click(screen.getByRole("button", { name: /continue to boost payment/i }));
    await waitFor(() => expect(screen.getByTestId("boost-pay-step")).toBeInTheDocument());
    expect(boostVoteFirst.ensure).toHaveBeenCalledTimes(1);
    // The pay screen folds onto Boost: still step 1 of 2, still named Boost.
    expect(screen.getByRole("status")).toHaveTextContent("Step 1 of 3: Boost");
    expect(screen.getByTestId("boost-pay-step")).toHaveAttribute("data-has-checkout", "true");
  });

  it("holds the fan on the boost step when the vote could not be recorded", async () => {
    boostVoteFirst.ensure = jest.fn(async () => false);
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "boost" }} />);
    fireEvent.click(screen.getByRole("button", { name: /continue to boost payment/i }));
    await waitFor(() => expect(boostVoteFirst.ensure).toHaveBeenCalled());
    expect(screen.getByTestId("boost-step")).toBeInTheDocument();
    expect(screen.queryByTestId("boost-pay-step")).not.toBeInTheDocument();
  });

  it("writes no vote when one already exists, and still advances", async () => {
    boostVoteFirst.status = "done";
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "boost" }} />);
    // The step is told the public choice is frozen behind the existing write.
    expect(screen.getByTestId("boost-step")).toHaveAttribute("data-public-locked", "true");
    fireEvent.click(screen.getByRole("button", { name: /continue to boost payment/i }));
    await waitFor(() => expect(screen.getByTestId("boost-pay-step")).toBeInTheDocument());
    expect(boostVoteFirst.ensure).not.toHaveBeenCalled();
  });

  it("celebrates ONLY on the server's confirmation, then hands over to rally", async () => {
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "boost" }} />);
    fireEvent.click(screen.getByRole("button", { name: /continue to boost payment/i }));
    await waitFor(() => expect(screen.getByTestId("boost-pay-step")).toBeInTheDocument());
    expect(screen.queryByTestId("boost-celebration")).not.toBeInTheDocument();

    // The commit hook reports the paid row — this is the transition, not the click.
    act(() => boostHookArgs.current?.onConfirmed?.({ amountCents: 2500, boostId: "b-1" }));
    const celebration = await screen.findByTestId("boost-celebration");
    expect(celebration).toHaveAttribute("data-amount", "2500");

    /*
     * The celebration hands over to the Comment step the 2026-08-19 revision put
     * between the money and the share — the boost flow gets it exactly as the
     * pledge flow does. Skipping reaches rally.
     */
    fireEvent.click(screen.getByRole("button", { name: /rally the others/i }));
    const comment = await screen.findByTestId("comment-step");
    expect(comment).toHaveAttribute("data-variant", "boost");
    fireEvent.click(screen.getByRole("button", { name: /skip for now/i }));
    await waitFor(() => expect(screen.getByTestId("rally-step")).toBeInTheDocument());
    /*
     * The rally step reads the boost from the commit hook's OWN `boost` field, which the
     * stub leaves null (a test sets it via boostCommitState). So without it, even after
     * the celebration, the variant is "share" and no card is minted — the honest state
     * for a stub that never produced a row. Pinned below with the field set.
     */
  });

  it("gives the rally step the after-boost variant and the amount ONLY from a recorded boost", async () => {
    boostCommitState.boost = { amountCents: 2500, boostId: "b-1" };
    boostCommitState.status = "confirmed";
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "boost" }} />);
    fireEvent.click(screen.getByRole("button", { name: /continue to boost payment/i }));
    await waitFor(() => expect(screen.getByTestId("boost-pay-step")).toBeInTheDocument());
    act(() => boostHookArgs.current?.onConfirmed?.({ amountCents: 2500, boostId: "b-1" }));
    fireEvent.click(await screen.findByRole("button", { name: /rally the others/i }));
    fireEvent.click(await screen.findByRole("button", { name: /skip for now/i }));
    const rally = await screen.findByTestId("rally-step");
    expect(rally).toHaveAttribute("data-variant", "after-boost");
    expect(rally).toHaveAttribute("data-boost-cents", "2500");
    expect(rally).toHaveAttribute("data-pledge-cents", "");
    expect(rally).toHaveAttribute("data-defer-label", "View nomination");
  });
});
