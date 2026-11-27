/**
 * The summary used to state "Sent today $0 ✓ charged" unconditionally. Under
 * conditional-only pledging that row is always zero, so it asserted a charge
 * that never happened. It is now guarded rather than deleted, because a pledge
 * made before the collapse really did capture a portion up front and this same
 * component still renders those.
 */
import { render, screen } from "@testing-library/react";
import { PledgeConfirmedSummary } from "@/components/podcast/pledging/PledgeConfirmedSummary";
import type { PledgeResult } from "@/components/podcast/v3/universal-share/types";
import { formatConsentDate } from "@/lib/pledging/shared";

const result = (overrides: Partial<PledgeResult> = {}): PledgeResult => ({
  amount_cents: 2500,
  pledge_id: "55555555-5555-4555-8555-555555555555",
  organization_name: "Test Beneficiary",
  split_now_percent: 0,
  split_later_percent: 100,
  send_now_amount_cents: 0,
  send_later_amount_cents: 2500,
  expires_at: "2026-11-09T00:00:00.000Z",
  ...overrides,
});

describe("PledgeConfirmedSummary", () => {
  it("claims no charge for a conditional pledge", () => {
    render(<PledgeConfirmedSummary pledgeResult={result()} onPledgeMore={jest.fn()} />);

    expect(screen.queryByText(/sent today/i)).toBeNull();
    expect(screen.queryByText(/✓ charged/)).toBeNull();
    expect(screen.getByText(/charged if published/i)).toBeInTheDocument();
  });

  it("still reports the charged portion of a pre-collapse pledge", () => {
    render(
      <PledgeConfirmedSummary
        pledgeResult={result({
          split_now_percent: 20,
          split_later_percent: 80,
          send_now_amount_cents: 500,
          send_later_amount_cents: 2000,
        })}
        onPledgeMore={jest.fn()}
      />
    );

    expect(screen.getByText(/sent today/i)).toBeInTheDocument();
    expect(screen.getByText(/✓ charged/)).toBeInTheDocument();
  });

  it("drops the now/later percentage row, which one shape cannot vary", () => {
    render(<PledgeConfirmedSummary pledgeResult={result()} onPledgeMore={jest.fn()} />);

    expect(screen.queryByText(/^Split$/)).toBeNull();
    expect(screen.queryByText(/% now/)).toBeNull();
  });
});

/**
 * I3 and M3. The deadline the authorization turns on was rendered with the display
 * formatter on this file while its sibling in the same directory used the consent
 * formatter, so the same fact could read as two different days for a fan west of
 * UTC. And the row's label said "Charged if released", which inverts the phase's
 * vocabulary: release is the earmark reaching the charity, which happens AFTER the
 * charge, so the label read as "charged if the money already moved".
 */
describe("PledgeConfirmedSummary — the deadline and the vocabulary", () => {
  // Midnight UTC, so every timezone behind UTC formats the PREVIOUS day locally.
  const EXPIRES_AT = "2026-11-09T00:00:00.000Z";

  it("renders the expiry as the consent states it, not in the reader's timezone", () => {
    render(<PledgeConfirmedSummary pledgeResult={result({ expires_at: EXPIRES_AT })} onPledgeMore={jest.fn()} />);

    const consentDay = formatConsentDate(EXPIRES_AT);
    expect(screen.getByText(new RegExp(`by ${consentDay}`))).toBeInTheDocument();

    const localDay = new Date(EXPIRES_AT).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    if (localDay !== consentDay) {
      expect(screen.queryByText(new RegExp(`by ${localDay}`))).toBeNull();
    }
  });

  it("says charged if CONFIRMED, the same term its siblings use", () => {
    render(<PledgeConfirmedSummary pledgeResult={result()} onPledgeMore={jest.fn()} />);

    expect(screen.getByText("Charged if published")).toBeInTheDocument();
    expect(screen.queryByText(/charged if released/i)).toBeNull();
  });
});

/**
 * ONE EMERALD PANEL FOR EVERY STATE (Track C item 5). `PledgeResult` carries no `status` and no
 * `conditional_status`, so this component rendered "Pledge confirmed" in green over a pledge that was
 * failed, revoked, expired, refunded, charging or waiting on a re-affirmation. The state pair now
 * arrives through the optional `outcome` prop, which is `commitPledge`'s return shape: the A→C seam.
 */
describe("PledgeConfirmedSummary — the state it is actually in", () => {
  type Outcome = NonNullable<Parameters<typeof PledgeConfirmedSummary>[0]["outcome"]>;
  const outcomeFor = (
    status: string,
    conditionalStatus: string,
    reaffirmationRequiredAt: string | null = null
  ) => ({ status, conditionalStatus, reaffirmationRequiredAt }) as unknown as Outcome;

  it("keeps saying confirmed for a live conditional pledge", () => {
    render(
      <PledgeConfirmedSummary
        pledgeResult={result()}
        onPledgeMore={jest.fn()}
        outcome={outcomeFor("confirmed", "active")}
      />
    );

    expect(screen.getByTestId("summary-headline")).toHaveTextContent("Pledge confirmed");
  });

  /** The behaviour every existing caller had, preserved so Track B's mounts do not change. */
  it("assumes live when no outcome is passed", () => {
    render(<PledgeConfirmedSummary pledgeResult={result()} onPledgeMore={jest.fn()} />);
    expect(screen.getByTestId("summary-headline")).toHaveTextContent("Pledge confirmed");
  });

  it.each([
    ["confirmed", "canceled", "Pledge revoked", /nothing was charged/i],
    ["expired", "expired", "The window closed", /nothing was charged/i],
    ["refunded", "refunded", "Pledge refunded", /refunded in full/i],
    ["confirmed", "failed", "The charge did not go through", /nothing was charged/i],
    ["confirmed", "charged", "Charged and released", /released to the beneficiary/i],
    ["confirmed", "charging", "The episode is published", /charge is being prepared/i],
    ["pending", "none", "Card saved, confirming", /nothing has been charged/i],
  ])("does not claim confirmed for (%s, %s)", (status, conditional, headline, detail) => {
    render(
      <PledgeConfirmedSummary
        pledgeResult={result()}
        onPledgeMore={jest.fn()}
        outcome={outcomeFor(status, conditional)}
      />
    );

    expect(screen.getByTestId("summary-headline")).toHaveTextContent(headline as string);
    expect(screen.getByTestId("summary-detail")).toHaveTextContent(detail as RegExp);
    expect(screen.queryByText("Pledge confirmed")).toBeNull();
  });

  it("does not describe a pledge needing a re-affirmation as simply confirmed", () => {
    render(
      <PledgeConfirmedSummary
        pledgeResult={result()}
        onPledgeMore={jest.fn()}
        outcome={outcomeFor("confirmed", "active", "2026-09-01T00:00:00.000Z")}
      />
    );

    expect(screen.getByTestId("summary-headline")).toHaveTextContent("These terms need confirming");
  });

  /**
   * THE COLOUR HAS TO AGREE WITH THE SENTENCE. Emerald over "Pledge revoked" is the original defect in
   * a new form, so the tone is asserted against the rendered classes rather than trusted.
   */
  it("does not paint a settled or failed state green", () => {
    for (const [status, conditional] of [
      ["confirmed", "canceled"],
      ["expired", "expired"],
      ["confirmed", "failed"],
    ] as const) {
      const { container, unmount } = render(
        <PledgeConfirmedSummary
          pledgeResult={result()}
          onPledgeMore={jest.fn()}
          outcome={outcomeFor(status, conditional)}
        />
      );

      expect(container.innerHTML).not.toMatch(/emerald/);
      unmount();
    }
  });
});

/** P5-R7 at this surface: `toPledgeResult` cannot smuggle a synthesized date through. */
describe("PledgeConfirmedSummary — an unassigned window", () => {
  it("states there is no closing date rather than printing an invalid one", () => {
    render(
      <PledgeConfirmedSummary pledgeResult={result({ expires_at: "" })} onPledgeMore={jest.fn()} />
    );

    expect(screen.getByTestId("summary-window-unassigned")).toBeInTheDocument();
    expect(screen.queryByText(/Invalid Date/)).toBeNull();
  });
});
