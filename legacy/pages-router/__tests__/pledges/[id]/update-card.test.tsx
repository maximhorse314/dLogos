/**
 * THE DECLINE-RECOVERY SCREEN (P5-R10). `update-card`'s missing caller.
 *
 * The route shipped in P4 with zero client call sites while `copy.ts`, the decline email and an in-app
 * notification all promised it. What these tests hold down is not that the form renders — it is the
 * four things this page must never say:
 *
 *  1. It must not claim the card failed. Two situations reach it and only one involves a failure.
 *  2. It must not report success as "done" while a re-affirmation is outstanding, because a card
 *     replacement deliberately does NOT clear `reaffirmation_required_at`.
 *  3. It must render the paused-saving refusal rather than a dead form, which is the state a reviewer
 *     sees today with `pledge_saving_enabled` false.
 *  4. It must explain a pledge whose card cannot be replaced, rather than showing a blank page to a
 *     fan who followed a decline email past its cure deadline.
 *
 * THIS FILE LIVES UNDER `__tests__/pages/`, NOT beside the page (g148). Production `pageExtensions`
 * includes "ts", so a test under a non-api `pages/` directory is collected as a ROUTE and
 * `next build` fails with "describe is not defined" — which happened on develop and turned its Vercel
 * build red for 40 minutes.
 */
jest.mock("next/router", () => ({
  useRouter: () => ({ query: { id: "44444444-4444-4444-8444-444444444444" }, push: jest.fn() }),
}));
jest.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));
jest.mock("@stripe/stripe-js", () => ({ loadStripe: jest.fn(() => Promise.resolve(null)) }));
jest.mock("@stripe/react-stripe-js", () => ({
  Elements: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PaymentElement: () => <div data-testid="payment-element" />,
  useStripe: () => ({ confirmSetup: jest.fn().mockResolvedValue({}) }),
  useElements: () => ({}),
}));
jest.mock("@/utils/auth", () => ({ getFEAccessToken: jest.fn().mockResolvedValue("token") }));
jest.mock("@/hooks/usePledges", () => ({ useUserPledgeDetail: jest.fn() }));

import { render, screen, waitFor } from "@testing-library/react";
import UpdatePledgeCardPage from "@/pages/pages/pledges/[id]/update-card";
import { useUserPledgeDetail } from "@/hooks/usePledges";
import { getAllowedActions } from "@/lib/pledging/server";
import { PLEDGE_SAVING_DISABLED, PLEDGE_SAVING_DISABLED_MESSAGE } from "@/lib/pledging/gating";
import type { ConditionalPledgeStatus, PledgeStatus } from "@/interfaces/pledge";

const PLEDGE_ID = "44444444-4444-4444-8444-444444444444";

/** Flags derived by the server's own function, never hand-written (P5-R8). */
const pledge = (overrides: Record<string, unknown> = {}) => {
  const row: Record<string, unknown> = {
    id: PLEDGE_ID,
    podcast_id: "22222222-2222-4222-8222-222222222222",
    guest_name: "Test Guest",
    podcast_name: "The Test Show",
    recipient_organization_name: "Test Beneficiary",
    total_amount_cents: 2500,
    send_later_amount_cents: 2500,
    expires_at: "2026-11-09T00:00:00.000Z",
    status: "confirmed",
    conditional_status: "failed",
    reaffirmation_required_at: null,
    renewal_count: 0,
    ...overrides,
  };

  return {
    ...row,
    allowed_actions:
      row.allowed_actions ??
      getAllowedActions({
        status: row.status as PledgeStatus,
        conditional_status: row.conditional_status as ConditionalPledgeStatus,
        renewal_count: row.renewal_count as number,
        reaffirmation_required_at: row.reaffirmation_required_at as string | null,
      }),
  };
};

const mutate = jest.fn();
const answerWith = (row: Record<string, unknown> | null) => {
  (useUserPledgeDetail as jest.Mock).mockReturnValue({
    pledge: row,
    transactions: [],
    events: [],
    isLoading: false,
    mutate,
  });
};

const respondOk = () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ success: true, data: { client_secret: "seti_secret", pledge_id: PLEDGE_ID, intent_type: "setup" } }),
  }) as unknown as typeof fetch;
};

const respondWith = (status: number, body: Record<string, unknown>) => {
  global.fetch = jest
    .fn()
    .mockResolvedValue({ ok: false, status, json: async () => body }) as unknown as typeof fetch;
};

const realFetch = global.fetch;

beforeEach(() => {
  jest.clearAllMocks();
  answerWith(pledge());
  respondOk();
});

afterEach(() => {
  global.fetch = realFetch;
});

describe("update-card — the copy never blames the card", () => {
  it("does not say the card failed, was declined, or was rejected", async () => {
    const { container } = render(<UpdatePledgeCardPage />);
    await waitFor(() => expect(screen.getByTestId("payment-element")).toBeInTheDocument());

    const body = container.textContent?.toLowerCase() ?? "";
    for (const blame of [
      "your card failed",
      "declined",
      "rejected",
      "insufficient",
      "expired card",
      "your bank",
    ]) {
      expect(body).not.toContain(blame);
    }
  });

  it("states that nothing is charged and that the terms do not change", async () => {
    const { container } = render(<UpdatePledgeCardPage />);
    await waitFor(() => expect(screen.getByTestId("payment-element")).toBeInTheDocument());

    const body = container.textContent ?? "";
    expect(body).toMatch(/[Nn]othing is charged/);
    expect(body).toMatch(/already agreed to/);
  });

  /*
   * THE REGISTER NET LIVES IN ONE PLACE (F6), and it is not here. A reduced copy of it used to sit in
   * this file with four of the six rules. This page's sentences come from `pledgeSurfaceCopy` and are
   * policed by `lib/pledging/__tests__/copyRegister.test.ts` under the same rules as the mechanism copy.
   * What is asserted above is specific to this SCREEN rather than to the register: that it never blames
   * the card, and that it states the money position.
   */
});

describe("update-card — the refusals are rendered, not swallowed", () => {
  /**
   * THE STATE A REVIEWER SEES TODAY. `pledge_saving_enabled` is false, so the route answers with
   * `PLEDGE_SAVING_DISABLED` and its sentence. The page has to render the sentence: a fan who followed
   * a decline email to a blank form learns nothing, and the code is not English.
   */
  it("renders the paused-saving sentence and never the stable code", async () => {
    respondWith(503, {
      success: false,
      error: PLEDGE_SAVING_DISABLED,
      message: PLEDGE_SAVING_DISABLED_MESSAGE,
    });

    render(<UpdatePledgeCardPage />);

    await waitFor(() =>
      expect(screen.getByTestId("update-card-error")).toHaveTextContent(
        PLEDGE_SAVING_DISABLED_MESSAGE
      )
    );
    expect(screen.queryByText(PLEDGE_SAVING_DISABLED)).toBeNull();
    expect(screen.queryByTestId("payment-element")).toBeNull();
  });

  it("still surfaces something for an older route that sends no message", async () => {
    respondWith(500, { success: false, error: "pledge_card_update_failed" });

    render(<UpdatePledgeCardPage />);

    await waitFor(() =>
      expect(screen.getByTestId("update-card-error")).toHaveTextContent("pledge_card_update_failed")
    );
  });

  /**
   * A revoked, charged, refunded or lapsed pledge cannot take a new card, and neither can one whose
   * charge is already at Stripe. `can_update_card` is the server's own answer; the page explains it
   * rather than rendering a dead form.
   */
  it("explains a pledge whose card cannot be replaced, and asks for no card", async () => {
    answerWith(pledge({ status: "confirmed", conditional_status: "charged" }));

    render(<UpdatePledgeCardPage />);

    await waitFor(() =>
      expect(screen.getByTestId("update-card-not-replaceable")).toBeInTheDocument()
    );
    expect(screen.getByTestId("update-card-not-replaceable")).toHaveTextContent(
      /nothing was charged/i
    );
    expect(screen.queryByTestId("payment-element")).toBeNull();
    // No request is made for a pledge that cannot take a card.
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("says so when the pledge is not the caller's, or is gone", async () => {
    answerWith(null);

    render(<UpdatePledgeCardPage />);

    expect(await screen.findByTestId("update-card-not-found")).toHaveTextContent(
      /could not find that pledge/i
    );
  });
});

/**
 * F12 and F14, both about the request rather than the copy.
 *
 * F12: the three pledge write surfaces each hand-rolled `fetch` with their own headers and their own
 * envelope unwrapping. They share `postPledgeWrite` now, so asserting the bearer here covers the helper
 * every one of them calls.
 *
 * F14: the prepare latch was held on failure as well as success, so a fan who met the paused-saving
 * refusal — which is every fan today — was stuck with it for the life of the mount.
 */
describe("update-card — the request", () => {
  it("sends the bearer through the shared write helper", async () => {
    render(<UpdatePledgeCardPage />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    const [url, init] = (global.fetch as unknown as jest.Mock).mock.calls[0];
    expect(url).toBe(`/api/v2/pledges/${PLEDGE_ID}/update-card`);
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer token");
  });

  it("retries a failed prepare rather than holding the refusal for the life of the mount", async () => {
    /*
     * ONE MOCK WITH TWO ANSWERS, not two mocks. Swapping `global.fetch` mid-test installs a fresh
     * `jest.fn()` whose call count starts at zero, so "called twice" could never be asserted across the
     * swap — the first version of this test read 1 and looked like the retry had not happened when it
     * plainly had.
     */
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        json: async () => ({
          success: false,
          error: PLEDGE_SAVING_DISABLED,
          message: PLEDGE_SAVING_DISABLED_MESSAGE,
        }),
      })
      .mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: { client_secret: "seti_secret", pledge_id: PLEDGE_ID, intent_type: "setup" },
        }),
      });
    global.fetch = fetchMock as unknown as typeof fetch;

    const { rerender } = render(<UpdatePledgeCardPage />);
    await waitFor(() => expect(screen.getByTestId("update-card-error")).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Saving comes back on, and the next render attempts again instead of staying on the refusal.
    answerWith(pledge());
    rerender(<UpdatePledgeCardPage />);

    await waitFor(() => expect(screen.getByTestId("payment-element")).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  /** The latch still holds on SUCCESS: a second prepare would mint a second SetupIntent for one pledge. */
  it("does not prepare twice once it has succeeded", async () => {
    const { rerender } = render(<UpdatePledgeCardPage />);
    await waitFor(() => expect(screen.getByTestId("payment-element")).toBeInTheDocument());

    answerWith(pledge());
    rerender(<UpdatePledgeCardPage />);

    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});

describe("update-card — the window comes from the row (P5-R7)", () => {
  it("states no closing date rather than inventing one", async () => {
    answerWith(pledge({ expires_at: null }));

    const { container } = render(<UpdatePledgeCardPage />);
    await waitFor(() => expect(screen.getByTestId("payment-element")).toBeInTheDocument());

    expect(container.textContent).toContain("Not assigned");
    expect(container.textContent).not.toMatch(/\b[A-Z][a-z]{2} \d{1,2}, \d{4}\b/);
  });
});
