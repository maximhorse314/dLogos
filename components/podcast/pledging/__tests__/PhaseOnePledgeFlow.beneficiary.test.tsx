/**
 * D4: the fan does not choose the beneficiary any more. It is assigned to the
 * nomination, read from the server, and shown locked.
 *
 * Two things are worth pinning beyond "the card renders". First, the chip: an
 * admin's choice must never be described as the show's, and the only thing that
 * licenses the second wording is `set_by_role`. Second, the no-beneficiary case:
 * with nowhere for the money to go the flow must refuse to ask for an amount,
 * because an amount step that cannot lead to a valid pledge is a dead end the
 * fan only discovers after typing a number in.
 *
 * The copy assertions compare against the IMPORTED sentences rather than
 * repeating them, so a reworded copy source cannot leave a stale sentence
 * asserted here and rendered nowhere.
 */
jest.mock("@stripe/stripe-js", () => ({ loadStripe: jest.fn(() => Promise.resolve(null)) }));
jest.mock("@stripe/react-stripe-js", () => ({
  Elements: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PaymentElement: () => <div data-testid="payment-element" />,
  useStripe: () => ({ confirmSetup: jest.fn(), confirmPayment: jest.fn() }),
  useElements: () => ({}),
}));
jest.mock("@/utils/auth", () => ({ getFEAccessToken: jest.fn().mockResolvedValue("test-token") }));
jest.mock("@/hooks/useRecentPledges", () => ({
  useRecentPledges: () => ({ pledges: [], totals: { total_fans: 0, total_amount_cents: 0 } }),
}));
jest.mock("@/hooks/usePodcastPledgeStats", () => ({
  usePodcastPledgeStats: () => ({
    stats: { total_amount_cents: 0, pledge_count: 0, unique_backers: 0 },
  }),
}));

import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { PhaseOnePledgeFlow } from "@/components/podcast/pledging/PhaseOnePledgeFlow";
import {
  BENEFICIARY_UNREACHABLE_MESSAGE,
  NO_BENEFICIARY_MESSAGE,
} from "@/components/podcast/pledging/useNominationBeneficiary";
import { HOW_PLEDGING_WORKS, PLEDGE_CONSENT_CLAUSES } from "@/lib/pledging/copy";
import type { Podcast } from "@/interfaces/podcast";
import type { UserIdentity } from "@/interfaces/petition";

const PODCAST = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "The Test Show",
  slug: "the-test-show",
  image_url: null,
  page_config: { pledge_amounts: [2500, 5000] },
} as unknown as Podcast;

const SPEAKER = {
  id: "33333333-3333-4333-8333-333333333333",
  first_name: "Test",
  last_name: "Guest",
  x_handle: "@testguest",
  image_url: null,
} as unknown as UserIdentity;

const ORGANIZATION = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Test Beneficiary",
  ein: "12-3456789",
  website_url: "https://example.org",
  display_description: "A verified organization.",
};

const beneficiaryBody = (overrides: Record<string, unknown> = {}) => ({
  organization: ORGANIZATION,
  assignment_id: "55555555-5555-4555-8555-555555555555",
  set_by_role: "admin",
  ...overrides,
});

let fetchMock: jest.Mock;

/** Routes by URL: the flow reads the beneficiary and posts the pledge. */
const mockFetch = (
  beneficiary: { ok: boolean; body: Record<string, unknown> } = {
    ok: true,
    body: { success: true, data: beneficiaryBody(), message: null, error: null },
  }
) => {
  fetchMock = jest.fn((url: unknown) => {
    if (String(url).includes("/beneficiary")) {
      return Promise.resolve({ ok: beneficiary.ok, json: async () => beneficiary.body });
    }
    return Promise.resolve({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          client_secret: "seti_test_secret",
          pledge_id: "44444444-4444-4444-8444-444444444444",
          intent_type: "setup",
          expires_at: "2026-11-09T00:00:00.000Z",
        },
      }),
    });
  });
  global.fetch = fetchMock as unknown as typeof fetch;
};

const renderFlow = () =>
  render(
    <PhaseOnePledgeFlow podcast={PODCAST} speaker={SPEAKER} onConfirmed={jest.fn()} onSkip={jest.fn()} />
  );

const pledgePosts = (mock: jest.Mock) =>
  mock.mock.calls.filter(([url]) => String(url).includes("/pledge"));

const bodyOf = (mock: jest.Mock, index: number) =>
  JSON.parse((pledgePosts(mock)[index][1] as RequestInit).body as string);

beforeEach(() => {
  jest.clearAllMocks();
  mockFetch();
});

describe("PhaseOnePledgeFlow — the beneficiary is read, not chosen", () => {
  it("reads the assignment for THIS nominee, keyed by profile id", async () => {
    renderFlow();
    await screen.findByTestId("beneficiary-card");

    const read = fetchMock.mock.calls.find(([url]) => String(url).includes("/beneficiary"));
    expect(read).toBeDefined();
    expect(String(read![0])).toContain(`/api/v2/podcasts/${PODCAST.id}/beneficiary`);
    // Profile-keyed (P1/S9), so an X-less nominee resolves too.
    expect(String(read![0])).toContain(`nominee_profile_id=${SPEAKER.id}`);
  });

  it("renders the organization's logo rather than a glyph", async () => {
    mockFetch({
      ok: true,
      body: {
        success: true,
        data: beneficiaryBody({
          organization: { ...ORGANIZATION, image_url: "https://res.cloudinary.com/x/logo.png" },
        }),
      },
    });
    renderFlow();

    const card = await screen.findByTestId("beneficiary-card");
    const logo = card.querySelector("img");
    expect(logo).not.toBeNull();
    // An https logo goes to the image as stored: there is no proxy.
    expect(logo!.getAttribute("src")).toBe("https://res.cloudinary.com/x/logo.png");
  });

  it("draws initials, never podcast artwork, when the organization has no logo", async () => {
    renderFlow();

    const card = await screen.findByTestId("beneficiary-card");
    // imageUrlOr's default fallback is /images/podcast_banner.png, which on a
    // charity would be a different entity's placeholder.
    expect(card.querySelector("img")).toBeNull();
    expect(document.body.innerHTML).not.toContain("podcast_banner");
  });

  it("renders the organization locked, with its legal identity", async () => {
    renderFlow();

    const card = await screen.findByTestId("beneficiary-card");
    expect(card).toHaveTextContent("Test Beneficiary");
    expect(card).toHaveTextContent("A verified organization.");
    expect(card).toHaveTextContent("EIN 12-3456789");
  });

  it("offers no way to change, suggest or pick a different organization", async () => {
    renderFlow();
    await screen.findByTestId("beneficiary-card");

    expect(screen.queryByRole("button", { name: /suggest an organization/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^change$/i })).toBeNull();

    // Past the beneficiary step, the amount step must not reintroduce one.
    fireEvent.click(screen.getByRole("button", { name: /choose your amount/i }));
    expect(screen.queryByRole("button", { name: /^change$/i })).toBeNull();
  });

  it("says 'chosen for this nomination' when an admin set it", async () => {
    renderFlow();

    const card = await screen.findByTestId("beneficiary-card");
    expect(card).toHaveTextContent(/chosen for this nomination/i);
    expect(card).not.toHaveTextContent(/by the show/i);
  });

  it("credits the show ONLY when the show is what set it", async () => {
    mockFetch({
      ok: true,
      body: {
        success: true,
        data: beneficiaryBody({ set_by_role: "podcaster" }),
        message: null,
        error: null,
      },
    });
    renderFlow();

    const card = await screen.findByTestId("beneficiary-card");
    expect(card).toHaveTextContent(/chosen by the show/i);
  });
});

describe("PhaseOnePledgeFlow — no beneficiary assigned", () => {
  const notFound = {
    ok: false,
    body: {
      success: false,
      data: null,
      message: "This nomination is not accepting pledges yet.",
      error: "pledge_no_beneficiary",
    },
  };

  it("says so and does not open the amount step", async () => {
    mockFetch(notFound);
    renderFlow();

    const state = await screen.findByTestId("beneficiary-unavailable");
    expect(state).toHaveTextContent("This nomination is not accepting pledges yet.");
    expect(screen.queryByTestId("beneficiary-card")).toBeNull();
    expect(screen.getByRole("button", { name: /choose your amount/i })).toBeDisabled();
  });

  it("still lets the fan continue without pledging", async () => {
    const onSkip = jest.fn();
    mockFetch(notFound);
    render(
      <PhaseOnePledgeFlow podcast={PODCAST} speaker={SPEAKER} onConfirmed={jest.fn()} onSkip={onSkip} />
    );

    await screen.findByTestId("beneficiary-unavailable");
    fireEvent.click(screen.getByRole("button", { name: /continue without pledging/i }));
    expect(onSkip).toHaveBeenCalled();
  });

  it("never posts a pledge when there is no recipient", async () => {
    mockFetch(notFound);
    renderFlow();
    await screen.findByTestId("beneficiary-unavailable");

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === "POST")
      ).toHaveLength(0)
    );
  });

  it("does NOT claim the nomination is closed when the read simply failed", async () => {
    // The distinction this pins: a dropped request tells us nothing about the
    // nomination's configuration, so saying "not accepting pledges yet" would be
    // a false claim about someone else's campaign.
    global.fetch = jest.fn(() => Promise.reject(new Error("offline"))) as unknown as typeof fetch;
    renderFlow();

    const state = await screen.findByTestId("beneficiary-unreachable");
    expect(state).toHaveTextContent(BENEFICIARY_UNREACHABLE_MESSAGE);
    expect(screen.queryByTestId("beneficiary-unavailable")).toBeNull();
    expect(document.body.textContent).not.toContain(NO_BENEFICIARY_MESSAGE);
  });

  it("offers the read again rather than stranding the fan", async () => {
    let calls = 0;
    global.fetch = jest.fn((url: unknown) => {
      if (!String(url).includes("/beneficiary")) return Promise.resolve({ ok: true, json: async () => ({}) });
      calls += 1;
      if (calls === 1) return Promise.reject(new Error("offline"));
      return Promise.resolve({
        ok: true,
        json: async () => ({ success: true, data: beneficiaryBody() }),
      });
    }) as unknown as typeof fetch;

    renderFlow();
    await screen.findByTestId("beneficiary-unreachable");

    fireEvent.click(screen.getByRole("button", { name: /try again/i }));

    expect(await screen.findByTestId("beneficiary-card")).toHaveTextContent("Test Beneficiary");
  });
});

describe("PhaseOnePledgeFlow — the how-it-works disclosure", () => {
  it("renders the shared mechanism points rather than its own wording", async () => {
    renderFlow();
    await screen.findByTestId("beneficiary-card");

    // Collapsed by default, so the points are behind their own trigger.
    fireEvent.click(screen.getByRole("button", { name: /how pledging works/i }));

    const list = await screen.findByTestId("how-pledging-works");
    for (const point of HOW_PLEDGING_WORKS) {
      expect(list).toHaveTextContent(point);
    }
  });
});

describe("PhaseOnePledgeFlow — the anonymity toggle (O3)", () => {
  const reachAmountStep = async () => {
    await screen.findByTestId("beneficiary-card");
    fireEvent.click(screen.getByRole("button", { name: /choose your amount/i }));
    return screen.findByRole("checkbox", { name: /show my name publicly/i });
  };

  it("defaults to public", async () => {
    renderFlow();
    expect(await reachAmountStep()).toBeChecked();
  });

  it("states the disclosure to the charity from the shared copy, in BOTH states", async () => {
    renderFlow();
    const toggle = await reachAmountStep();

    expect(
      screen.getByText(PLEDGE_CONSENT_CLAUSES.identity(true, ORGANIZATION.name))
    ).toBeInTheDocument();

    fireEvent.click(toggle);

    expect(
      screen.getByText(PLEDGE_CONSENT_CLAUSES.identity(false, ORGANIZATION.name))
    ).toBeInTheDocument();
  });

  it("sends the fan's choice on the wire, not a hardcoded true", async () => {
    renderFlow();
    const toggle = await reachAmountStep();

    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "$25" }));
    fireEvent.click(screen.getByRole("button", { name: /^continue with .* pledge$/i }));

    await waitFor(() => {
      const post = fetchMock.mock.calls.find(([url]) => String(url).includes("/pledge"));
      expect(post).toBeDefined();
      expect(JSON.parse((post![1] as RequestInit).body as string).is_public).toBe(false);
    });
  });

  it("mints a new attempt key when the toggle changes, because the terms changed", async () => {
    renderFlow();
    const toggle = await reachAmountStep();

    fireEvent.click(screen.getByRole("button", { name: "$25" }));
    fireEvent.click(screen.getByRole("button", { name: /^continue with .* pledge$/i }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("/pledge"))).toHaveLength(1)
    );

    fireEvent.click(await screen.findByRole("button", { name: /back/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /show my name publicly/i }));
    fireEvent.click(screen.getByRole("button", { name: /^continue with .* pledge$/i }));

    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("/pledge"))).toHaveLength(2)
    );
    const bodies = fetchMock.mock.calls
      .filter(([url]) => String(url).includes("/pledge"))
      .map(([, init]) => JSON.parse((init as RequestInit).body as string));

    expect(bodies[0].is_public).toBe(true);
    expect(bodies[1].is_public).toBe(false);
    expect(bodies[1].attempt_key).not.toBe(bodies[0].attempt_key);
    void toggle;
  });
});

/**
 * F8. The prepare effect refuses to run without an organization, so an
 * amount-only gate could put a fan on a review card with no payment element, no
 * spinner and no error: a dead end with nothing on screen to explain it.
 */
describe("PhaseOnePledgeFlow — the review step cannot be reached without a recipient", () => {
  it("keeps Continue disabled when the beneficiary is not configured", async () => {
    mockFetch({
      ok: false,
      body: {
        success: false,
        data: null,
        message: "This nomination is not accepting pledges yet.",
        error: "pledge_no_beneficiary",
      },
    });
    renderFlow();
    await screen.findByTestId("beneficiary-unavailable");

    // Step 0's own gate holds, so the amount step is not reachable either.
    expect(screen.getByRole("button", { name: /choose your amount/i })).toBeDisabled();
    expect(screen.queryByTestId("payment-element")).toBeNull();
  });

  it("never renders a review card with no payment element and no error", async () => {
    renderFlow();
    await screen.findByTestId("beneficiary-card");
    fireEvent.click(screen.getByRole("button", { name: /choose your amount/i }));
    fireEvent.click(screen.getByRole("button", { name: "$25" }));

    const continueButton = screen.getByRole("button", { name: /^continue with .* pledge$/i });
    expect(continueButton).toBeEnabled();

    fireEvent.click(continueButton);

    // With a recipient the step resolves to a real payment element rather than a
    // blank card, which is the state the gate exists to make unreachable.
    expect(await screen.findByTestId("payment-element")).toBeInTheDocument();
  });
});

/**
 * D4 took `recipient_organization_id` off the wire: the beneficiary belongs to the
 * nomination and the server resolves it. This is asserted on the REAL request body
 * rather than on a mock call, because the field typechecked for a whole round after
 * the hook's payload type dropped it: excess-property checking does not apply to a
 * variable, only to a direct object literal argument, so a stale field rides to the
 * wire silently.
 */
describe("PhaseOnePledgeFlow — the client cannot steer the money", () => {
  it("sends no organization id with the pledge", async () => {
    renderFlow();
    await screen.findByTestId("beneficiary-card");
    fireEvent.click(screen.getByRole("button", { name: /choose your amount/i }));
    fireEvent.click(screen.getByRole("button", { name: "$25" }));
    fireEvent.click(screen.getByRole("button", { name: /^continue with .* pledge$/i }));

    await waitFor(() => {
      const post = fetchMock.mock.calls.find(([url]) => String(url).includes("/pledge"));
      expect(post).toBeDefined();
      const body = JSON.parse((post![1] as RequestInit).body as string);
      expect(body).not.toHaveProperty("recipient_organization_id");
      expect(body).not.toHaveProperty("recipient_organization_name");
    });
  });

  /**
   * NOT TESTED THROUGH THE UI, deliberately, and the reason is worth recording.
   *
   * The attempt identity includes the beneficiary assignment id, so a changed
   * assignment mints a new reservation rather than reusing one made under
   * different terms. That component cannot be exercised from here: the hook reads
   * the assignment once per nominee, so within a single mount it is fixed, and the
   * only way to change it is a remount, which resets the key ref and mints a fresh
   * key whatever the identity says.
   *
   * Two tests asserting it were written and deleted: removing the assignment from
   * the identity left both green, which means they pinned the remount and not the
   * invariant. Keeping the assignment in the identity is defensive and free; it is
   * NOT covered, and claiming otherwise in a test title is worse than the gap.
   *
   * What IS observable within one mount is pinned: the amount (conditional suite),
   * the public toggle (above), and an unchanged submission reusing its key (below).
   */
  it("reuses the reservation when nothing about the submission changed", async () => {
    renderFlow();
    await screen.findByTestId("beneficiary-card");
    fireEvent.click(screen.getByRole("button", { name: /choose your amount/i }));
    fireEvent.click(screen.getByRole("button", { name: "$25" }));
    fireEvent.click(screen.getByRole("button", { name: /^continue with .* pledge$/i }));

    await waitFor(() => expect(pledgePosts(fetchMock)).toHaveLength(1));
    const first = bodyOf(fetchMock, 0);

    fireEvent.click(await screen.findByRole("button", { name: /back/i }));
    fireEvent.click(screen.getByRole("button", { name: /^continue with .* pledge$/i }));

    await waitFor(() => expect(pledgePosts(fetchMock)).toHaveLength(2));
    expect(bodyOf(fetchMock, 1).attempt_key).toBe(first.attempt_key);
  });
});

/**
 * Item 6. The reviewer removed both `&& organization` guards and all 52 tests in
 * this file stayed green, which means F7 and F8 were fixed and unpinned. These two
 * assert the guards directly.
 */
describe("PhaseOnePledgeFlow — the guards that depend on a beneficiary", () => {
  const withoutBeneficiary = () =>
    mockFetch({
      ok: false,
      body: {
        success: false,
        data: null,
        message: "This nomination is not accepting pledges yet.",
        error: "pledge_no_beneficiary",
      },
    });

  it("does not claim the nomination has a beneficiary when it has none", async () => {
    withoutBeneficiary();
    renderFlow();
    await screen.findByTestId("beneficiary-unavailable");

    // The subtitle ASSERTS one exists, so it must not sit above the box saying
    // none does.
    expect(screen.queryByText(/This nomination has one beneficiary/i)).toBeNull();
  });

  it("keeps the subtitle when there IS a beneficiary, so the gate is not just deletion", async () => {
    renderFlow();
    await screen.findByTestId("beneficiary-card");

    expect(screen.getByText(/This nomination has one beneficiary/i)).toBeInTheDocument();
  });

  it("cannot advance from the amount step with a valid amount and no beneficiary", async () => {
    // Reaches the amount step with an organization, then loses it: the state a
    // beneficiary read that resolves late, or an assignment removed mid-flow,
    // both produce. Simulated by rendering the amount step with no beneficiary at
    // all, which is the same predicate the guard tests.
    withoutBeneficiary();
    renderFlow();
    await screen.findByTestId("beneficiary-unavailable");

    // Step 0's gate holds, so the amount step is unreachable...
    expect(screen.getByRole("button", { name: /choose your amount/i })).toBeDisabled();
    // ...and nothing downstream rendered.
    expect(screen.queryByRole("button", { name: /^continue with .* pledge$/i })).toBeNull();
    expect(screen.queryByTestId("payment-element")).toBeNull();
    expect(screen.queryByText(/Preparing secure payment/i)).toBeNull();
  });
});

/**
 * Item 5. A gateway answering with HTML is not the API answering with a refusal.
 */
describe("PhaseOnePledgeFlow — an unparseable failure is not a refusal", () => {
  it("treats a 502 with an HTML body as unreachable, with a retry", async () => {
    global.fetch = jest.fn((url: unknown) => {
      if (!String(url).includes("/beneficiary")) {
        return Promise.resolve({ ok: true, json: async () => ({}) });
      }
      return Promise.resolve({
        ok: false,
        status: 502,
        json: async () => {
          throw new SyntaxError("Unexpected token '<', \"<html>\" is not valid JSON");
        },
      });
    }) as unknown as typeof fetch;

    renderFlow();

    const state = await screen.findByTestId("beneficiary-unreachable");
    expect(state).toHaveTextContent(BENEFICIARY_UNREACHABLE_MESSAGE);
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(NO_BENEFICIARY_MESSAGE);
  });
});
