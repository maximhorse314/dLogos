/**
 * R6. The one thing this panel must never get wrong is which reservations a human
 * has to look at, and the one thing it must never imply is that an unreadable list
 * is a clear one.
 *
 * P5-R1b converted the panel from SWR to TanStack Query, so the double is `useQuery` rather than
 * `useSWR`. Every assertion below is unchanged: they are about what the panel RENDERS for a given
 * payload, which is exactly the behaviour the conversion had to preserve.
 */
jest.mock("@tanstack/react-query", () => ({ useQuery: jest.fn() }));
jest.mock("@/components/pledges/authedFetch", () => ({
  useOptionalAccessToken: () => "token",
  fetchAuthedJson: jest.fn(),
}));

import { render, screen } from "@testing-library/react";
import { useQuery } from "@tanstack/react-query";
import { PledgeObservabilityPanel } from "@/legacy/to-port/components/pledges/PledgeObservabilityPanel";

const mockQuery = useQuery as unknown as jest.Mock;

const staleRow = (overrides: Record<string, unknown> = {}) => ({
  attempt_id: "a1",
  pledge_id: "p1",
  purpose: "conditional_charge",
  attempt_key: "key-1",
  human_only: true,
  reserved_at: "2026-08-01T00:00:00.000Z",
  age_hours: 48,
  backer_id: "b1",
  podcast_id: "pod1",
  pledge_status: "confirmed",
  pledge_conditional_status: "active",
  total_amount_cents: 2500,
  ...overrides,
});

function answerWith(payload: Record<string, unknown>) {
  mockQuery.mockReturnValue({ data: payload, error: undefined, isLoading: false });
}

const EMPTY = { staleReservations: [], anomalies: [], missingReceipts: [], unavailable: [] };

beforeEach(() => jest.clearAllMocks());

describe("PledgeObservabilityPanel — the human-only split", () => {
  it("reads the predicate's human_only flag rather than re-deriving it", () => {
    // A row whose purpose does NOT say conditional_charge but which the predicate
    // marked human_only must still land in the human-only list. Re-deriving the
    // split in the component would silently offer it up as garbage-collectable.
    answerWith({
      ...EMPTY,
      staleReservations: [staleRow({ purpose: "something_else", human_only: true })],
    });

    render(<PledgeObservabilityPanel />);

    expect(screen.getByText("Human only")).toBeInTheDocument();
    expect(screen.getByText(/Pledge p1/)).toBeInTheDocument();
    // "None." appears under Setup, not under Conditional charge.
    expect(screen.getAllByText("None.").length).toBe(3);
  });

  it("puts a replay-safe setup reservation on the setup list", () => {
    answerWith({
      ...EMPTY,
      staleReservations: [
        staleRow({ attempt_id: "a2", pledge_id: "p2", purpose: "setup", human_only: false }),
      ],
    });

    render(<PledgeObservabilityPanel />);

    expect(screen.getByText(/Pledge p2/)).toBeInTheDocument();
    expect(screen.getByText(/setup · reserved/)).toBeInTheDocument();
  });

  it("states that a conditional reservation is never retried automatically", () => {
    answerWith({ ...EMPTY, staleReservations: [staleRow()] });

    render(<PledgeObservabilityPanel />);

    // Stripe idempotency keys expire in ~24h, so a replay is a second charge.
    expect(screen.getByText(/never retried automatically/i)).toBeInTheDocument();
    expect(screen.getByText(/second charge/i)).toBeInTheDocument();
  });

  it("offers no resolve control anywhere", () => {
    answerWith({
      ...EMPTY,
      staleReservations: [staleRow()],
      anomalies: [
        {
          event_id: "e1",
          pledge_id: "p3",
          event_type: "payment_ignored",
          flag: "ignored",
          reason: null,
          description: "A payment_failed arrived with no charge in flight.",
          observed_status: "confirmed",
          observed_conditional_status: "active",
          current_status: "confirmed",
          current_conditional_status: "active",
          backer_id: null,
          podcast_id: null,
          occurred_at: "2026-08-01T00:00:00.000Z",
        },
      ],
    });

    render(<PledgeObservabilityPanel />);

    // The predicates are stateless: a row leaves by someone fixing the pledge.
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("PledgeObservabilityPanel — the operator guidance reads as sentences", () => {
  it("keeps the space before the inline code element", () => {
    // JSX drops a newline adjacent to a tag, so `While\n<code>` renders the text
    // node "Whilepledge_communications_enabled". `px-1` masks it visually while
    // the copied and screen-read text stays glued, which is the version that
    // matters, so the assertion is on textContent rather than on appearance.
    answerWith(EMPTY);

    const { container } = render(<PledgeObservabilityPanel />);

    expect(container.textContent).toContain("While pledge_communications_enabled is false");
    expect(container.textContent).not.toContain("Whilepledge_communications_enabled");
  });

  it("separates the designed pre-flip backlog from a fresh miss", () => {
    // Conflating them sends an operator hunting for a fault in rows that are
    // behaving exactly as designed.
    answerWith(EMPTY);

    const { container } = render(<PledgeObservabilityPanel />);

    expect(container.textContent).toMatch(/BEFORE the switch is turned on/);
    expect(container.textContent).toMatch(/stay\s+listed permanently/);
    expect(container.textContent).toMatch(/Only a row\s+affirmed AFTER the flip means a fresh miss/);
  });
});

describe("PledgeObservabilityPanel — an unread list is not a clear list", () => {
  it("names the predicates that could not be read", () => {
    answerWith({ ...EMPTY, unavailable: ["staleReservations", "missingReceipts"] });

    render(<PledgeObservabilityPanel />);

    const warning = screen.getByTestId("observability-unavailable");
    expect(warning).toHaveTextContent("Stale charge reservations");
    expect(warning).toHaveTextContent("Missing receipts");
    expect(warning).toHaveTextContent(/does not mean they are clear/i);
  });

  it("shows no warning when everything read cleanly", () => {
    answerWith(EMPTY);

    render(<PledgeObservabilityPanel />);

    expect(screen.queryByTestId("observability-unavailable")).toBeNull();
    // Four empty lists, not three: stale reservations render as two, because
    // conditional-charge and setup are different decisions.
    expect(screen.getAllByText("None.").length).toBe(4);
  });

  it("refuses to report all-clear when the whole fetch failed", () => {
    mockQuery.mockReturnValue({ data: undefined, error: new Error("boom"), isLoading: false });

    render(<PledgeObservabilityPanel />);

    expect(screen.getByText(/Treat it as unknown, not as clear/i)).toBeInTheDocument();
    expect(screen.queryByText("None.")).toBeNull();
  });
});
