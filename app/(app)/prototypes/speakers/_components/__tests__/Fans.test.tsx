import { render, screen } from "@testing-library/react";
import { FAN_STATUSES, rankFans } from "../../_lib/derive";
import { formatInt } from "../../_lib/format";
import { buildPageModel } from "../../_lib/model";
import { FansBody } from "../sections/Fans";

const STAGING = "https://nlwezarmekvpiyifvudk.supabase.co";

describe("FansBody", () => {
  it("stands the top three on the podium and gives each status to exactly one fan", async () => {
    const model = buildPageModel("lebron", { stream: "off" }, STAGING);
    render(await FansBody({ model }));
    const podium = Array.from(screen.getByRole("list", { name: "Top three fans" }).children);
    expect(podium.map((li) => li.getAttribute("data-rank"))).toEqual(["1", "2", "3"]);
    expect(podium[0].textContent).toContain(rankFans(model.mock.fans)[0].name);
    for (const status of FAN_STATUSES) expect(screen.getAllByText(status)).toHaveLength(1);
  });

  it("counts the fans beyond the leaderboard", async () => {
    const model = buildPageModel("lebron", { stream: "off" }, STAGING);
    const { container } = render(await FansBody({ model }));
    const more = formatInt(model.mock.fanCount - model.mock.fans.length);
    expect(container.textContent).toContain(`${more} more fans back ${model.research.identity.firstName}.`);
  });
});
