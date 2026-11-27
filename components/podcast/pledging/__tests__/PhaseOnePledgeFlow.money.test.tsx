/**
 * O1 and D3 on screen: the fee is always the computed dollar figure, and the
 * earmark is what is left for the organization.
 *
 * The flat "5%" this replaces was false exactly where it mattered most. The fee
 * is `max(50c, 5%)`, so on a $1 pledge the real fee is half the pledge, and a
 * rate would have told that fan five cents. The $1 case is therefore the one
 * this file cares about most, not an edge case.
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
  PLEDGE_AGENCY_SENTENCE,
  PLEDGE_CONSENT_CLAUSES,
  PLEDGE_NOT_DEDUCTIBLE_SENTENCE,
  PLEDGE_REVOCATION_SENTENCE,
} from "@/lib/pledging/copy";
import {
  PLEDGE_MAX_AMOUNT_CENTS,
  PLEDGE_MIN_AMOUNT_CENTS,
  buildPledgeConsentText,
  estimatePledgeFeeCents,
  formatCents,
  formatConsentDate,
  formatConsentMoney,
} from "@/lib/pledging/shared";
import { PodcastPledgeCreateSchema } from "@/schemas/podcast-pledge";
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

/** The flow's own money formatter: formatCents trims "$12.5", which reads broken. */
const formatMoney = (cents: number) =>
  cents % 100 === 0
    ? formatCents(cents)
    : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);

/** A minimal valid create body, varied only by amount. */
const pledgeBody = (totalAmountCents: number) => ({
  total_amount_cents: totalAmountCents,
  split_now_percent: 0,
  split_later_percent: 100,
  attempt_key: "88888888-8888-4888-8888-888888888888",
});

const ORGANIZATION_NAME = "Test Beneficiary";
const ASSIGNMENT_ID = "55555555-5555-4555-8555-555555555555";
const EXPIRES_AT = "2026-11-09T00:00:00.000Z";

/**
 * What the SERVER composed and stored for a $25 pledge against this fixture. The
 * client no longer builds this, so it arrives on the prepared intent; using the
 * real builder here keeps these assertions about real composition rather than a
 * hand-written approximation of it.
 */
const SERVER_CONSENT_TEXT = buildPledgeConsentText({
  totalAmountCents: 2500,
  earmarkCents: 2375,
  feeCents: 125,
  beneficiaryName: ORGANIZATION_NAME,
  beneficiaryEin: "12-3456789",
  beneficiaryAssignmentId: ASSIGNMENT_ID,
  expiresAt: EXPIRES_AT,
  isPublic: true,
});

let fetchMock: jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  fetchMock = jest.fn((url: unknown) => {
    if (String(url).includes("/beneficiary")) {
      return Promise.resolve({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            organization: {
              id: "11111111-1111-4111-8111-111111111111",
              name: ORGANIZATION_NAME,
              ein: "12-3456789",
              website_url: null,
              display_description: "A verified organization.",
            },
            assignment_id: ASSIGNMENT_ID,
            set_by_role: "admin",
          },
        }),
      });
    }
    return Promise.resolve({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          client_secret: "seti_test_secret",
          pledge_id: "44444444-4444-4444-8444-444444444444",
          intent_type: "setup",
          expires_at: EXPIRES_AT,
          consent_text: SERVER_CONSENT_TEXT,
        },
      }),
    });
  });
  global.fetch = fetchMock as unknown as typeof fetch;
});

const renderFlow = () =>
  render(
    <PhaseOnePledgeFlow podcast={PODCAST} speaker={SPEAKER} onConfirmed={jest.fn()} onSkip={jest.fn()} />
  );

const openAmountStep = async () => {
  await screen.findByTestId("beneficiary-card");
  fireEvent.click(screen.getByRole("button", { name: /choose your amount/i }));
};

const enterCustomAmount = (dollars: string) => {
  fireEvent.click(screen.getByRole("button", { name: /^custom$/i }));
  fireEvent.change(screen.getByPlaceholderText(/enter an amount/i), {
    target: { value: dollars },
  });
};

describe("PhaseOnePledgeFlow — the fee is a figure, never a rate", () => {
  it("shows the exact fee and earmark for a preset amount", async () => {
    renderFlow();
    await openAmountStep();
    fireEvent.click(screen.getByRole("button", { name: "$25" }));

    // $25 pledge: 5% is $1.25, so the earmark is $23.75.
    expect(screen.getByText("$1.25")).toBeInTheDocument();
    expect(screen.getByText("$23.75")).toBeInTheDocument();
    expect(screen.getByText(`Earmarked for ${ORGANIZATION_NAME}`)).toBeInTheDocument();
  });

  it("shows the 50 cent floor honestly on a $1 pledge", async () => {
    renderFlow();
    await openAmountStep();
    enterCustomAmount("1");

    // The whole reason the percentage had to go: 5% of $1 is 5 cents, the real
    // fee is 50 cents, and the fan gets told the real one.
    expect(estimatePledgeFeeCents(100)).toBe(50);
    const figures = screen.getAllByText("$0.50");
    expect(figures.length).toBeGreaterThan(0);
    expect(screen.queryByText("$0.05")).toBeNull();
  });

  it("states the bounds the SERVER enforces, derived from the shared constants", async () => {
    renderFlow();
    await openAmountStep();
    // Above whatever the ceiling is, so the hint renders for any bound.
    enterCustomAmount(String(PLEDGE_MAX_AMOUNT_CENTS / 100 + 1));

    // Built from the constants, not from the literals the client used to declare.
    // The old assertion pinned the client's own copy of the range, so it stayed
    // green while the client rendered a range the server refuses. O1 is flagged
    // provisional, so that divergence was expected to happen.
    const expected = `Enter between ${formatMoney(PLEDGE_MIN_AMOUNT_CENTS)} and ${formatMoney(
      PLEDGE_MAX_AMOUNT_CENTS
    )}.`;
    expect(screen.getByText(expected)).toBeInTheDocument();
  });

  it("matches the schema's bounds, so the fan is never told a range the server refuses", () => {
    // The seam this closes is client-to-server, so it is asserted against the
    // schema rather than against another copy of the numbers.
    expect(PodcastPledgeCreateSchema.safeParse(pledgeBody(PLEDGE_MIN_AMOUNT_CENTS)).success).toBe(true);
    expect(PodcastPledgeCreateSchema.safeParse(pledgeBody(PLEDGE_MAX_AMOUNT_CENTS)).success).toBe(true);
    expect(PodcastPledgeCreateSchema.safeParse(pledgeBody(PLEDGE_MIN_AMOUNT_CENTS - 1)).success).toBe(false);
    expect(PodcastPledgeCreateSchema.safeParse(pledgeBody(PLEDGE_MAX_AMOUNT_CENTS + 1)).success).toBe(false);
  });

  /**
   * M2. The two formatters differ ONLY on whole dollars: formatCents trims "$5"
   * where formatConsentMoney writes "$5.00". A $25 pledge has a $1.25 fee, which
   * both render identically, so the first version of this test could not have
   * detected the defect it was written for. A $100 pledge has a $5.00 fee, which
   * is the case that diverges.
   */
  it("interpolates the fee tooltip with the consent's own formatter", async () => {
    renderFlow();
    await openAmountStep();
    enterCustomAmount("100");
    fireEvent.click(screen.getByRole("button", { name: /^continue with .* pledge$/i }));
    await screen.findByTestId("payment-element");

    // The fee for $100 is $5.00 in the consent, "$5" through the display formatter.
    expect(formatConsentMoney(500)).toBe("$5.00");
    expect(formatMoney(500)).toBe("$5");

    // Radix renders tooltip content only while open, and it opens on focus.
    fireEvent.focus(screen.getByRole("button", { name: /about the dLogos platform fee/i }));

    // findAll, not find: Radix renders tooltip content in more than one node (a
    // visible copy and an announced one), and every copy has to agree.
    const clauses = await screen.findAllByText(
      PLEDGE_CONSENT_CLAUSES.fee(formatConsentMoney(500))
    );
    expect(clauses.length).toBeGreaterThan(0);
    // The display-formatter version of the same sentence must not be what renders.
    expect(screen.queryByText(PLEDGE_CONSENT_CLAUSES.fee(formatMoney(500)))).toBeNull();
  });

  it("renders no percentage anywhere in the flow", async () => {
    renderFlow();
    await openAmountStep();
    fireEvent.click(screen.getByRole("button", { name: "$25" }));
    fireEvent.click(screen.getByRole("button", { name: /^continue with .* pledge$/i }));
    await screen.findByTestId("payment-element");

    // Covers the review step's fee row and its tooltip trigger label.
    expect(document.body.textContent).not.toMatch(/\d\s?%/);
    expect(document.body.textContent).not.toMatch(/\bpercent\b/i);
  });
});

describe("PhaseOnePledgeFlow — the agent model, not the old revenue model", () => {
  const reachPayment = async () => {
    renderFlow();
    await openAmountStep();
    fireEvent.click(screen.getByRole("button", { name: "$25" }));
    fireEvent.click(screen.getByRole("button", { name: /^continue with .* pledge$/i }));
    await screen.findByTestId("payment-element");
  };

  /**
   * F5. The original guard banned the STRING "deductib", which would have blocked
   * O4's phase-1 posture: counsel wants an explicit not-deductible disclaimer at
   * the point of consent. What must never appear is a POSITIVE claim, so that is
   * what this asserts. The old copy's "corporate charitable contribution" framing
   * stays banned outright, because it describes dLogos as the giver.
   */
  it("never claims a pledge IS deductible", async () => {
    await reachPayment();
    fireEvent.click(screen.getByRole("button", { name: /view pledge terms and conditions/i }));
    await screen.findByTestId("consent-text");

    const text = (document.body.textContent ?? "").replace(/\s+/g, " ");

    expect(text).not.toMatch(/\bis\s+tax[- ]deductible/i);
    expect(text).not.toMatch(/\byour\s+(pledge|contribution|donation)\s+is\s+deductible/i);
    expect(text).not.toMatch(/\btax[- ]deductible\s+(donation|contribution|gift)\b/i);
    expect(text).not.toMatch(/\bclaim\b[^.]*\bdeduction\b/i);
    expect(text).not.toMatch(/\bwrite[- ]?off\b/i);
    // dLogos is the agent, not the giver.
    expect(text).not.toMatch(/corporate charitable contribution/i);
  });

  /**
   * The presence half of F5 (O4 recommendation (b), counsel's phase-1 posture).
   * The sentence lives in the hashed preimage rather than as a UI aside, so what
   * a fan reads about tax is the thing they affirm.
   */
  it("states plainly that a pledge is not deductible, inside the consent text", async () => {
    await reachPayment();
    fireEvent.click(screen.getByRole("button", { name: /view pledge terms and conditions/i }));

    expect(await screen.findByTestId("consent-text")).toHaveTextContent(
      PLEDGE_NOT_DEDUCTIBLE_SENTENCE
    );
  });

  it("states the agency sentence from the shared copy source", async () => {
    await reachPayment();
    // Inside the consent text, which is the one place it is stated on this step.
    fireEvent.click(screen.getByRole("button", { name: /view pledge terms and conditions/i }));
    expect(await screen.findByTestId("consent-text")).toHaveTextContent(PLEDGE_AGENCY_SENTENCE);
  });

  /**
   * F2. This step used to carry three versions of the charge mechanism, two of
   * agency and two of revocation, one of them a drifted inline restatement that
   * dropped "one time" and "no amount is held". A fan reading two versions of the
   * same term has to work out which one binds, and the drifted one is never the
   * one that is hashed.
   *
   * Counted over the WHOLE step including the opened terms disclosure, and by
   * occurrences of the sentence in the text rather than by element, so moving a
   * sentence into a different node cannot hide a duplicate.
   */
  it("states each operative sentence exactly once across the whole step", async () => {
    await reachPayment();
    fireEvent.click(screen.getByRole("button", { name: /view pledge terms and conditions/i }));
    await screen.findByTestId("consent-text");

    const text = (document.body.textContent ?? "").replace(/\s+/g, " ");
    const occurrences = (needle: string) => text.split(needle.replace(/\s+/g, " ")).length - 1;

    // Labelled so a failure names the duplicated fact rather than a loop index.
    const operative: Array<[string, string]> = [
      ["agency", PLEDGE_AGENCY_SENTENCE],
      ["revocation", PLEDGE_REVOCATION_SENTENCE],
      ["charge trigger", PLEDGE_CONSENT_CLAUSES.charge(formatConsentDate(EXPIRES_AT))],
      ["renewal ceiling", PLEDGE_CONSENT_CLAUSES.renewal()],
      ["deductibility", PLEDGE_CONSENT_CLAUSES.deductibility()],
    ];

    for (const [label, sentence] of operative) {
      expect({ label, count: occurrences(sentence) }).toEqual({ label, count: 1 });
    }
  });

  it("carries no hand-written restatement of the charge mechanism", async () => {
    await reachPayment();
    fireEvent.click(screen.getByRole("button", { name: /view pledge terms and conditions/i }));
    await screen.findByTestId("consent-text");

    const text = (document.body.textContent ?? "").replace(/\s+/g, " ");
    // The exact drifted sentence that used to sit under the consent text.
    expect(text).not.toContain("Your card is saved now and nothing is captured");
    // Any second "charged one time" phrasing beyond the consent clause's own.
    expect(text.split("charged one time").length - 1).toBe(1);
  });

  it("names the organization as the one money is released to", async () => {
    await reachPayment();
    expect(screen.getByText("Released to")).toBeInTheDocument();
    expect(screen.getByText(ORGANIZATION_NAME)).toBeInTheDocument();
  });
});

/**
 * Item 8. The amount step names the deadline, and the consent text states the same
 * deadline as a UTC day. Rendered in the reader's timezone a fan west of UTC reads
 * two different dates for one fact, on one screen, one of which is the one they
 * affirm.
 */
describe("PhaseOnePledgeFlow — presets the server would refuse do not render", () => {
  it("drops an out-of-bounds preset instead of offering a dead button", async () => {
    const overCap = PLEDGE_MAX_AMOUNT_CENTS + 100000;
    render(
      <PhaseOnePledgeFlow
        podcast={{ ...PODCAST, page_config: { pledge_amounts: [2500, overCap] } } as unknown as Podcast}
        speaker={SPEAKER}
        onConfirmed={jest.fn()}
        onSkip={jest.fn()}
      />
    );
    await openAmountStep();

    // The in-range preset is offered.
    expect(screen.getByRole("button", { name: "$25" })).toBeInTheDocument();
    // The out-of-range one is not, so there is no button whose amount the server
    // refuses and no disabled Continue with nothing explaining it (the bounds hint
    // only renders in the custom branch).
    expect(screen.queryByRole("button", { name: formatCents(overCap) })).toBeNull();
  });
});

describe("PhaseOnePledgeFlow — the expiry is one date, or no date", () => {
  /**
   * Before a pledge exists there IS no expiry: the row's is set server-side. The
   * amount step used to print now-plus-90-days as the deadline the charge depends
   * on, which is a guess the fan cannot distinguish from the real thing.
   */
  it("names the window, not a guessed date, before the pledge is prepared", async () => {
    renderFlow();
    await openAmountStep();
    fireEvent.click(screen.getByRole("button", { name: "$25" }));

    const shown = screen.getByText(/Charged only if the episode happens/i).textContent ?? "";
    expect(shown).toContain("within the next 3 months");

    // No date at all, in any timezone: a month name would mean a date was derived.
    expect(shown).not.toMatch(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/);
  });

  it("shows the server's day, formatted as the consent states it, once prepared", async () => {
    renderFlow();
    await openAmountStep();
    fireEvent.click(screen.getByRole("button", { name: "$25" }));
    fireEvent.click(screen.getByRole("button", { name: /^continue with .* pledge$/i }));
    await screen.findByTestId("payment-element");

    // Back to the amount step, where the intent's expiry is now known.
    fireEvent.click(screen.getByRole("button", { name: /back/i }));

    const consentDay = formatConsentDate(EXPIRES_AT);
    const shown =
      (await screen.findByText(/Charged only if the episode happens by/i)).textContent ?? "";

    expect(shown).toContain(consentDay);
    // The same day the hashed text states, so one screen cannot show two.
    expect(SERVER_CONSENT_TEXT).toContain(consentDay);

    // The fixture expiry is midnight UTC, so a timezone behind UTC formats the
    // PREVIOUS day locally. That divergence is what formatConsentDate prevents.
    const localDay = new Date(EXPIRES_AT).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    if (localDay !== consentDay) {
      expect(shown).not.toContain(localDay);
    }
  });
});

describe("PhaseOnePledgeFlow — the consent text is the server's, not the client's", () => {
  it("shows the stored sentence, carrying this pledge's own facts", async () => {
    renderFlow();
    await openAmountStep();
    fireEvent.click(screen.getByRole("button", { name: "$25" }));
    fireEvent.click(screen.getByRole("button", { name: /^continue with .* pledge$/i }));
    await screen.findByTestId("payment-element");

    fireEvent.click(screen.getByRole("button", { name: /view pledge terms and conditions/i }));

    // Byte compare, not toHaveTextContent: the consent composes with real
    // newlines since the P5 readability pass, and jest-dom normalizes the
    // element's whitespace but not the expected string's, so the matcher can
    // never match a multi-line sentence it is in fact rendering verbatim.
    await waitFor(() =>
      expect(screen.getByTestId("consent-text").textContent).toBe(SERVER_CONSENT_TEXT)
    );
    // The facts a reader can check by eye, so a wrong-pledge string cannot pass. The
    // ASSIGNMENT UUID used to be one of them and left the sentence on 2026-08-19; the EIN
    // is what identifies the recipient now, and it is asserted ABSENT so the simplification
    // cannot be quietly undone here after `consentV2.test.ts` pinned it.
    expect(screen.getByTestId("consent-text")).toHaveTextContent(ORGANIZATION_NAME);
    expect(screen.getByTestId("consent-text")).toHaveTextContent("12-3456789");
    expect(screen.getByTestId("consent-text")).not.toHaveTextContent(ASSIGNMENT_ID);
  });

  /**
   * The client used to compose this string itself. If the server sends none there
   * is nothing this component could truthfully substitute, so it shows no terms
   * panel rather than an approximation of a legal artifact.
   */
  it("shows no terms panel at all when the server sent no sentence", async () => {
    fetchMock = jest.fn((url: unknown) => {
      if (String(url).includes("/beneficiary")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: {
              organization: {
                id: "11111111-1111-4111-8111-111111111111",
                name: ORGANIZATION_NAME,
                ein: "12-3456789",
                website_url: null,
                display_description: "A verified organization.",
              },
              assignment_id: ASSIGNMENT_ID,
              set_by_role: "admin",
            },
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            client_secret: "seti_test_secret",
            pledge_id: "44444444-4444-4444-8444-444444444444",
            intent_type: "setup",
            expires_at: EXPIRES_AT,
          },
        }),
      });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    renderFlow();
    await openAmountStep();
    fireEvent.click(screen.getByRole("button", { name: "$25" }));
    fireEvent.click(screen.getByRole("button", { name: /^continue with .* pledge$/i }));
    await screen.findByTestId("payment-element");

    expect(screen.queryByRole("button", { name: /view pledge terms and conditions/i })).toBeNull();
    expect(screen.queryByTestId("consent-text")).toBeNull();
  });

  /**
   * The server composes and stores the operative sentence and now returns it on
   * the prepared intent. When it does, the flow must render THAT rather than
   * recomposing the same sentence from the same parts: two composers is how a fan
   * gets refused at confirm over a difference they cannot see, such as a live
   * organization name against its frozen snapshot.
   */
  it("renders the server's own sentence verbatim when the intent carries one", async () => {
    const serverSentence =
      "You pledge $25.00 toward this episode. Terms exactly as the server stored them.";
    fetchMock = jest.fn((url: unknown) => {
      if (String(url).includes("/beneficiary")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: {
              organization: {
                id: "11111111-1111-4111-8111-111111111111",
                name: ORGANIZATION_NAME,
                ein: "12-3456789",
                website_url: null,
                display_description: "A verified organization.",
              },
              assignment_id: ASSIGNMENT_ID,
              set_by_role: "admin",
            },
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            client_secret: "seti_test_secret",
            pledge_id: "44444444-4444-4444-8444-444444444444",
            intent_type: "setup",
            expires_at: EXPIRES_AT,
            consent_text: serverSentence,
          },
        }),
      });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    renderFlow();
    await openAmountStep();
    fireEvent.click(screen.getByRole("button", { name: "$25" }));
    fireEvent.click(screen.getByRole("button", { name: /^continue with .* pledge$/i }));
    await screen.findByTestId("payment-element");
    fireEvent.click(screen.getByRole("button", { name: /view pledge terms and conditions/i }));

    const rendered = await screen.findByTestId("consent-text");
    // Byte-identical to the server's sentence (see the matcher note above) —
    // and not the locally composed one alongside it.
    expect(rendered.textContent).toBe(serverSentence);
  });

});
