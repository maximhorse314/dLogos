import { render, screen } from "@testing-library/react";
import { fundingForCause } from "../../_lib/derive";
import { formatUsd } from "../../_lib/format";
import { buildPageModel } from "../../_lib/model";
import { CausesBody } from "../sections/Causes";

const STAGING = "https://nlwezarmekvpiyifvudk.supabase.co";

describe("CausesBody", () => {
  it("states each cause's real record with its sources", async () => {
    const model = buildPageModel("lebron", { stream: "off" }, STAGING);
    render(await CausesBody({ model }));
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    for (const cause of model.research.causes) {
      expect(screen.getByRole("heading", { name: cause.name })).toBeTruthy();
      expect(hrefs).toContain(cause.org.url);
      expect(hrefs).toContain(cause.why.source.url);
      for (const g of cause.giving) expect(hrefs).toContain(g.source.url);
    }
  });

  it("shows what the dLogos campaigns have raised toward their goals", async () => {
    const model = buildPageModel("lebron", { stream: "off" }, STAGING);
    const { container } = render(await CausesBody({ model }));
    const funding = fundingForCause(model.mock.campaigns, 0);
    expect(container.textContent).toContain(`${formatUsd(funding.raisedUsd)} raised of ${formatUsd(funding.goalUsd)}`);
  });

  it("says plainly when no campaign funds a cause yet", async () => {
    const model = buildPageModel("lebron", { stream: "off" }, STAGING);
    const bare = { ...model, mock: { ...model.mock, campaigns: model.mock.campaigns.filter((c) => c.causeIndex === 0) } };
    render(await CausesBody({ model: bare }));
    // Every cause but the first now has no campaign.
    expect(screen.getAllByText(/No dLogos campaign funds this cause yet/)).toHaveLength(model.research.causes.length - 1);
  });
});
