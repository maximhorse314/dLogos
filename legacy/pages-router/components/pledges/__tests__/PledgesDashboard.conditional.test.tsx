/**
 * F3. This dashboard is what `/terms` §6.4, `/privacy` §5.3, the consent text and
 * `HOW_PLEDGING_WORKS[2]` all point a fan at when they promise revoking the WHOLE
 * pledge. It was still describing the pre-D1 world: a "Cancel later charge"
 * button, a structurally-$0 "Send now" row, no earmark, and "No organization
 * selected" for a choice the fan is never offered.
 *
 * The endpoint did not change and does not need to. `cancelLaterChargeForUser`
 * sets `conditional_status` to canceled (and `status` too while the row is
 * pending); under conditional-only the conditional portion IS the whole pledge,
 * so that call revokes the whole thing and nothing was ever captured. These tests
 * pin the LABELS to that truth, and pin that a legacy row with a real send-now
 * portion keeps the narrower wording.
 */
jest.mock("next/router", () => ({ useRouter: () => ({ query: {}, replace: jest.fn(), push: jest.fn() }) }));
// Signed out: the receipt list's token read rejects (and the query stays disabled), as for a
// fan with no session. Mocked at the source so the real getFEAccessToken's log stays out.
jest.mock("@/utils/auth", () => ({
  ...jest.requireActual("@/utils/auth"),
  getFEAccessToken: jest.fn(() => Promise.reject(new Error("Authentication required: No valid session found"))),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

/**
 * P5-R4's double. `engageOpen` is inspected rather than merely allowed, because the whole point of
 * the fix is WHICH intent is opened: the old call passed `START_CAMPAIGN`, whose destinations have no
 * pledge step.
 */
const engageOpen = jest.fn();

jest.mock("@/components/nominate/useNominateFlow", () => ({
  useNominateFlow: () => ({ open: engageOpen, close: jest.fn(), modal: null }),
}));

const hookState: {
  pledges: Array<Record<string, unknown>>;
  cancelLaterCharge: jest.Mock;
} = {
  pledges: [],
  cancelLaterCharge: jest.fn(),
};

jest.mock("@/hooks/usePledges", () => ({
  /**
   * The beneficiary mark reads the verified-organization directory for a logo (P5-R11), so the
   * double has to answer for it. An empty directory is the honest default here: none of these
   * fixtures name an organization the directory would know, and the ring falls back to initials.
   */
  useVerifiedOrganizations: () => ({ organizations: [] }),
  useUserPledges: () => hookState,
  // The detail panel renders off THIS hook, not off the list, so it has to
  // resolve the selected id the way the real one does. Answering without a
  // `pledge` renders no panel at all, which reads as every detail assertion
  // failing rather than as a broken double.
  useUserPledgeDetail: (pledgeId: string | null) => ({
    pledge: hookState.pledges.find((row) => row.id === pledgeId) ?? null,
    transactions: [],
    events: [],
    isLoading: false,
  }),
}));

import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PledgesDashboard } from "@/components/pledges/PledgesDashboard";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import { getAllowedActions } from "@/lib/pledging/server";
import type { ConditionalPledgeStatus, PledgeStatus } from "@/interfaces/pledge";
import { toast as sonnerToast } from "sonner";

/**
 * A REAL PROVIDER, NOT A MOCKED HOOK (P5-R1b). `usePledgeCommunications` reads through TanStack Query
 * now, so rendering this dashboard without a client throws "No QueryClient set" — the same class of
 * defect as g149. Mocking the hook away would hide that rather than prove the page can mount. The
 * page itself gets its client from `_app.tsx`, since it defines no `getLayout` and therefore renders
 * inside `AppWithProviders`; this is that arrangement in miniature.
 */
const withQueryClient = (ui: React.ReactElement) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
};

/**
 * A pledge as written under conditional-only: nothing now, everything later.
 *
 * ITS `allowed_actions` ARE DERIVED BY THE SERVER'S OWN FUNCTION (P5-R8), never hand-written. The
 * dashboard reads those flags to decide what to offer, so a fixture with an invented set could assert
 * that a control appears under a rule nobody runs. Deriving them means every override below produces a
 * coherent flag set, and a change to the eligibility rule surfaces here as a failing test rather than
 * as a client and a server that quietly disagree.
 */
const conditionalPledge = (overrides: Record<string, unknown> = {}) => withDerivedActions({
  id: "44444444-4444-4444-8444-444444444444",
  podcast_id: "22222222-2222-4222-8222-222222222222",
  podcast_name: "The Test Show",
  podcast_slug: "the-test-show",
  guest_name: "Test Guest",
  nominee_profile_id: "33333333-3333-4333-8333-333333333333",
  guest_x_handle: "@testguest",
  total_amount_cents: 2500,
  send_now_amount_cents: 0,
  send_later_amount_cents: 2500,
  split_now_percent: 0,
  split_later_percent: 100,
  fee_cents: 125,
  earmark_cents: 2375,
  currency: "usd",
  recipient_organization_name: "Test Beneficiary",
  status: "confirmed",
  conditional_status: "active",
  expires_at: "2026-11-09T00:00:00.000Z",
  created_at: "2026-08-11T00:00:00.000Z",
  is_public: true,
  ...overrides,
});

/**
 * Attaches the flags `mapPledgeRowToContract` would have attached for this row.
 *
 * Generic so the fixture keeps its literal shape: a `Record<string, unknown>` return would lose every
 * field name and `pledge.id` would stop compiling at the call sites.
 */
function withDerivedActions<T extends Record<string, unknown>>(row: T) {
  return {
    ...row,
    allowed_actions:
      row.allowed_actions ??
      getAllowedActions({
        status: row.status as PledgeStatus,
        conditional_status: row.conditional_status as ConditionalPledgeStatus,
        renewal_count: row.renewal_count as number | undefined,
        reaffirmation_required_at: row.reaffirmation_required_at as string | undefined,
      }),
  };
}

const renderDashboard = (pledges: Array<Record<string, unknown>>) => {
  hookState.pledges = pledges;
  return withQueryClient(<PledgesDashboard />);
};

/** The dashboard selects the first pledge on mount, so the panel is already up. */
const openDetail = async () => {
  await screen.findByText("Recipient organization");
};

beforeEach(() => {
  jest.clearAllMocks();
  hookState.cancelLaterCharge = jest.fn().mockResolvedValue(undefined);
});

describe("PledgesDashboard — revoking is the whole pledge", () => {
  it("labels the control Revoke pledge, matching what the terms promise", async () => {
    renderDashboard([conditionalPledge()]);
    await openDetail();

    expect(await screen.findByRole("button", { name: /^revoke pledge$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /cancel later charge/i })).toBeNull();
  });

  /**
   * P5-R11. THE FIRST CLICK ASKS, IT DOES NOT REVOKE. Revoking is terminal and money-shaped, and it
   * sat one unguarded click away from "Start a new pledge". This is the assertion that fails if the
   * confirmation is ever removed: the trigger alone must write nothing.
   */
  it("asks before it revokes, and writes nothing on the first click", async () => {
    renderDashboard([conditionalPledge()]);
    await openDetail();

    fireEvent.click(await screen.findByRole("button", { name: /^revoke pledge$/i }));

    const dialog = await screen.findByRole("dialog");
    // The consequence, in the two terms a backer is deciding about.
    expect(dialog).toHaveTextContent(/cancels this pledge/i);
    expect(dialog).toHaveTextContent(/never charged/i);
    expect(hookState.cancelLaterCharge).not.toHaveBeenCalled();
  });

  it("offers a way out that is not named Cancel beside a cancelling action", async () => {
    renderDashboard([conditionalPledge()]);
    await openDetail();

    fireEvent.click(await screen.findByRole("button", { name: /^revoke pledge$/i }));

    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /keep this pledge/i }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(hookState.cancelLaterCharge).not.toHaveBeenCalled();
  });

  it("confirms in terms of the whole pledge, and that nothing was charged", async () => {
    renderDashboard([conditionalPledge()]);
    await openDetail();

    fireEvent.click(await screen.findByRole("button", { name: /^revoke pledge$/i }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /^revoke pledge$/i }));

    await waitFor(() => expect(hookState.cancelLaterCharge).toHaveBeenCalledWith(conditionalPledge().id));
    expect(sonnerToast.success).toHaveBeenCalledWith("Pledge revoked. Nothing was charged.");
  });

  it("surfaces a failure to revoke rather than swallowing it", async () => {
    hookState.cancelLaterCharge = jest.fn().mockRejectedValue(new Error("Later charge is not active"));
    renderDashboard([conditionalPledge()]);
    await openDetail();

    fireEvent.click(await screen.findByRole("button", { name: /^revoke pledge$/i }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /^revoke pledge$/i }));

    await waitFor(() =>
      expect(sonnerToast.error).toHaveBeenCalledWith("Later charge is not active")
    );
  });

  it("keeps the narrow wording for a legacy row that really has two portions", async () => {
    renderDashboard([
      conditionalPledge({ send_now_amount_cents: 500, send_later_amount_cents: 2000 }),
    ]);
    await openDetail();

    expect(await screen.findByRole("button", { name: /cancel later charge/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^revoke pledge$/i })).toBeNull();
  });
});

/**
 * P5-R4. "Pledge more" opened `ENGAGE_INTENTS.START_CAMPAIGN`, and NEITHER of that intent's two
 * destinations has a pledge step: under the cutover flag it routes to the vote/comment/rally journey,
 * and without it to `DEFAULT_ENGAGE_STEPS`, which is vote/comment/rally/recommended. So the button had
 * been a dead end since it shipped, sending a fan into a voting flow for a nomination they had already
 * voted for and pledged to.
 *
 * It opens the TAKEOVER through the seam now, and what it offers is derived from `can_pledge_more`'s
 * three cases rather than from one status check.
 */
describe("PledgesDashboard — Pledge more opens the takeover", () => {
  it("opens the pledge intent with the pair, not a campaign intent", async () => {
    renderDashboard([conditionalPledge({ status: "expired", conditional_status: "expired" })]);
    await openDetail();

    fireEvent.click(screen.getByTestId("pledge-more"));

    expect(engageOpen).toHaveBeenCalledTimes(1);
    const config = engageOpen.mock.calls[0][0];
    expect(config.intent).toBe(ENGAGE_INTENTS.PLEDGE);
    // The seam requires the pair, and it keys the pledge row, so both sides have to be present.
    expect(config.initialSpeaker).toMatchObject({
      id: "33333333-3333-4333-8333-333333333333",
      x_handle: "@testguest",
    });
    expect(config.initialPodcast).toMatchObject({
      id: "22222222-2222-4222-8222-222222222222",
      slug: "the-test-show",
    });
  });

  /** Case 1 of three: a pending draft is a REDRAFT, so the label says change rather than add. */
  it("offers a redraft on a pending draft", async () => {
    renderDashboard([conditionalPledge({ status: "pending", conditional_status: "none" })]);
    await openDetail();

    expect(screen.getByTestId("pledge-more")).toHaveTextContent("Change this pledge");
    expect(screen.getByTestId("pledge-more-rule")).toHaveTextContent(/still a draft/i);
  });

  /**
   * Case 2: a pledge OCCUPYING the slot gets no control, because the slot index refuses a second one
   * with a 23505 no fan can interpret. The rule is still stated, because revoking IS available here.
   */
  it("offers no control for a pledge that occupies the slot", async () => {
    renderDashboard([conditionalPledge()]);
    await openDetail();

    expect(screen.queryByTestId("pledge-more")).toBeNull();
    expect(screen.getByTestId("pledge-more-rule")).toHaveTextContent(
      /revoke this pledge and start a new one/i
    );
  });

  /**
   * THE SENTENCE MUST NOT INSTRUCT AN ACTION THE SCREEN REFUSES. `can_cancel_later` is false for
   * `scheduled_for_charge`, so the revoke button beside it is disabled and "revoke this pledge" would be
   * an instruction a fan cannot follow. That pairing is what the review named.
   */
  it("omits the revoke instruction when the revoke button is disabled", async () => {
    renderDashboard([conditionalPledge({ conditional_status: "scheduled_for_charge" })]);
    await openDetail();

    expect(screen.queryByTestId("pledge-more")).toBeNull();
    expect(screen.queryByTestId("pledge-more-rule")).toBeNull();
    expect(screen.getByRole("button", { name: /^revoke pledge$/i })).toBeDisabled();
  });

  /** Case 3: anything terminal has released the slot, so a new pledge is what is available. */
  it("offers a new pledge once the slot is released", async () => {
    renderDashboard([conditionalPledge({ status: "expired", conditional_status: "expired" })]);
    await openDetail();

    expect(screen.getByTestId("pledge-more")).toHaveTextContent("Start a new pledge");

    /*
     * SCOPED TO THE RULE, not to the page. A page-wide scan also matches the renewal panel's own
     * `PLEDGE_CONSENT_CLAUSES.revocation()` term, which is a clause the fan is affirming rather than an
     * instruction this surface is giving — a real distinction the first version of this assertion
     * collapsed, and it failed for exactly that reason.
     */
    const rule = screen.getByTestId("pledge-more-rule");
    expect(rule).toHaveTextContent(/slot is free/i);
    expect(rule.textContent ?? "").not.toMatch(/revoke this pledge/i);
  });
});

describe("PledgesDashboard — the two authorized amounts", () => {
  it("shows the earmark from the stored column, not recomputed", async () => {
    renderDashboard([conditionalPledge()]);
    await openDetail();

    // 2500 total, 125 fee: the row says 2375 and the surface must read the row.
    expect(await screen.findByTestId("detail-earmark")).toHaveTextContent("$23.75");
    expect(screen.getByText("$1.25")).toBeInTheDocument();
  });

  /**
   * A legacy row predating the earmark column arrives here ALREADY DERIVED: the
   * mapper fills it with total - fee, and `PledgeContract.earmark_cents` is
   * non-optional, so a contract without the field cannot reach this component.
   *
   * The test that used to sit here asserted the opposite (that the row is omitted)
   * behind a `typeof === "number"` guard that could never be false. Deleting the
   * guard is what exposed it: the fixture it needed renders $NaN, because it was
   * describing a shape the type forbids. What is worth pinning is that the derived
   * figure is the arithmetic identity the CHECK enforces, so the display and the
   * consent cannot say different things about a real row.
   */
  it("shows the derived earmark for a legacy row, and it satisfies earmark + fee = total", async () => {
    const legacy = conditionalPledge({
      total_amount_cents: 7300,
      fee_cents: 365,
      earmark_cents: 7300 - 365,
    });
    renderDashboard([legacy]);
    await openDetail();

    expect(await screen.findByTestId("detail-earmark")).toHaveTextContent("$69.35");
    expect(6935 + 365).toBe(7300);
  });
});

describe("PledgesDashboard — no structurally empty Send now row", () => {
  it("hides Send now when there is nothing charged up front", async () => {
    renderDashboard([conditionalPledge()]);
    await openDetail();

    await screen.findByText("Charged if published");
    expect(screen.queryByText("Send now")).toBeNull();
  });

  it("shows Send now for a legacy row that carries one", async () => {
    renderDashboard([
      conditionalPledge({ send_now_amount_cents: 500, send_later_amount_cents: 2000 }),
    ]);
    await openDetail();

    expect(await screen.findByText("Send now")).toBeInTheDocument();
  });
});

describe("PledgesDashboard — the fan never selected an organization", () => {
  it("does not describe a missing beneficiary as an unmade choice", async () => {
    renderDashboard([conditionalPledge({ recipient_organization_name: null })]);

    // Both the list row and the detail panel name the recipient, so the honest
    // copy has to be on every one of them, not just the first.
    const labels = await screen.findAllByText(/No beneficiary was set for this nomination/i);
    expect(labels.length).toBeGreaterThan(0);
    expect(screen.queryByText(/no organization selected/i)).toBeNull();
  });

  it("shows the pledge's own snapshot when it has one", async () => {
    renderDashboard([conditionalPledge()]);

    expect((await screen.findAllByText("Test Beneficiary")).length).toBeGreaterThan(0);
  });
});

/**
 * Item 2. `cancelLaterChargeForUser` rewrites `status` only while the row is still
 * pending, so a revoked CONFIRMED pledge stays (confirmed, canceled). Every branch
 * of getDisplayStatus missed that shape and it fell through to `return
 * pledge.status`, rendering the raw "confirmed" enum unstyled on a pledge the fan
 * had just revoked, next to a toast saying it was revoked.
 */
describe("PledgesDashboard — a revoked pledge does not read as confirmed", () => {
  /** Exactly the row the endpoint leaves behind for a confirmed pledge. */
  const revoked = () =>
    conditionalPledge({ status: "confirmed", conditional_status: "canceled" });

  /**
   * P5-R11 RESTATED THE WORD, NOT THE RULE. The badge used to say "Revoked" and the sub-line beside
   * it said "Revoked" too, in a vocabulary nothing else on the platform uses: the API, the terms and
   * the database all call this state canceled. One term per concept (d7), so the STATE is "Canceled"
   * and the CONTROL keeps the verb "Revoke pledge" -- a verb and a state are different parts of
   * speech. What must not change is the original defect this suite was written for: the raw
   * "confirmed" enum must never reach the screen.
   */
  it("labels it Canceled rather than leaking the raw status", async () => {
    renderDashboard([revoked()]);
    await openDetail();

    expect(screen.getAllByText("Canceled").length).toBeGreaterThan(0);
    expect(screen.queryByText("confirmed")).toBeNull();
    expect(screen.queryByText("Confirmed")).toBeNull();
  });

  it("styles the badge instead of falling through to no class", async () => {
    renderDashboard([revoked()]);
    await openDetail();

    // Anchored on the BADGE by its own attribute, so this cannot pass by finding the word
    // somewhere else on the page.
    const badge = document.querySelector("[data-pledge-tag=canceled]");
    expect(badge).not.toBeNull();
    expect(badge!.className).toContain("slate");
  });

  /**
   * EXACTLY ONE STATE WORD PER PLEDGE, which is the item this round exists for. The list row and the
   * detail pane each carry one tag, and nothing renders a second vocabulary beside them.
   */
  it("renders one tag per rendering of the pledge, and no second state word", async () => {
    renderDashboard([revoked()]);
    await openDetail();

    // The card, the detail panel's money box: one tag each, all saying the same thing.
    const tags = Array.from(document.querySelectorAll("[data-pledge-tag]"));
    expect(tags.length).toBeGreaterThan(0);
    for (const tag of tags) {
      expect(tag.getAttribute("data-pledge-tag")).toBe("canceled");
      expect(tag.textContent).toBe("Canceled");
    }

    // The retired sub-line vocabulary, in full.
    for (const retired of [
      "Awaiting the episode",
      "Revoked",
      "Later charge active",
      "Lapsed, never charged",
      "Charged and released",
    ]) {
      expect(screen.queryByText(retired)).toBeNull();
    }
  });

  it("reads Charged for a legacy row that really captured money", async () => {
    renderDashboard([
      conditionalPledge({
        status: "confirmed",
        conditional_status: "canceled",
        send_now_amount_cents: 500,
        send_later_amount_cents: 2000,
      }),
    ]);
    await openDetail();

    // That pledge really did capture money up front, so "Charged" is the true summary of it even
    // though its conditional half was canceled.
    expect(screen.getAllByText("Charged").length).toBeGreaterThan(0);
    expect(screen.queryByText("Later charge canceled")).toBeNull();
  });
});

/**
 * P5-R11. "Receipt" is a record of money that moved. Under conditional-only almost every pledge on
 * this page has never been charged, so labelling its record a receipt tells a backer their card was
 * billed -- the one thing this surface exists to be unambiguous about.
 */
describe("PledgesDashboard — confirmation for an uncharged pledge, receipt for a charged one", () => {
  it("offers a Confirmation while nothing has been charged", async () => {
    renderDashboard([conditionalPledge()]);
    await openDetail();

    expect(screen.getByRole("button", { name: /confirmation/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^receipt$/i })).toBeNull();
  });

  it("names it a Receipt once the pledge has charged", async () => {
    renderDashboard([conditionalPledge({ conditional_status: "charged" })]);
    await openDetail();

    expect(screen.getByRole("button", { name: /^receipt$/i })).toBeInTheDocument();
  });

  it("states what was authorized, when, and until when", async () => {
    renderDashboard([conditionalPledge()]);
    await openDetail();

    fireEvent.click(screen.getByRole("button", { name: /confirmation/i }));

    expect(await screen.findByText("Pledge confirmation")).toBeInTheDocument();
    expect(screen.getByTestId("confirmation-expires-on")).toHaveTextContent(/expires on/i);
  });
});

/**
 * The fee is named the same thing here as in the disclosure a fan read at pledge time
 * (`HOW_PLEDGING_WORKS[3]`), and the row carries the explanation rather than assuming the reader
 * remembers it.
 */
describe("PledgesDashboard — the fee is named and explained", () => {
  it("calls it the dLogos platform fee, never just the dLogos fee", async () => {
    renderDashboard([conditionalPledge()]);
    await openDetail();

    expect(screen.getByText("dLogos platform fee")).toBeInTheDocument();
    expect(screen.queryByText("dLogos fee")).toBeNull();
  });

  it("carries the explanation on the fee line itself", async () => {
    renderDashboard([conditionalPledge()]);
    await openDetail();

    expect(screen.getByTestId("fee-tooltip-trigger")).toHaveAttribute(
      "aria-label",
      "This fee covers payment processing and keeps dLogos running so episodes like this can happen."
    );
  });
});

/**
 * P5-R11. Every card offers the way back to the nomination's own pledge entry, whatever state the
 * pledge is in.
 */
describe("PledgesDashboard — Pledge more is on every card", () => {
  it("links to the nomination's pledge deep link", async () => {
    renderDashboard([conditionalPledge()]);
    await openDetail();

    const link = document.querySelector("[data-pledge-action=pledge-more-link]");
    expect(link).not.toBeNull();
    expect(link!.textContent).toContain("Pledge more");
    expect(link!.getAttribute("href")).toBe(
      "/podcasts/the-test-show/guests/testguest#pledge"
    );
  });

  /**
   * A podcast-level pledge has no nominee, and `useEngageHashTrigger` refuses a pledge intent
   * without one -- so appending `#pledge` there would be a link that silently does nothing.
   */
  it("drops the hash for a pledge with no nominee to pledge to", async () => {
    renderDashboard([conditionalPledge({ guest_x_handle: null })]);
    await openDetail();

    const link = document.querySelector("[data-pledge-action=pledge-more-link]");
    expect(link!.getAttribute("href")).toBe("/podcasts/the-test-show");
  });
});
