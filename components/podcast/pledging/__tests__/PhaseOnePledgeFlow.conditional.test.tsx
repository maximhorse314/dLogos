/**
 * D1: every pledge is conditional. The four now/later presets are gone, so the
 * flow must always submit 0:100 and must never offer a way to choose otherwise
 * (the server now 400s any other pair).
 *
 * The `attempt_key` assertions read the REAL request body that leaves the
 * browser rather than a mocked hook call. That is deliberate: the field is
 * added to a payload object which is forwarded by a request-builder hook whose
 * param type does not name it, so the only thing standing between the key and
 * the wire is structural pass-through. If anyone later rebuilds that payload
 * field by field, the key would vanish and every pledge would 400 with nothing
 * in the client to show it. These tests are what fails instead.
 */
jest.mock("@stripe/stripe-js", () => ({ loadStripe: jest.fn(() => Promise.resolve(null)) }));
jest.mock("@stripe/react-stripe-js", () => ({
  // Render children so the payment step (and its Back button) mounts.
  Elements: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PaymentElement: () => <div data-testid="payment-element" />,
  useStripe: () => ({ confirmSetup: jest.fn(), confirmPayment: jest.fn() }),
  useElements: () => ({}),
}));
// Imports utils/auth, which constructs a Supabase client at module load.
jest.mock("@/utils/auth", () => ({ getFEAccessToken: jest.fn().mockResolvedValue("test-token") }));
jest.mock("@/hooks/useRecentPledges", () => ({
  useRecentPledges: () => ({ pledges: [], totals: { total_fans: 0, total_amount_cents: 0 } }),
}));
jest.mock("@/hooks/usePodcastPledgeStats", () => ({
  usePodcastPledgeStats: () => ({
    stats: { total_amount_cents: 0, pledge_count: 0, unique_backers: 0 },
  }),
}));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { PhaseOnePledgeFlow } from "@/components/podcast/pledging/PhaseOnePledgeFlow";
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

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let fetchMock: jest.Mock;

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

/** Every pledge POST resolves to a SetupIntent, as the conditional-only server does. */
const okIntent = () => ({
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

const pledgePosts = () =>
  fetchMock.mock.calls.filter(([url]) => String(url).includes("/pledge"));

const bodyOf = (callIndex: number) =>
  JSON.parse(fetchMock.mock.calls.filter(([url]) => String(url).includes("/pledge"))[callIndex][1].body);

/** Walk beneficiary -> amount -> payment. The beneficiary has to load first. */
const reachPaymentStep = async (amountLabel: string) => {
  await screen.findByTestId("beneficiary-card");
  fireEvent.click(screen.getByRole("button", { name: /choose your amount/i }));
  fireEvent.click(await screen.findByRole("button", { name: amountLabel }));
  fireEvent.click(screen.getByRole("button", { name: /^continue with .* pledge$/i }));
};

beforeEach(() => {
  jest.clearAllMocks();
  fetchMock = jest.fn((url: unknown) =>
    Promise.resolve(String(url).includes("/beneficiary") ? okBeneficiary() : okIntent())
  );
  global.fetch = fetchMock as unknown as typeof fetch;
});

const renderFlow = () =>
  render(
    <PhaseOnePledgeFlow
      podcast={PODCAST}
      speaker={SPEAKER}
      onConfirmed={jest.fn()}
      onSkip={jest.fn()}
    />
  );

describe("PhaseOnePledgeFlow — conditional-only collapse", () => {
  it("submits 0:100 with no way to choose another split", async () => {
    renderFlow();
    await reachPaymentStep("$25");

    await waitFor(() => expect(pledgePosts()).toHaveLength(1));
    expect(bodyOf(0)).toMatchObject({
      total_amount_cents: 2500,
      split_now_percent: 0,
      split_later_percent: 100,
    });
  });

  it("renders no preset picker on the amount step", async () => {
    renderFlow();
    await screen.findByTestId("beneficiary-card");
    fireEvent.click(screen.getByRole("button", { name: /choose your amount/i }));
    fireEvent.click(await screen.findByRole("button", { name: "$25" }));

    // The picker lived behind this disclosure, so its absence is the guard.
    expect(screen.queryByRole("button", { name: /edit amounts/i })).toBeNull();
    for (const label of ["Popular", "All boost", "Split evenly", "All pledge"]) {
      expect(screen.queryByRole("button", { name: label })).toBeNull();
    }
  });

  it("never claims money was charged up front", async () => {
    renderFlow();
    await reachPaymentStep("$25");

    await waitFor(() => expect(pledgePosts()).toHaveLength(1));
    expect(screen.queryByText(/boost today/i)).toBeNull();
    expect(screen.getByText(/charged today/i)).toBeInTheDocument();
    expect(screen.getByText(/^Nothing$/)).toBeInTheDocument();
  });

  it("never asks the deleted pledge-causes endpoint", async () => {
    renderFlow();
    await reachPaymentStep("$25");

    await waitFor(() => expect(pledgePosts()).toHaveLength(1));
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).includes("pledge-causes"))
    ).toHaveLength(0);
  });
});

describe("PhaseOnePledgeFlow — attempt_key", () => {
  it("sends a uuid attempt_key on the wire", async () => {
    renderFlow();
    await reachPaymentStep("$25");

    await waitFor(() => expect(pledgePosts()).toHaveLength(1));
    expect(bodyOf(0).attempt_key).toMatch(UUID_V4);
  });

  it("still sends a uuid on a browser without crypto.randomUUID", async () => {
    // The server validates this field as a uuid, so the fallback has to produce
    // one. A timestamp-and-random string would be refused and the fan would be
    // told their pledge could not be prepared.
    const withoutRandomUUID = {
      getRandomValues: (buffer: Uint8Array) => {
        for (let index = 0; index < buffer.length; index += 1) buffer[index] = index * 7;
        return buffer;
      },
    };
    const original = globalThis.crypto;
    Object.defineProperty(globalThis, "crypto", {
      value: withoutRandomUUID,
      configurable: true,
    });

    try {
      renderFlow();
      await reachPaymentStep("$25");
      await waitFor(() => expect(pledgePosts()).toHaveLength(1));
      expect(bodyOf(0).attempt_key).toMatch(UUID_V4);
    } finally {
      Object.defineProperty(globalThis, "crypto", { value: original, configurable: true });
    }
  });

  it("reuses the same key when the fan retries the same submission", async () => {
    renderFlow();
    await reachPaymentStep("$25");
    await waitFor(() => expect(pledgePosts()).toHaveLength(1));

    // Back to the amount step and forward again, changing nothing: the server
    // must recognise this as the same attempt and return the intent it already
    // created rather than opening a second one.
    fireEvent.click(await screen.findByRole("button", { name: /back/i }));
    fireEvent.click(screen.getByRole("button", { name: /^continue with .* pledge$/i }));

    await waitFor(() => expect(pledgePosts()).toHaveLength(2));
    // Assert the shape before the equality: a dropped field would otherwise
    // satisfy `undefined === undefined` and this test would pass on the very
    // regression it exists to catch.
    expect(bodyOf(0).attempt_key).toMatch(UUID_V4);
    expect(bodyOf(1).attempt_key).toBe(bodyOf(0).attempt_key);
  });

  it("mints a new key when the fan changes the amount", async () => {
    renderFlow();
    await reachPaymentStep("$25");
    await waitFor(() => expect(pledgePosts()).toHaveLength(1));

    fireEvent.click(await screen.findByRole("button", { name: /back/i }));
    fireEvent.click(screen.getByRole("button", { name: "$50" }));
    fireEvent.click(screen.getByRole("button", { name: /^continue with .* pledge$/i }));

    await waitFor(() => expect(pledgePosts()).toHaveLength(2));
    expect(bodyOf(1).total_amount_cents).toBe(5000);
    expect(bodyOf(1).attempt_key).toMatch(UUID_V4);
    expect(bodyOf(1).attempt_key).not.toBe(bodyOf(0).attempt_key);
  });
});
