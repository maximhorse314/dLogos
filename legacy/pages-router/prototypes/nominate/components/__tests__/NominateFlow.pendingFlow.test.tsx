/**
 * The OAuth survival kit at the composition level: a pending record written
 * before an X/Google redirect must restore the pair + comment on return, and
 * — the regression this suite exists for — must SURVIVE a remount that
 * happens before the vote it describes has actually committed. The mocking
 * scaffold mirrors NominateFlow.entries.test.tsx (same stubs, same reasons);
 * `../pendingFlow` is deliberately left UNMOCKED here, because the module
 * under test is the real read/clear contract, not the flow's use of it.
 */
import React from "react";
import { act, render, screen } from "@testing-library/react";
import { NominateFlow } from "../NominateFlow";
import { savePendingFlow, peekPendingFlow } from "../pendingFlow";
import type { LiveShow, LiveSpeaker } from "../liveData";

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
  CommentStep: (props: { variant?: string }) => (
    <div data-testid="comment-step" data-variant={props.variant ?? "vote"} />
  ),
  RallyStep: () => <div data-testid="rally-step" />,
}));

/*
 * The one hook this suite actually drives: `onCommitted` is captured so a
 * test can fire it the way a real successful commit does, without a real
 * network write. `speaker`/`show` are captured too, since `onCommitted`'s
 * clear-the-record logic reads them by closure at call time in the real
 * component — passing the args through is what makes that reachable here.
 */
const voteCommitArgs: {
  current: {
    speaker: unknown;
    show: unknown;
    onCommitted?: (result: { alreadySigned: boolean; signature?: unknown }) => void;
  } | null;
} = { current: null };
jest.mock("../useVoteCommit", () => ({
  useVoteCommit: (args: {
    speaker: unknown;
    show: unknown;
    onCommitted?: (result: { alreadySigned: boolean; signature?: unknown }) => void;
  }) => {
    voteCommitArgs.current = args;
    return {
      commit: jest.fn(),
      status: "idle",
      needsAuth: false,
      cancelAuth: jest.fn(),
      pendingComment: null,
      resume: jest.fn(),
    };
  },
}));

jest.mock("../useVoiceCommit", () => ({
  useVoiceCommit: () => ({
    commit: jest.fn(),
    status: "idle",
    needsAuth: false,
    cancelAuth: jest.fn(),
    existingComment: null,
  }),
}));

jest.mock("../usePledgeCommit", () => ({
  usePledgeCommit: () => ({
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
  }),
}));

jest.mock("../usePledgeVoteGate", () => ({ usePledgeVoteGate: () => "voted" }));
jest.mock("../usePledgeVoteFirst", () => ({
  usePledgeVoteFirst: () => ({
    needsIdentity: false,
    working: false,
    status: "idle",
    message: null,
    knownIdentity: null,
    hasExistingVote: false,
    ensure: jest.fn(async () => true),
  }),
}));
jest.mock("@/hooks/useOtpVerification", () => ({
  useOtpVerification: () => ({
    showOtpInput: false,
    isLoading: false,
    error: null,
    requestOtp: jest.fn(async () => undefined),
    verifyOtp: jest.fn(async () => ({ userId: "u1" })),
    resetOtpState: jest.fn(),
  }),
}));
jest.mock("@/components/nomination/useNominationPledgeData", () => ({
  useNominationPledgeData: () => ({
    stats: { total_amount_cents: 0, unique_backers: 0, pledge_count: 0, private_backer_count: 0 },
    isLoading: false,
    isError: false,
    board: { entries: [], named_backer_count: 0 },
    myPledgeCents: 0,
    privateBackerCount: 0,
    allBackersPrivate: false,
  }),
}));
/* The boost takeover's I/O (t123), inert here: this suite is about the OAuth round trip. */
jest.mock("../useBoostVoteFirst", () => ({
  useBoostVoteFirst: () => ({
    needsIdentity: false,
    working: false,
    status: "idle",
    message: null,
    knownIdentity: null,
    hasExistingVote: false,
    ensure: jest.fn(async () => true),
  }),
}));
jest.mock("../useBoostCommit", () => ({
  useBoostCommit: () => ({
    status: "idle",
    message: null,
    boost: null,
    checkoutOptions: null,
    retry: jest.fn(),
    preparing: false,
    error: null,
  }),
}));
jest.mock("@/hooks/useNominationBoostSummary", () => ({
  useNominationBoostSummary: () => ({ summary: null, isLoading: false, error: null, mutate: jest.fn() }),
}));
jest.mock("../BoostSteps", () => ({
  BoostAmountStep: () => <div data-testid="boost-step" />,
  BoostPayStep: () => <div data-testid="boost-pay-step" />,
}));
jest.mock("../BoostCelebration", () => ({
  BoostCelebration: () => <div data-testid="boost-celebration" />,
}));
jest.mock("@stripe/react-stripe-js", () => ({
  Elements: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  EmbeddedCheckoutProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  EmbeddedCheckout: () => <div />,
}));
jest.mock("@stripe/stripe-js", () => ({ loadStripe: () => Promise.resolve(null) }));
/*
 * Props captured so a test can fire `onOAuthRedirectFailed` the way
 * AuthenticationDialog does when the provider call itself rejects — before
 * any actual navigation. This is what proves NominateFlow's wiring of it
 * (clear the just-written record when the redirect never happened), not
 * just that the prop exists.
 */
const authDialogProps: {
  current: { onBeforeOAuthRedirect?: () => void; onOAuthRedirectFailed?: () => void } | null;
} = { current: null };
jest.mock("@/components/auth/AuthenticationDialog", () => ({
  AuthenticationDialog: (props: {
    onBeforeOAuthRedirect?: () => void;
    onOAuthRedirectFailed?: () => void;
  }) => {
    authDialogProps.current = props;
    return null;
  },
}));

const speaker: LiveSpeaker = {
  key: "michael-saylor",
  slug: "michael-saylor",
  handle: "saylor",
  name: "Michael Saylor",
  shortName: "Michael",
  imageUrl: "",
  openCount: 3,
  totalVotes: 1032,
};
const show: LiveShow = {
  key: "jre",
  slug: "jre",
  id: "pod-1",
  name: "The Joe Rogan Experience",
  imageUrl: "",
  totals: { nominations: 218, votes: 8494 },
  domains: [],
};

/** The unrelated show a fan opens a SEEDED "Nominate a Guest" CTA for. */
const dwarkeshShow: LiveShow = {
  key: "dwarkesh",
  slug: "dwarkesh",
  id: "pod-2",
  name: "Dwarkesh Podcast",
  imageUrl: "",
  totals: { nominations: 10, votes: 200 },
  domains: [],
};

beforeEach(() => {
  localStorage.clear();
  voteCommitArgs.current = null;
  authDialogProps.current = null;
  // Reset to jsdom's default so a test that navigates via pushState (the
  // surface-match tests below) cannot leak its pathname into the next one.
  window.history.pushState({}, "", "/");
});

describe("NominateFlow restores a pending OAuth-return record", () => {
  it("restores the pair and comment on mount, and starts on the Comment step", () => {
    savePendingFlow(speaker, show, "Ask about energy policy.");
    render(<NominateFlow />);

    const step = screen.getByTestId("comment-step");
    expect(step).toBeInTheDocument();
    // The restored pair rendered the comment step rather than the empty
    // pair-picker, which is what "everything lost" looks like.
    expect(screen.queryByTestId("pair-stage")).not.toBeInTheDocument();
  });

  /*
   * THE REGRESSION. Pre-fix, `takePendingFlow()` cleared the record the
   * instant the first mount read it, so a SECOND mount — standing in here
   * for any real-world remount before the vote committed — found nothing
   * and rendered the bare pair-picker: the pair gone, the comment gone,
   * exactly "lands on the fan dashboard with everything lost". Fixed, the
   * record survives being read and the second mount recovers identically.
   */
  it("survives a remount before the vote commits (RED on the old read-and-clear contract)", () => {
    savePendingFlow(speaker, show, "Ask about energy policy.");

    const first = render(<NominateFlow />);
    expect(screen.getByTestId("comment-step")).toBeInTheDocument();
    first.unmount();

    // The record must still be there for a second mount to find — this is
    // exactly what read-and-clear-on-read broke.
    expect(peekPendingFlow()).not.toBeNull();

    render(<NominateFlow />);
    const step = screen.getByTestId("comment-step");
    expect(step).toBeInTheDocument();
    expect(screen.queryByTestId("pair-stage")).not.toBeInTheDocument();
  });

  it("clears the record once the matching vote actually commits", () => {
    savePendingFlow(speaker, show, "Ask about energy policy.");
    render(<NominateFlow />);
    expect(peekPendingFlow()).not.toBeNull();

    // The real commit hook fires this once the write genuinely succeeds.
    /* The real hook hands the server's result over (it carries the signature the
       caller sets its own hasSigned state from), so the stub does too. */
    act(() =>
      voteCommitArgs.current?.onCommitted?.({
        alreadySigned: false,
        signature: { id: "s1", invite_code: "R1", first_name: "F", signature_number: 1 },
      })
    );

    expect(peekPendingFlow()).toBeNull();
  });

  it("does not restore anything when no record is pending", () => {
    render(<NominateFlow />);
    expect(screen.getByTestId("pair-stage")).toBeInTheDocument();
  });

  it("ignores an expired record and opens the empty picker", () => {
    savePendingFlow(speaker, show, "stale");
    const raw = JSON.parse(localStorage.getItem("dlogos_pending_nominate_flow")!);
    raw.savedAt = Date.now() - 11 * 60 * 1000;
    localStorage.setItem("dlogos_pending_nominate_flow", JSON.stringify(raw));

    render(<NominateFlow />);
    expect(screen.getByTestId("pair-stage")).toBeInTheDocument();
  });
});

/*
 * THE CRITICAL HIJACK (adversarial review, round 2). A fan pairs Saylor x JRE
 * on one surface, OAuths, and the commit fails (network, a 500, needs-review)
 * — the record survives BY DESIGN (see pendingFlow.ts's own doc comment).
 * Within the 10-minute window they open an UNRELATED, SEEDED flow elsewhere
 * — a podcast page's "Nominate a Guest" for Dwarkesh — and, pre-fix, the
 * restore effect fired unconditionally for ANY "nominate"-kind mount (which a
 * seeded-but-entry-less open resolves to: `resolveEntry` returns
 * `{kind:"nominate"}` whenever no explicit `entry` was passed, seeded or
 * not), silently overwriting the seeded Dwarkesh pairing with the abandoned
 * Saylor x JRE one and re-arming a vote commit for a pairing the fan never
 * asked about on this page.
 */
describe("NominateFlow never restores over a seeded open (the hijack)", () => {
  it("does not overwrite a SEEDED pair with an abandoned, unrelated record", () => {
    savePendingFlow(speaker, show, "Ask about energy policy.");

    // The seeded open: only the show side is filled in, the way a podcast
    // page's "Nominate a Guest" CTA seeds it — no explicit `entry` prop,
    // exactly the shape that resolves to `{kind: "nominate"}` and was
    // reachable by the restore effect pre-fix.
    render(<NominateFlow initialSpeaker={null} initialShow={dwarkeshShow} />);

    // The seeded show must still be Dwarkesh — never silently swapped for
    // the abandoned JRE pairing the leftover record was protecting.
    expect(voteCommitArgs.current?.show).toEqual(dwarkeshShow);
    expect(voteCommitArgs.current?.speaker).toBeNull();
    expect(screen.getByTestId("pair-stage")).toBeInTheDocument();
    expect(screen.queryByTestId("comment-step")).not.toBeInTheDocument();

    // The record itself is untouched — this open neither consumed nor
    // cleared it, because it was never this open's to touch.
    expect(peekPendingFlow()).not.toBeNull();
  });

  it("does not overwrite a pair SEEDED ON BOTH SIDES either", () => {
    savePendingFlow(speaker, show, "Ask about energy policy.");
    const seededSpeaker: LiveSpeaker = {
      key: "lex-fridman",
      slug: "lex-fridman",
      handle: "lexfridman",
      name: "Lex Fridman",
      shortName: "Lex",
      imageUrl: "",
      openCount: 1,
      totalVotes: 50,
    };

    render(<NominateFlow initialSpeaker={seededSpeaker} initialShow={dwarkeshShow} />);

    expect(voteCommitArgs.current?.speaker).toEqual(seededSpeaker);
    expect(voteCommitArgs.current?.show).toEqual(dwarkeshShow);
    expect(peekPendingFlow()).not.toBeNull();
  });

  /*
   * THE SECOND GUARD: even an UNSEEDED open must not restore a record
   * written from a DIFFERENT page. Two unseeded "Start a Nomination" opens on
   * two different surfaces are otherwise indistinguishable to the restore
   * effect (both `initialSpeaker`/`initialShow` null), so the pending
   * record's own `path` — stamped at save time — is what tells them apart.
   */
  it("does not restore an unseeded record written from a DIFFERENT page", () => {
    window.history.pushState({}, "", "/podcasts/joe-rogan-experience");
    savePendingFlow(speaker, show, "Ask about energy policy.");

    window.history.pushState({}, "", "/explore");
    render(<NominateFlow />);

    expect(screen.getByTestId("pair-stage")).toBeInTheDocument();
    expect(screen.queryByTestId("comment-step")).not.toBeInTheDocument();
    // Still restorable on the RIGHT page, within the window — this is a
    // surface mismatch, not an expiry.
    expect(peekPendingFlow()).not.toBeNull();
  });

  it("restores normally when the surface matches", () => {
    window.history.pushState({}, "", "/nominate");
    savePendingFlow(speaker, show, "Ask about energy policy.");

    render(<NominateFlow />);

    expect(screen.getByTestId("comment-step")).toBeInTheDocument();
    // Restored via `speakerFromRecord`, which deliberately nulls out the
    // counts (unknown, not zero — see pendingFlow.ts) rather than a straight
    // equality against the seed fixture's own counts.
    expect(voteCommitArgs.current?.speaker).toMatchObject({ key: speaker.key, slug: speaker.slug });
  });
});

/*
 * Important 3: the record onBeforeOAuthRedirect writes must not outlive an
 * OAuth call that never actually left the page. AuthenticationDialog fires
 * `onOAuthRedirectFailed` from the SAME click's catch block when the
 * provider call itself rejects — this proves NominateFlow's wiring of it,
 * not just that the callback exists (see AuthenticationDialog.oauthFailure
 * .test.tsx for the dialog's own half of the contract).
 */
describe("NominateFlow clears the record when the OAuth call itself fails", () => {
  it("writes on onBeforeOAuthRedirect, then clears on onOAuthRedirectFailed", () => {
    render(<NominateFlow initialSpeaker={speaker} initialShow={show} />);
    expect(authDialogProps.current).not.toBeNull();

    act(() => authDialogProps.current?.onBeforeOAuthRedirect?.());
    expect(peekPendingFlow()).not.toBeNull();

    // The redirect never actually happened — a network/provider error before
    // the browser navigated away.
    act(() => authDialogProps.current?.onOAuthRedirectFailed?.());
    expect(peekPendingFlow()).toBeNull();
  });

  it("never touches an unrelated record on a LOCKED entry (voice/rally never write one)", () => {
    // An unrelated record, sitting there from some earlier, different flow.
    savePendingFlow(speaker, dwarkeshShow, "unrelated");

    render(
      <NominateFlow initialSpeaker={speaker} initialShow={show} entry={{ kind: "voice" }} />
    );
    expect(authDialogProps.current).not.toBeNull();

    act(() => authDialogProps.current?.onBeforeOAuthRedirect?.());
    act(() => authDialogProps.current?.onOAuthRedirectFailed?.());

    // A voice entry's onBeforeOAuthRedirect never writes (flowEntry.kind !==
    // "nominate"), so onOAuthRedirectFailed's matching condition is also
    // false — the pre-existing, unrelated record must survive untouched.
    expect(peekPendingFlow()).not.toBeNull();
  });
});
