import { render, screen, within } from "@testing-library/react";
import { rankShows, rankTopics } from "../../_lib/derive";
import { buildPageModel } from "../../_lib/model";
import { RequestedBody } from "../sections/Requested";
import { TopicsBody } from "../sections/Topics";

const STAGING = "https://nlwezarmekvpiyifvudk.supabase.co";

describe("RequestedBody", () => {
  it("stands the top three on the podium in rank order and ranks every show below", async () => {
    const model = buildPageModel("hassabis", { stream: "off" }, STAGING);
    render(await RequestedBody({ model }));
    const ranked = rankShows(model.mock.requested);
    const podium = Array.from(screen.getByRole("list", { name: "Top three" }).children);
    expect(podium.map((li) => li.getAttribute("data-rank"))).toEqual(["1", "2", "3"]);
    expect(podium[0].textContent).toContain(ranked[0].show.name);
    expect(screen.getByRole("list", { name: "Every requested show" }).children).toHaveLength(ranked.length);
  });

  it("gives every show a Vote link that opens the flow with the pair locked", async () => {
    const model = buildPageModel("hassabis", { stream: "off" }, STAGING);
    render(await RequestedBody({ model }));
    const first = model.research.identity.firstName;
    for (const show of model.mock.requested) {
      const link = screen.getByRole("link", { name: `Vote for ${first} on ${show.show.name}` });
      expect(link.getAttribute("href")).toBe(model.showVoteHref[show.id]);
    }
  });
});

describe("TopicsBody", () => {
  it("splits questions from themes, most upvoted first, each with its show", async () => {
    const model = buildPageModel("musk", { stream: "off" }, STAGING);
    render(await TopicsBody({ model }));
    const questions = within(screen.getByRole("list", { name: "Questions" })).getAllByRole("listitem");
    const ranked = rankTopics(model.mock.topics).filter((t) => t.kind === "question");
    expect(questions).toHaveLength(ranked.length);
    expect(questions[0].textContent).toContain(ranked[0].text);
    expect(questions[0].textContent).toContain("For Lex Fridman Podcast");
  });
});
