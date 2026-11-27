import { render, screen } from "@testing-library/react";
import { NominationPresentedByStrip } from "../NominationPresentedByStrip";
import { NominationSponsorsSection } from "../NominationSponsorsSection";
import type { NominationSponsor } from "@/services/nominations";

const sponsor = (
  name: string,
  tier: string,
  extra: Partial<NominationSponsor> = {}
): NominationSponsor => ({
  id: name,
  name,
  logo_url: null, // null → wordmark fallback, so the name renders as text
  link: "https://example.com",
  accent_color: "#000000",
  tagline: `${name} tagline`,
  comment: `${name} is backing this`,
  metadata: { tier },
  sort_order: 0,
  ...extra,
});

describe("NominationPresentedByStrip", () => {
  it("renders only Gold sponsors", () => {
    render(
      <NominationPresentedByStrip
        sponsors={[sponsor("Strike", "gold"), sponsor("Swan", "silver")]}
      />
    );
    expect(screen.getByText("Presented by")).toBeInTheDocument();
    expect(screen.getByText("Strike")).toBeInTheDocument();
    expect(screen.queryByText("Swan")).not.toBeInTheDocument();
  });

  it("renders nothing when there are no Gold sponsors", () => {
    const { container } = render(
      <NominationPresentedByStrip sponsors={[sponsor("Swan", "silver")]} />
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("NominationSponsorsSection", () => {
  it("groups sponsors by tier and shows their comment", () => {
    render(
      <NominationSponsorsSection
        sponsors={[
          sponsor("Strike", "gold"),
          sponsor("Swan", "silver"),
          sponsor("Bitwise", "bronze"),
        ]}
      />
    );
    expect(screen.getByText("Gold sponsors")).toBeInTheDocument();
    expect(screen.getByText("Silver sponsors")).toBeInTheDocument();
    expect(screen.getByText("Bronze sponsors")).toBeInTheDocument();
    expect(screen.getByText("Strike is backing this")).toBeInTheDocument();
  });

  it("renders nothing when there are no sponsors", () => {
    const { container } = render(<NominationSponsorsSection sponsors={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("promo mode", () => {
  it("strip shows the open Gold/Presenting slot (no price pill, no subtext)", () => {
    render(<NominationPresentedByStrip sponsors={[]} promo />);
    expect(screen.getByText("Presented by")).toBeInTheDocument();
    expect(screen.getByText("Your Brand")).toBeInTheDocument();
    expect(screen.getByText(/Presenting sponsor/i)).toBeInTheDocument();
    // The price pill and the "Founding Presenting Sponsor" subtext were removed.
    expect(screen.queryByText(/from \$5K/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Founding Presenting Sponsor/i)).not.toBeInTheDocument();
  });

  it("section renders tiered YOUR BRAND placeholders", () => {
    render(<NominationSponsorsSection sponsors={[]} promo />);
    expect(screen.getByText("Campaign Made Possible By")).toBeInTheDocument();
    expect(screen.getByText("Gold sponsors")).toBeInTheDocument();
    expect(screen.getByText("Silver sponsors")).toBeInTheDocument();
    expect(screen.getByText("Bronze sponsors")).toBeInTheDocument();
    expect(screen.getAllByText(/Become a sponsor/).length).toBeGreaterThan(0);
    // gold 3 + silver 5 + bronze 3 = 11 open slots.
    expect(screen.getAllByText("Your Brand")).toHaveLength(11);
  });
});
