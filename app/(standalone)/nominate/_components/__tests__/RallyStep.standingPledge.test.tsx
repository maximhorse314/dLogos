/**
 * A returning pledger's pledge cards in the rally deck (see the describe below).
 */
import React from "react";
import { renderRally as renderRallyStep, type RallyInput } from "./rallyHarness";
import type { Payoff } from "@/lib/nominate/logic";
import type { Show, Speaker } from "@/lib/nominate/data";

// The one share carousel, stubbed: it lists the slides it is handed and which one it opens on.
jest.mock("@/app/_shared/share/ShareImageCarousel", () => ({
  ShareImageCarousel: ({ slides, index = 0 }: { slides: { key: string }[]; index?: number }) => (
    <div data-testid="rally-card" data-slides={slides.map((s) => s.key).join(",")} data-index={index} />
  ),
}));
jest.mock("next/navigation", () => jest.requireActual("./rallyMocks").navigationMock);
jest.mock("@/app/_shared/share/useCatalystResearch", () => jest.requireActual("./rallyMocks").catalystResearchMock);
jest.mock("@/hooks/useShare", () => ({
  useShare: (args: { url?: string }) => {
    void args;
    return { share: jest.fn(), copied: false, canNativeShare: false };
  },
}));

// A fan's own cards are keyed by their profile slug: the returning pledger is signed in.
jest.mock("@/app/_shared/islands/viewer/ViewerProvider", () => ({
  useViewer: () => ({ status: "in", viewer: { display: { slug: "ankit-b-1a2b3c" } } }),
}));
jest.mock("../PairChip", () => ({ PairChip: () => <div data-testid="pair-chip" /> }));

const speaker: Speaker = {
  key: "michael-saylor",
  slug: "michael-saylor",
  profileId: "11111111-1111-4111-8111-111111111111",
  handle: "saylor",
  name: "Michael Saylor",
  shortName: "Michael",
  imageUrl: "",
  openCount: 1,
  totalVotes: 1000,
};

const show: Show = {
  key: "jre",
  slug: "the-joe-rogan-experience-684639a4",
  id: "23bc333e-295a-48d9-b873-0e3d5e882f95",
  name: "The Joe Rogan Experience",
  imageUrl: "",
  totals: { nominations: 50, votes: 5000 },
  domains: [],
};

const payoff: Payoff = {
  kind: "join",
  headline: "Michael Saylor on The Joe Rogan Experience",
  pill: "You'd be voter #1001",
  line: "1,000 fans have already asked for this.",
  votes: 1000,
  yourVote: 1001,
  href: "/podcasts/jre/guests/saylor",
};


const STANDING = { amountCents: 500, organizationName: "Center For Humane Technology", organizationLogoUrl: null };

function renderRally(over: Partial<RallyInput> = {}) {
  return renderRallyStep({ speaker, show, payoff, variant: "share", ...over });
}

const slidesOf = (container: HTMLElement) => (container.querySelector("[data-testid=rally-card]")?.getAttribute("data-slides") ?? "").split(",").filter(Boolean);
const dots = (container: HTMLElement) => slidesOf(container).length;

/*
 * A RETURNING PLEDGER. Every share control on the nomination page opens the deck
 * as a plain rally entry ("share"), so the in-flow `pledge` prop is null. The
 * viewer's standing pledge, read from its confirmed row on the server, still
 * earns its three cards and names the pledge in the message (2026-10-23). It does
 * not turn the step into the post-pledge step: the heading stays the share entry's.
 */
describe("Rally draws a returning pledger's own pledge cards", () => {
  it("adds the cause, figure and pair cards for a standing pledge", () => {
    const without = dots(renderRally().container);
    const { container, getByText } = renderRally({ standingPledge: STANDING, backerName: "Ankit B." });
    expect(dots(container)).toBe(without + 3);
    expect(getByText("Include pledge amount")).toBeTruthy();
  });

  it("opens on the lead pledge card when asked for the pledge family", () => {
    const { container } = renderRally({ standingPledge: STANDING, initialCardId: "pledge" });
    const on = Number(container.querySelector("[data-testid=rally-card]")?.getAttribute("data-index"));
    // Without a pledge the same ask falls back to the first card; with one it lands on a pledge card.
    expect(on).toBeGreaterThan(0);
    expect(slidesOf(container)[on]).toMatch(/pledge/);
  });

  it("keeps the share entry's heading but shares the pledge, not the bare vote", () => {
    const plain = renderRally();
    const heading = plain.container.querySelector("h2")?.textContent;
    const voteMessage = (plain.container.querySelector("textarea") as HTMLTextAreaElement).value;
    plain.unmount();
    const { container } = renderRally({ standingPledge: STANDING });
    expect(container.querySelector("h2")?.textContent).toBe(heading);
    const message = (container.querySelector("textarea") as HTMLTextAreaElement).value;
    expect(message).not.toBe(voteMessage);
    expect(message).toContain("voted and pledged");
    expect(message).toContain("$5 pledge to Center For Humane Technology");
  });

  it("tags Lily Tang Williams's causes in a pledge message, and only in one", () => {
    const lily = { ...speaker, key: "lily", slug: "lily-tang-williams-ab3e19", handle: "lily4liberty", name: "Lily Tang Williams" };
    const pledged = renderRally({ speaker: lily, standingPledge: STANDING });
    expect((pledged.container.querySelector("textarea") as HTMLTextAreaElement).value).toContain("cc @VoCommunism @StopFedEd @CatoInstitute");
    pledged.unmount();
    const voted = renderRally({ speaker: lily });
    expect((voted.container.querySelector("textarea") as HTMLTextAreaElement).value).not.toContain("@VoCommunism");
  });

  it("draws no pledge card without a standing pledge", () => {
    const { queryByText } = renderRally();
    expect(queryByText("Include pledge amount")).toBeNull();
  });
});
