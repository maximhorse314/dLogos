/**
 * The retry page renders `loadError` verbatim into its error panel, and
 * postRetryIntent threw the envelope's stable CODE. A fan sent here to complete a
 * failed conditional charge was shown "pledge_charging_disabled" rather than a
 * sentence telling them what happened.
 */
jest.mock("next/router", () => ({
  useRouter: () => ({ query: { id: "44444444-4444-4444-8444-444444444444" }, push: jest.fn() }),
}));
jest.mock("@stripe/stripe-js", () => ({ loadStripe: jest.fn(() => Promise.resolve(null)) }));
jest.mock("@stripe/react-stripe-js", () => ({
  Elements: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PaymentElement: () => <div data-testid="payment-element" />,
  useStripe: () => ({ confirmPayment: jest.fn() }),
  useElements: () => ({}),
}));
jest.mock("@/utils/auth", () => ({
  getFEAccessToken: jest.fn().mockResolvedValue("test-token"),
}));
jest.mock("@/hooks/usePledges", () => ({ useUserPledgeDetail: jest.fn() }));
jest.mock("@/hooks/usePodcastPledge", () => ({
  usePodcastPledge: () => ({ waitForPledgeConfirmation: jest.fn() }),
}));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

import { render, screen, waitFor } from "@testing-library/react";
import CompletePledgePage from "@/pages/pages/pledges/[id]/complete";
import { loadStripe } from "@stripe/stripe-js";
import { useUserPledgeDetail } from "@/hooks/usePledges";

/** conditional_status "failed" with a later amount is what opens the retry state. */
const FAILED_PLEDGE = {
  id: "44444444-4444-4444-8444-444444444444",
  podcast_id: "22222222-2222-4222-8222-222222222222",
  guest_name: "Test Guest",
  podcast_name: "The Test Show",
  recipient_organization_name: "Test Beneficiary",
  send_later_amount_cents: 2500,
  expires_at: "2026-11-09T00:00:00.000Z",
  conditional_status: "failed",
};

const respondWith = (body: Record<string, unknown>) => {
  global.fetch = jest
    .fn()
    .mockResolvedValue({ ok: false, status: 503, json: async () => body }) as unknown as typeof fetch;
};

beforeEach(() => {
  jest.clearAllMocks();
  (useUserPledgeDetail as jest.Mock).mockReturnValue({
    pledge: FAILED_PLEDGE,
    transactions: [],
    events: [],
    isLoading: false,
    mutate: jest.fn(),
  });
});

describe("complete pledge page — envelope errors", () => {
  it("renders the user-facing sentence, not the error code", async () => {
    respondWith({
      success: false,
      error: "pledge_charging_disabled",
      message: "Charging is paused right now. Nothing was charged.",
    });

    render(<CompletePledgePage />);

    await waitFor(() =>
      expect(
        screen.getByText("Charging is paused right now. Nothing was charged.")
      ).toBeInTheDocument()
    );
    expect(screen.queryByText(/pledge_charging_disabled/)).toBeNull();
  });

  it("still renders the code for an older route that sends no message", async () => {
    respondWith({ success: false, error: "pledge_charging_disabled" });

    render(<CompletePledgePage />);

    // Not the sentence, but not an empty panel either.
    await waitFor(() =>
      expect(screen.getByText("pledge_charging_disabled")).toBeInTheDocument()
    );
  });
});

/**
 * F4. THE HEADER WAS UNCONDITIONAL: "Complete later pledge" over "Your bank needs you to finish the
 * later charge in-session" rendered above an outcome panel saying the pledge was revoked, expired or
 * already charged. The page instructed an action on a pledge with nothing left to do, and its two halves
 * contradicted each other. It is derived from the same outcome resolution now.
 */
describe("complete pledge page — the header does not instruct action on a settled pledge", () => {
  const settled = (overrides: Record<string, unknown>) =>
    (useUserPledgeDetail as jest.Mock).mockReturnValue({
      pledge: { ...FAILED_PLEDGE, ...overrides },
      transactions: [],
      events: [],
      isLoading: false,
      mutate: jest.fn(),
    });

  it("instructs only in the retry state", () => {
    render(<CompletePledgePage />);
    expect(screen.getByTestId("complete-header")).toHaveTextContent("Complete later pledge");
  });

  it.each([
    ["confirmed", "canceled", "Pledge revoked"],
    ["expired", "expired", "The window closed"],
    ["confirmed", "charged", "Charged and released"],
    ["refunded", "refunded", "Pledge refunded"],
  ])("states what happened for (%s, %s) and gives no instruction", (status, conditional, headline) => {
    settled({ status, conditional_status: conditional });

    render(<CompletePledgePage />);

    expect(screen.getByTestId("complete-header")).not.toHaveTextContent("Complete later pledge");
    expect(screen.queryByText(/your bank needs you to finish/i)).toBeNull();
    // The outcome panel below carries what actually happened.
    expect(screen.getByText(headline as string)).toBeInTheDocument();
  });

  /** The old sentence collapsed all of these into "This pledge no longer needs attention." */
  it("no longer collapses every state into one sentence", () => {
    settled({ status: "expired", conditional_status: "expired" });

    render(<CompletePledgePage />);

    expect(screen.queryByText(/no longer needs attention/i)).toBeNull();
    expect(screen.getByText(/nothing was charged/i)).toBeInTheDocument();
  });

  /**
   * F3, ROUND 2: THIS TEST WAS VACUOUS AND IS REBUILT.
   *
   * The first version rendered the page and asserted `loadStripe` had not been called. It could never
   * fail: the call it was looking for happens at MODULE SCOPE, during the import at the top of this
   * file, and `jest.clearAllMocks()` in `beforeEach` wipes that record before any test body runs. So
   * reverting the fix — putting `loadStripe(...)` back at module scope — still passed. A test that
   * cannot fail against the exact defect it names is worse than no test, because it reports the defect
   * as fixed.
   *
   * The honest version has to observe the mock at IMPORT time, so it clears the mock first, re-imports
   * the page in an isolated module registry, and asserts nothing was called during that import. Both
   * directions were proven: green as written, red against a temporary module-scope revert.
   */
  it("does not call loadStripe while merely importing the page", () => {
    const stripeModule = jest.requireMock("@stripe/stripe-js") as { loadStripe: jest.Mock };
    stripeModule.loadStripe.mockClear();

    /*
     * A `require` rather than an `import`, because the point is to trigger module EVALUATION at a moment
     * this test controls. A static import is hoisted to the top of the file, which is exactly the
     * evaluation whose side effect this test exists to observe.
     */
    jest.isolateModules(() => {
      require("@/pages/pages/pledges/[id]/complete");
    });

    expect(stripeModule.loadStripe).not.toHaveBeenCalled();
  });

  /**
   * And it IS called once a form is actually needed, so the lazy path is not merely dead code. Without
   * this pair, "never called" would be satisfiable by never calling it at all.
   */
  it("calls loadStripe once a retry form is rendered", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          client_secret: "pi_secret",
          pledge_id: FAILED_PLEDGE.id,
          intent_type: "payment",
        },
      }),
    }) as unknown as typeof fetch;

    render(<CompletePledgePage />);

    await waitFor(() => expect(screen.getByTestId("payment-element")).toBeInTheDocument());
    expect(loadStripe as unknown as jest.Mock).toHaveBeenCalled();
  });
});
