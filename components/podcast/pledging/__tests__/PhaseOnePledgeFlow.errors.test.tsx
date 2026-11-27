/**
 * The server writes two halves per failure: a stable `error` code and a `message` written
 * for the fan. This component was setting a generic sentence that won the `||` against the
 * hook's error, so every one of those messages was unreachable in the UI: the kill-switch
 * sentence, all four PledgeRequestError messages, and the consent-mismatch instruction.
 *
 * These assertions are made THROUGH the component boundary — what is rendered, not what a
 * mock was called with — because the defect was entirely in the rendering precedence.
 */
jest.mock("@stripe/stripe-js", () => ({ loadStripe: jest.fn(() => Promise.resolve(null)) }));
jest.mock("@stripe/react-stripe-js", () => ({
  Elements: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  // Exposes a way to report card completion, because the submit button is disabled until
  // the real element says it is complete. Without it the consent path is unreachable.
  PaymentElement: ({ onChange }: { onChange?: (e: { complete: boolean }) => void }) => (
    <div data-testid="payment-element">
      <button type="button" data-testid="complete-card" onClick={() => onChange?.({ complete: true })}>
        complete card
      </button>
    </div>
  ),
  useStripe: () => ({
    confirmSetup: jest.fn().mockResolvedValue({ error: null }),
    confirmPayment: jest.fn(),
  }),
  useElements: () => ({}),
}));
jest.mock("@/utils/auth", () => ({ getFEAccessToken: jest.fn().mockResolvedValue("test-token") }));
jest.mock("@/hooks/useRecentPledges", () => ({
  useRecentPledges: () => ({ pledges: [], totals: { total_fans: 0, total_amount_cents: 0 } }),
}));
jest.mock("@/hooks/usePodcastPledgeStats", () => ({
  usePodcastPledgeStats: () => ({ stats: { total_amount_cents: 0, pledge_count: 0, unique_backers: 0 } }),
}));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

const hookState: {
  preparePledgeIntent: jest.Mock;
  recordConsent: jest.Mock;
  waitForPledgeConfirmation: jest.Mock;
  error: string | null;
} = {
  preparePledgeIntent: jest.fn(),
  recordConsent: jest.fn(),
  waitForPledgeConfirmation: jest.fn(),
  error: null,
};

jest.mock("@/hooks/usePodcastPledge", () => ({
  usePodcastPledge: () => ({
    preparePledgeIntent: hookState.preparePledgeIntent,
    recordConsent: hookState.recordConsent,
    waitForPledgeConfirmation: hookState.waitForPledgeConfirmation,
    isPreparing: false,
    error: hookState.error,
  }),
}));

import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { PhaseOnePledgeFlow } from "@/components/podcast/pledging/PhaseOnePledgeFlow";
import type { Podcast } from "@/interfaces/podcast";
import type { UserIdentity } from "@/interfaces/petition";
import { formatConsentDate } from "@/lib/pledging/shared";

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

/**
 * The beneficiary is now READ from the server (D4), not chosen, so every render of
 * this flow makes a GET before the amount step is reachable. The fetch mock therefore
 * has to route by URL: a single blanket resolve would answer the beneficiary read with
 * a SetupIntent envelope and the flow would sit on its loading state forever.
 */
const BENEFICIARY = {
  organization: {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Test Beneficiary",
    ein: "12-3456789",
    website_url: "https://example.org",
    display_description: "A verified organization.",
  },
  assignment_id: "55555555-5555-4555-8555-555555555555",
  set_by_role: "admin" as const,
};

const okBeneficiary = () => ({
  ok: true,
  json: async () => ({ success: true, data: BENEFICIARY, message: null, error: null }),
});

const GENERIC = "We couldn't prepare your pledge payment. Please try again.";

const renderFlow = () =>
  render(
    <PhaseOnePledgeFlow podcast={PODCAST} speaker={SPEAKER} onConfirmed={jest.fn()} onSkip={jest.fn()} />
  );

/** Walk beneficiary -> amount -> payment, which is where prepare fires. */
const reachPaymentStep = async () => {
  await screen.findByTestId("beneficiary-card");
  fireEvent.click(screen.getByRole("button", { name: /choose your amount/i }));
  fireEvent.click(await screen.findByRole("button", { name: "$25" }));
  fireEvent.click(screen.getByRole("button", { name: /^continue with .* pledge$/i }));
  // The click fires prepare; let it settle (and set its state) inside act.
  await act(async () => {});
};

beforeEach(() => {
  jest.clearAllMocks();
  // Only the beneficiary read goes over fetch here: the pledge call is mocked at
  // the hook, which is the boundary these assertions are about.
  global.fetch = jest.fn(() => Promise.resolve(okBeneficiary())) as unknown as typeof fetch;
  hookState.error = null;
  hookState.preparePledgeIntent = jest.fn();
  hookState.recordConsent = jest.fn();
  hookState.waitForPledgeConfirmation = jest.fn();
});

describe("PhaseOnePledgeFlow — the server's message reaches the fan", () => {
  // Exactly the shape usePodcastPledge produces: it stores the server's sentence in its
  // own `error` and resolves null.
  it.each([
    ["the kill-switch sentence", "Pledging is paused right now. Nothing was saved and nothing was charged."],
    ["pledge_not_enabled_for_podcast", "This show is not accepting pledges yet."],
    ["nominee_not_found", "We could not find that guest."],
    ["organization_unavailable", "That organization is not available to receive pledges. Please choose another."],
    ["podcast_not_found", "We could not find that show."],
  ])("renders %s rather than the generic", async (_label, serverMessage) => {
    hookState.error = serverMessage;
    hookState.preparePledgeIntent = jest.fn().mockResolvedValue(null);

    renderFlow();
    await reachPaymentStep();

    expect(await screen.findByText(serverMessage)).toBeInTheDocument();
    expect(screen.queryByText(GENERIC)).not.toBeInTheDocument();
  });

  // The component had NO .catch at all, so a rejecting prepare produced an unhandled
  // rejection and no error UI whatsoever.
  it("renders the message when the hook REJECTS instead of resolving null", async () => {
    hookState.preparePledgeIntent = jest
      .fn()
      .mockRejectedValue(new Error("This show is not accepting pledges yet."));

    renderFlow();
    await reachPaymentStep();

    expect(await screen.findByText("This show is not accepting pledges yet.")).toBeInTheDocument();
    expect(screen.queryByText(GENERIC)).not.toBeInTheDocument();
  });

  it("falls back to the generic only when nothing has anything to say", async () => {
    hookState.error = null;
    hookState.preparePledgeIntent = jest.fn().mockResolvedValue(null);

    renderFlow();
    await reachPaymentStep();

    expect(await screen.findByText(GENERIC)).toBeInTheDocument();
  });

  it("falls back to the generic when the rejection carries no message", async () => {
    hookState.preparePledgeIntent = jest.fn().mockRejectedValue(new Error(""));

    renderFlow();
    await reachPaymentStep();

    expect(await screen.findByText(GENERIC)).toBeInTheDocument();
  });

  it("shows no error at all on the happy path", async () => {
    hookState.preparePledgeIntent = jest.fn().mockResolvedValue({
      client_secret: "seti_test_secret",
      pledge_id: "44444444-4444-4444-8444-444444444444",
      intent_type: "setup",
      expires_at: "2026-11-09T00:00:00.000Z",
    });

    renderFlow();
    await reachPaymentStep();

    await waitFor(() => expect(screen.getByTestId("payment-element")).toBeInTheDocument());
    expect(screen.queryByText(GENERIC)).not.toBeInTheDocument();
  });

  it("surfaces the consent-mismatch instruction instead of the generic save error", async () => {
    const consentMessage =
      "Those terms do not match your pledge any more. Please review it and confirm again.";
    hookState.preparePledgeIntent = jest.fn().mockResolvedValue({
      client_secret: "seti_test_secret",
      pledge_id: "44444444-4444-4444-8444-444444444444",
      intent_type: "setup",
      expires_at: "2026-11-09T00:00:00.000Z",
    });
    // recordConsent resolves false after storing the server's sentence in the hook's
    // error. The real hook does that with setError, which re-renders the OUTER component
    // and so refreshes the `serverError` prop in the same batch as the inner's own
    // setConsentFailed. A plain mock cannot re-render the outer, so the error is seeded
    // here rather than mutated mid-call -- same end state, without pretending a mutated
    // module variable triggers React.
    hookState.error = consentMessage;
    hookState.recordConsent = jest.fn().mockResolvedValue(false);

    renderFlow();
    await reachPaymentStep();
    await waitFor(() => expect(screen.getByTestId("payment-element")).toBeInTheDocument());

    fireEvent.click(screen.getByTestId("complete-card"));
    fireEvent.click(screen.getByRole("button", { name: "Confirm pledge" }));

    expect(await screen.findByText(consentMessage)).toBeInTheDocument();
    expect(screen.queryByText("We couldn't save your confirmation. Please try again.")).not.toBeInTheDocument();
  });
});

/**
 * I2, spec S23. The confirmation step derived its charge window from
 * PLEDGE_EXPIRY_WINDOW_DAYS ("within 3 months") on the one step that holds the
 * row's real expiry, immediately after the fan affirmed a sentence naming an exact
 * UTC day. Once renewal ships (180 days, and the renewal clause is inside the
 * hashed preimage) that copy would have been simply wrong for a renewed pledge.
 *
 * The expectation is derived from the fixture ROW, so a constant creeping back
 * cannot satisfy it.
 */
describe("PhaseOnePledgeFlow — the confirmation states the row's own deadline", () => {
  /** A row whose expiry is deliberately NOT 90 days out, as a renewed one would be. */
  const CONFIRMED = {
    id: "44444444-4444-4444-8444-444444444444",
    total_amount_cents: 2500,
    send_now_amount_cents: 0,
    send_later_amount_cents: 2500,
    fee_cents: 125,
    earmark_cents: 2375,
    expires_at: "2027-03-04T00:00:00.000Z",
    recipient_organization_name: "Test Beneficiary",
  };

  const reachConfirmation = async () => {
    hookState.preparePledgeIntent = jest.fn().mockResolvedValue({
      client_secret: "seti_test_secret",
      pledge_id: CONFIRMED.id,
      intent_type: "setup",
      expires_at: CONFIRMED.expires_at,
      consent_text: "Server consent text.",
    });
    hookState.recordConsent = jest.fn().mockResolvedValue(true);
    hookState.waitForPledgeConfirmation = jest.fn().mockResolvedValue(CONFIRMED);

    renderFlow();
    await reachPaymentStep();
    await waitFor(() => expect(screen.getByTestId("payment-element")).toBeInTheDocument());

    fireEvent.click(screen.getByTestId("complete-card"));
    fireEvent.click(screen.getByRole("button", { name: "Confirm pledge" }));

    await screen.findByText(/backing this conversation/i);
  };

  it("names the day from the row, formatted as the consent states it", async () => {
    await reachConfirmation();

    const expected = formatConsentDate(CONFIRMED.expires_at);
    expect(screen.getByText(new RegExp(`published by ${expected}`))).toBeInTheDocument();
  });

  it("states no duration derived from the constant", async () => {
    await reachConfirmation();

    const text = (document.body.textContent ?? "").replace(/\s+/g, " ");
    // "within N months" is what the constant produced, and it is wrong the moment
    // a pledge is renewed to a different window.
    expect(text).not.toMatch(/within \d+ months/i);
    expect(text).not.toContain("within 3 months");
  });
});
