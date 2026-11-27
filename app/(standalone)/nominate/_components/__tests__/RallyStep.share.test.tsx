/**
 * The share verb, pinned at the chokepoint (S5).
 *
 * This is a MONEY CLAIM in copy a fan posts publicly: with `pledgedAmountCents` set,
 * production's own generator writes "Just voted **and pledged** for X". Forcing that field
 * on for every variant left 680/680 tests green, so the gate that keeps it off a plain vote
 * was one edit from false with nothing in the way.
 *
 * `generateShareMessage` is deliberately NOT mocked — it is the thing under test, via the
 * text that reaches `useShare`. Only the surfaces around it are stubbed: `useShare` itself
 * (its module builds the supabase client at import), the card, and the pair chip.
 */
import React from "react";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderRally as renderRallyStep, type RallyInput } from "./rallyHarness";
import type { Payoff } from "@/lib/nominate/logic";
import type { Show, Speaker } from "@/lib/nominate/data";

/** Captures the text the share chokepoint was bound with. */
const shareArgs: { current: { text?: string } | null } = { current: null };
/** The share action itself, so a test can assert what a share recorded. */
const mockShare = jest.fn();
// ViewerProvider imports the viewer's Server Action module, whose session read awaits `connection()`; jsdom cannot load `next/server`.
jest.mock("next/server", () => ({ connection: async () => undefined }));
// The card asks the server for each image paged to (a Server Action): not under test here.
// The one share carousel, stubbed: the slides it is handed (by key) and the slide it shows.
jest.mock("@/app/_shared/share/ShareImageCarousel", () => ({
  ShareImageCarousel: ({ slides, index }: { slides: { key: string }[]; index?: number }) => (
    <div data-testid="rally-card" data-slides={slides.map((s) => s.key).join(",")} data-index={index} />
  ),
}));
jest.mock("next/navigation", () => jest.requireActual("./rallyMocks").navigationMock);
jest.mock("@/app/_shared/share/useCatalystResearch", () => jest.requireActual("./rallyMocks").catalystResearchMock);
jest.mock("@/hooks/useShare", () => ({
  useShare: (args: { text?: string }) => {
    shareArgs.current = args;
    return { share: mockShare, copied: false, canNativeShare: false };
  },
}));

/*
 * Only the card is stubbed. The pure slide/tone logic is the REAL module:
 * these tests assert what a share may CLAIM, and shareCardSlides is where a
 * pledge claim enters a slide — a hand stub of it would test the stub.
 */
jest.mock("../PairChip", () => ({ PairChip: () => <div data-testid="pair-chip" /> }));

const speaker: Speaker = {
  key: "demis-hassabis",
  slug: "demis-hassabis",
  profileId: "11111111-1111-4111-8111-111111111111",
  handle: "demishassabis",
  name: "Demis Hassabis",
  shortName: "Demis",
  imageUrl: "",
  openCount: 1,
  totalVotes: 20,
};

const show: Show = {
  key: "dwarkesh",
  slug: "dwarkesh",
  id: "00000000-0000-4000-8000-000000000001",
  name: "Dwarkesh Podcast",
  imageUrl: "",
  totals: { nominations: 10, votes: 200 },
  domains: [],
};

const payoff: Payoff = {
  kind: "join",
  headline: "Demis Hassabis on Dwarkesh Podcast",
  pill: "You'd be voter #21",
  line: "20 fans have already asked for this.",
  votes: 20,
  yourVote: 21,
  href: "/podcasts/dwarkesh/guests/demis-hassabis",
};

function renderRally(over: Partial<RallyInput> = {}): string {
  shareArgs.current = null as { text?: string } | null;
  renderRallyStep({ speaker, show, payoff, ...over });
  return shareArgs.current?.text ?? "";
}

afterEach(() => {
  // The step is rendered repeatedly in one file; each render must be measured alone.
  shareArgs.current = null as { text?: string } | null;
});

describe("the share verb says pledged only when a pledge happened (S5)", () => {
  it("names the pledge, with its amount, after a committed pledge", () => {
    const text = renderRally({
      variant: "after-pledge",
      pledge: { amountCents: 2_500, organizationName: "Girls Who Code" },
    });

    expect(text).toContain("voted and pledged");
    // The amount rides in the snippet, not the verb, and it is the committed figure.
    expect(text).toContain("$25");
    expect(text).toContain("Girls Who Code");
  });

  /*
   * THE ONE THAT MATTERS. A plain vote rally must never publish a pledge claim, and this is
   * the assertion that was missing: forcing the field on unconditionally left every suite in
   * the repo green.
   */
  it("never claims a pledge on a plain vote rally", () => {
    const text = renderRally({ variant: "after-vote" });

    expect(text).not.toContain("pledged");
    expect(text).not.toContain("pledge");
    expect(text).toContain("voted");
  });

  /*
   * Adversarial: a pledge prop reaching an after-vote step must still not produce the claim.
   * The gate is `rallyCopy.claimsPledge`, which is false for this variant whatever it is
   * handed — so the prop alone cannot leak a money claim into the copy.
   */
  it("ignores a pledge prop on a variant that makes no pledge claim", () => {
    const text = renderRally({
      variant: "after-vote",
      pledge: { amountCents: 9_900, organizationName: "Girls Who Code" },
    });

    expect(text).not.toContain("pledged");
    expect(text).not.toContain("$99");
  });

  it("never claims a pledge on a share-only rally", () => {
    const text = renderRally({ variant: "share", inviteCode: "abc123" });

    expect(text).not.toContain("pledged");
    expect(text).toContain("voted");
  });

  /*
   * A zero is not a pledge, so it must not reach the copy either — the same rule
   * `rallyCopyFor` applies to the headings.
   */
  it("treats a zero-amount pledge as no pledge", () => {
    const text = renderRally({
      variant: "after-pledge",
      pledge: { amountCents: 0, organizationName: "Girls Who Code" },
    });

    expect(text).not.toContain("voted and pledged");
  });

  /*
   * The headline the fan reads must agree with the message they post.
   *
   * The heading is Ankit's verbatim sentence (2026-08-19), which is why it is
   * matched EXACTLY here and in pledgeLogic's own suite: a loose match would let
   * a rewrite of founder copy pass unnoticed on both.
   */
  it("offers the amount choice in view, with no Customize to open", () => {
    renderRally({ variant: "after-pledge", pledge: { amountCents: 2_500, organizationName: null } });
    const section = screen.getByRole("region", { name: "Customize your message" });
    expect(within(section).getByRole("checkbox")).toBeInTheDocument();
  });

  it("keeps the heading and the message telling the same story", () => {
    const text = renderRally({ variant: "after-pledge", pledge: { amountCents: 2_500, organizationName: null } });
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "You're in. Now spread the message."
    );
    expect(text).toContain("voted and pledged");
  });
});

/*
 * Key catalysts as tag pills. What may reach the POSTED TEXT is the claim
 * under test, same as the pledge verb above: a tag appears only when its pill
 * is toggled on, and it sits with the body copy rather than after the footer.
 */
describe("tag key catalysts", () => {
  const catalysts = [
    { id: "c1", name: "Vinod Khosla", handle: "vkhosla", imageUrl: "", bio: "", followers: null, descriptor: "", reason: "", profileSlug: "" },
    { id: "c2", name: "Jim Fan", handle: "DrJimFan", imageUrl: "", bio: "", followers: null, descriptor: "", reason: "", profileSlug: "" },
  ];

  beforeEach(() => mockShare.mockClear());


  // The row keeps its place (no shift when research comes back empty) and offers no pill.
  it("offers no pill when the nomination has no catalysts, and says so in the row", () => {
    renderRally({});
    const row = screen.getByRole("group", { name: "Tag key catalysts" });
    expect(within(row).queryAllByRole("button")).toHaveLength(0);
    expect(within(row).getByText(/No one to tag yet/)).toBeInTheDocument();
  });

  it("tags nobody until a pill is toggled on", () => {
    const text = renderRally({ catalysts });
    expect(text).not.toContain("@vkhosla");
    expect(text).not.toContain("@DrJimFan");
  });

  it("tags a toggled catalyst into the shared text, before the footer", () => {
    renderRally({ catalysts });
    fireEvent.click(screen.getByRole("button", { name: "@vkhosla" }));

    const text = shareArgs.current?.text ?? "";
    expect(text).toContain("cc @vkhosla");
    expect(text.indexOf("cc @vkhosla")).toBeLessThan(text.indexOf("Powered by @dlogosxyz"));
    // The other pill stays off: toggling one catalyst never drags the rest in.
    expect(text).not.toContain("@DrJimFan");
  });

  it("removes the tag when the pill is toggled back off", () => {
    renderRally({ catalysts });
    const pill = screen.getByRole("button", { name: "@vkhosla" });
    fireEvent.click(pill);
    fireEvent.click(pill);
    expect(shareArgs.current?.text ?? "").not.toContain("@vkhosla");
  });

  it("shows the tag row without opening Customize", () => {
    renderRally({ catalysts });
    expect(screen.getByRole("group", { name: "Tag key catalysts" })).toBeInTheDocument();
  });

  /*
   * Ankit, 2026-09-29: one open "Customize your message" section, no Customize
   * toggle: the message, the four tones under it, then the catalysts to tag.
   */
  it("lays out Customize your message open: the message, then the tones, then the catalysts", () => {
    renderRally({ catalysts });
    expect(screen.queryByRole("button", { name: /^Customize$/ })).toBeNull();
    const section = screen.getByRole("region", { name: "Customize your message" });
    const tags = within(section).getByRole("group", { name: "Tag key catalysts" });
    const box = within(section).getByRole("textbox", { name: "Edit your share message" });
    const tones = within(section).getByRole("group", { name: "Tone" });
    expect(within(tones).getAllByRole("button")).toHaveLength(4);
    expect(box.compareDocumentPosition(tones) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(tones.compareDocumentPosition(tags) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("offers the tones with no catalysts to tag", () => {
    renderRally({});
    const section = screen.getByRole("region", { name: "Customize your message" });
    expect(within(section).getAllByRole("button", { pressed: false }).length).toBeGreaterThanOrEqual(3);
    expect(within(section).getByRole("group", { name: "Tone" })).toBeInTheDocument();
  });

  it("records how many catalysts a share tagged", () => {
    renderRally({ catalysts });
    fireEvent.click(screen.getByRole("button", { name: "@vkhosla" }));
    // Two buttons share this name (the primary and the platform row's icon); either shares to X.
    fireEvent.click(screen.getAllByRole("button", { name: /share on x/i })[0]);
    expect(mockShare).toHaveBeenLastCalledWith("x", { catalysts_tagged: 1 });
  });
});
