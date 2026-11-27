import { render, screen, within } from "@testing-library/react";
import { formatInt } from "../../_lib/format";
import { buildPageModel } from "../../_lib/model";
import { Hero } from "../Hero";

// The share island is a client component with its own suite; the overview is what is under test.
jest.mock("../islands/ShareButton", () => ({ ShareButton: () => null }));

const STAGING = "https://nlwezarmekvpiyifvudk.supabase.co";

describe("Hero", () => {
  it("puts the top fans in the overview, linked to the Fans section", () => {
    const model = buildPageModel("musk", { stream: "off" }, STAGING);
    render(<Hero model={model} />);
    const glance = screen.getByRole("navigation", { name: "At a glance" });
    const link = within(glance).getByRole("link", { name: /Top fans/ });
    expect(link.getAttribute("href")).toBe("#fans");
    expect(link.textContent).toContain(formatInt(model.triad.fans.count));
    expect(link.textContent).toContain(`Led by ${model.triad.fans.leader.name}`);
    expect(within(glance).getAllByRole("link")).toHaveLength(4);
  });

  it("says how many of the causes the campaigns fund, as the Causes section does", () => {
    const model = buildPageModel("musk", { stream: "off" }, STAGING);
    render(<Hero model={model} />);
    const funded = new Set(model.mock.campaigns.map((c) => c.causeIndex)).size;
    const count = model.research.causes.length;
    // The case the caption once got wrong: a cause no dLogos campaign funds yet.
    expect(funded).toBeLessThan(count);
    const glance = screen.getByRole("navigation", { name: "At a glance" });
    const link = within(glance).getByRole("link", { name: /^Causes/ });
    expect(link.textContent).toContain(
      `For ${funded} of ${count} causes, through ${model.mock.campaigns.length} dLogos campaigns.`,
    );
  });
});
