// The two embedded pledge surfaces, asserted on the properties that are HONESTY rules
// rather than layout: D7's total-with-its-count, AR-1's ungated way in, P5-R5's absent
// scarcity theatre, and the two "why does this board not add up" sentences that stop a
// private backer reading as a broken board.
//
// The data hook is mocked, so these are about what each state RENDERS. The hook's own
// reads are covered at the route layer (pledge-stats, pledge-leaderboard) and in the pgTAP
// suites.
const mockData = jest.fn();
jest.mock("@/components/nomination/useNominationPledgeData", () => ({
  useNominationPledgeData: (...args: unknown[]) => mockData(...args),
}));

// AR-5's read, mocked for the same reason: these are assertions about what each STATE renders,
// and the hook's own loading / unconfigured / unreachable split lives with the hook.
const mockBeneficiary = jest.fn();
jest.mock("@/components/podcast/pledging/useNominationBeneficiary", () => ({
  useNominationBeneficiary: (...args: unknown[]) => mockBeneficiary(...args),
}));

import { render, screen, fireEvent, within } from "@testing-library/react";
import { NominationPledgesSection } from "../NominationPledgesSection";
import { NominationPledgeCard } from "../NominationPledgeCard";
import type { NominationPledgeLeaderboardEntry } from "@/interfaces/nominationPledgeLeaderboard";
import { PLEDGE_CHARGE_CONDITION_SENTENCE } from "@/lib/pledging/copy";
import { NOMINATION_PLEDGE_SECTION_COPY } from "../nominationPledgeCopy";

function entry(over: Partial<NominationPledgeLeaderboardEntry> = {}): NominationPledgeLeaderboardEntry {
  return {
    rank: 1,
    backer_id: "backer-1",
    display_name: "Ada Lovelace",
    avatar_url: null,
    total_amount_cents: 5000,
    first_pledged_at: "2026-01-02T00:00:00.000Z",
    is_founder: false,
    ...over,
  };
}

function data(over: Record<string, unknown> = {}) {
  return {
    stats: { total_amount_cents: 0, pledge_count: 0, unique_backers: 0, private_backer_count: 0 },
    board: { entries: [], named_backer_count: 0 },
    isLoading: false,
    isError: false,
    myPledgeCents: 0,
    privateBackerCount: 0,
    allBackersPrivate: false,
    ...over,
  };
}

const SECTION_PROPS = {
  podcastId: "podcast-1",
  nomineeProfileId: "nominee-1",
  nomineeName: "Ada Lovelace",
  pledgeEnabled: true,
  pledgeFlowReady: true,
};

const CARD_PROPS = {
  podcastId: "podcast-1",
  nomineeProfileId: "nominee-1",
  pledgeEnabled: true,
  pledgeFlowReady: true,
};

function readyBeneficiary(
  imageUrl: string | null = null,
  setByRole: "admin" | "podcaster" = "admin"
) {
  return {
    status: "ready" as const,
    beneficiary: {
      assignment_id: "assign-1",
      set_by_role: setByRole,
      organization: {
        id: "org-1",
        name: "Girls Who Code",
        ein: "12-3456789",
        image_url: imageUrl,
        website_url: null,
        display_description: "Closing the gender gap in technology.",
      },
    },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockData.mockReturnValue(data());
  // The default is a nomination with no beneficiary assigned, which is the state most of these
  // assertions are about: the section renders without one and says nothing.
  mockBeneficiary.mockReturnValue({ status: "unconfigured", message: "no beneficiary" });
});

describe("NominationPledgesSection", () => {
  it("renders nothing when the show is not taking pledges", () => {
    const { container } = render(
      <NominationPledgesSection {...SECTION_PROPS} pledgeEnabled={false} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("does not even ask for the reads when pledging is off", () => {
    render(<NominationPledgesSection {...SECTION_PROPS} pledgeEnabled={false} />);
    expect(mockData).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }));
  });

  /**
   * D7. An amount without its count reads as one whale, and the count is the thing that
   * makes it a crowd. This is the assertion to keep if any other one goes.
   */
  it("never shows a total without its backer count", () => {
    mockData.mockReturnValue(
      data({ stats: { total_amount_cents: 12500, pledge_count: 3, unique_backers: 3, private_backer_count: 0 } })
    );
    const { container } = render(<NominationPledgesSection {...SECTION_PROPS} />);
    expect(screen.getByText("$125")).toBeInTheDocument();
    expect(container).toHaveTextContent(
      `${NOMINATION_PLEDGE_SECTION_COPY.pledgedByLead} ${NOMINATION_PLEDGE_SECTION_COPY.backerCountLabel(3)}`
    );
  });

  it("says there are no pledges rather than showing a zero total", () => {
    render(<NominationPledgesSection {...SECTION_PROPS} />);
    expect(screen.getByText(NOMINATION_PLEDGE_SECTION_COPY.emptyHeadline)).toBeInTheDocument();
    expect(
      screen.getByText(NOMINATION_PLEDGE_SECTION_COPY.emptyLead("Ada Lovelace"))
    ).toBeInTheDocument();
    expect(screen.queryByText("$0")).not.toBeInTheDocument();
  });

  /**
   * A failed read is not "no pledges". Rendering the empty state over a broken request is
   * the silent failure the envelope rule exists to prevent.
   */
  it("says the read failed instead of reporting an empty board", () => {
    mockData.mockReturnValue(data({ isError: true }));
    render(<NominationPledgesSection {...SECTION_PROPS} />);
    expect(screen.getByText(/could not load pledge totals/i)).toBeInTheDocument();
    expect(
      screen.queryByText(NOMINATION_PLEDGE_SECTION_COPY.emptyHeadline)
    ).not.toBeInTheDocument();
  });

  /**
   * AR-1. THIS BLOCK USED TO ASSERT THE OPPOSITE, and the contract genuinely changed rather than
   * the code drifting: the section carried a four-arm ladder that told a signed-out visitor to
   * sign in and vote, gave a signed-in visitor who had not voted a "Vote for this nomination
   * first" button, and only then offered Pledge. The takeover now collects identity and WRITES
   * THE VOTE at its own submission, before it prepares the pledge, so every one of those
   * sentences was false. Restated, not relaxed: the assertions below pin that the old sentences
   * can never come back.
   */
  /*
   * THE STAT ROW, AND THE FIGURE THAT IS DELIBERATELY ABSENT.
   *
   * The prototype this section was rebuilt from carries a third stat, "Biggest pledge". There
   * is no honest source for it: `PledgeStats` has no maximum, and the board is filtered by
   * `pledge_on_leaderboard`, so its top row is the biggest NAMED pledge — a private backer who
   * gave more would be written out of their own record. P5-R5 (real aggregates only) is why it
   * is not here, and this test is what stops it being added from the board later.
   */
  describe("the stat row", () => {
    it("states the backer count beside the total", () => {
      mockData.mockReturnValue(
        data({ stats: { total_amount_cents: 111_000, pledge_count: 5, unique_backers: 4, private_backer_count: 0 } })
      );
      render(<NominationPledgesSection {...SECTION_PROPS} />);

      /* The count sits beside the total as its own phrase now, rather than in a stat row
         underneath it. What must not change is that it is THERE. */
      expect(
        screen.getByText(NOMINATION_PLEDGE_SECTION_COPY.backerCountLabel(4))
      ).toBeInTheDocument();
      expect(screen.getByText("$1,110")).toBeInTheDocument();
    });

    it("never claims a biggest pledge, which the filtered board cannot support", () => {
      mockData.mockReturnValue(
        data({
          stats: { total_amount_cents: 111_000, pledge_count: 5, unique_backers: 4, private_backer_count: 2 },
          board: { entries: [entry({ total_amount_cents: 5_000 })], named_backer_count: 1 },
        })
      );
      render(<NominationPledgesSection {...SECTION_PROPS} />);

      expect(screen.queryByText(/biggest pledge/i)).not.toBeInTheDocument();
    });

    /*
     * THE RANKED BOARD IS GONE, AND WITH IT EVERY CLAIM IT MADE ABOUT A PERSON'S POSITION.
     * The hex stack and the recent-activity list carry the social proof between them; a
     * rank, a "You" badge and a "First backer" badge were the section ranking the same
     * people a second time under the same card. Asserted as an ABSENCE, so re-adding one
     * has to argue with a test rather than slip in.
     */
    it("makes no claim about anybody's position on a board", () => {
      mockData.mockReturnValue(
        data({
          stats: { total_amount_cents: 5_000, pledge_count: 1, unique_backers: 1, private_backer_count: 0 },
          board: { entries: [entry({ backer_id: "me", rank: 3, is_founder: true })], named_backer_count: 1 },
        })
      );
      const { container } = render(<NominationPledgesSection {...SECTION_PROPS} />);
      const text = container.textContent ?? "";
      expect(text).not.toMatch(/your rank/i);
      expect(text).not.toMatch(/first backer/i);
      expect(text).not.toMatch(/top \d+ backer/i);
    });
  });

  describe("the way in is ungated (AR-1)", () => {
    it("offers one Pledge button whatever the viewer has or has not done", () => {
      const onOpenPledge = jest.fn();
      render(<NominationPledgesSection {...SECTION_PROPS} onOpenPledge={onOpenPledge} />);
      fireEvent.click(screen.getByRole("button", { name: /^pledge$/i }));
      expect(onOpenPledge).toHaveBeenCalledTimes(1);
    });

    /**
     * The sentences themselves, by their TEXT rather than by a prop that no longer exists. A
     * prop-based assertion would have been deleted along with `hasSigned` and taken the
     * guarantee with it; this one still fails if anyone reintroduces the gate.
     */
    it("never asks anyone to vote before pledging", () => {
      render(<NominationPledgesSection {...SECTION_PROPS} />);
      expect(screen.queryByText(/vote for this nomination first/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/pledging opens once you have voted/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/sign in and vote/i)).not.toBeInTheDocument();
    });

    /** The retired keys are gone from the copy module too, so the net cannot police ghosts. */
    it("keeps no gate copy in the module", () => {
      const keys = Object.keys(NOMINATION_PLEDGE_SECTION_COPY);
      expect(keys).not.toContain("gateSignedOut");
      expect(keys).not.toContain("gateVoteFirstCta");
      expect(keys).not.toContain("gateVoteFirstHint");
    });
  });

  /**
   * AR-5. Rendered only from a READY read: "no beneficiary assigned" and "the read did not
   * complete" both render nothing, because the section must never tell a fan on a dropped
   * connection that someone else's nomination is closed to pledges.
   */
  describe("the beneficiary (AR-5)", () => {
    it("names the organization when one is assigned", () => {
      mockBeneficiary.mockReturnValue(readyBeneficiary());
      render(<NominationPledgesSection {...SECTION_PROPS} />);
      expect(screen.getByText("Girls Who Code")).toBeInTheDocument();
      expect(
        screen.getByText(NOMINATION_PLEDGE_SECTION_COPY.beneficiaryEyebrow)
      ).toBeInTheDocument();
    });

    it("renders the Every.org logo as stored, without cropping it", () => {
      mockBeneficiary.mockReturnValue(
        readyBeneficiary("https://res.cloudinary.com/every-org/image/upload/logo.png")
      );
      const { container } = render(<NominationPledgesSection {...SECTION_PROPS} />);
      const card = container.querySelector("[data-pledge-beneficiary]")!;
      /*
       * THE LOGO, NOT MERELY THE FIRST IMAGE. Since the never-empty ruling the cause window
       * always paints a photograph, and it comes first in the card, so a bare `img` selector
       * now picks up the backdrop. The logo is the one carrying a name; the backdrop is
       * decorative and `aria-hidden`, which is exactly the distinction to select on.
       */
      const logo = card.querySelector("img:not([aria-hidden])")!;

      expect(logo).toHaveAttribute("alt", "Girls Who Code logo");
      expect(logo.getAttribute("src")).toBe("https://res.cloudinary.com/every-org/image/upload/logo.png");
      expect(logo).toHaveClass("object-contain");
    });

    it("uses initials for malformed or broken Every.org logos", () => {
      mockBeneficiary.mockReturnValue(readyBeneficiary("not-a-url"));
      const malformed = render(<NominationPledgesSection {...SECTION_PROPS} />);
      let card = malformed.container.querySelector("[data-pledge-beneficiary]")!;
      /* Scoped past the decorative backdrop, which is always present now — see above. */
      expect(card.querySelector("img:not([aria-hidden])")).toBeNull();
      expect(card).toHaveTextContent("GW");
      expect(malformed.container.innerHTML).not.toContain("podcast_banner");
      malformed.unmount();

      mockBeneficiary.mockReturnValue(
        readyBeneficiary("https://res.cloudinary.com/every-org/image/upload/logo.png")
      );
      const broken = render(<NominationPledgesSection {...SECTION_PROPS} />);
      card = broken.container.querySelector("[data-pledge-beneficiary]")!;
      fireEvent.error(card.querySelector("img:not([aria-hidden])")!);
      expect(card.querySelector("img:not([aria-hidden])")).toBeNull();
      expect(card).toHaveTextContent("GW");
    });

    it("describes provenance without attributing an admin choice to the show", () => {
      mockBeneficiary.mockReturnValue(readyBeneficiary(null, "admin"));
      const admin = render(<NominationPledgesSection {...SECTION_PROPS} />);
      expect(screen.getByText(NOMINATION_PLEDGE_SECTION_COPY.beneficiaryByAdmin)).toBeInTheDocument();
      expect(
        screen.queryByText(NOMINATION_PLEDGE_SECTION_COPY.beneficiaryByShow)
      ).not.toBeInTheDocument();
      admin.unmount();

      mockBeneficiary.mockReturnValue(readyBeneficiary(null, "podcaster"));
      render(<NominationPledgesSection {...SECTION_PROPS} />);
      expect(screen.getByText(NOMINATION_PLEDGE_SECTION_COPY.beneficiaryByShow)).toBeInTheDocument();
    });

    it.each([
      ["unconfigured", { status: "unconfigured", message: "no beneficiary" }],
      ["loading", { status: "loading" }],
      ["unreachable", { status: "unreachable", message: "could not load", retry: jest.fn() }],
    ])("renders nothing for the %s state", (_label, state) => {
      mockBeneficiary.mockReturnValue(state);
      render(<NominationPledgesSection {...SECTION_PROPS} />);
      expect(
        screen.queryByText(NOMINATION_PLEDGE_SECTION_COPY.beneficiaryEyebrow)
      ).not.toBeInTheDocument();
    });

    /** No request at all when the show is not taking pledges. */
    it("does not ask for a beneficiary when pledging is off", () => {
      render(<NominationPledgesSection {...SECTION_PROPS} pledgeEnabled={false} />);
      expect(mockBeneficiary).toHaveBeenCalledWith(expect.objectContaining({ podcastId: null }));
    });
  });

  /**
   * WHAT SURVIVED THE BOARD'S REMOVAL.
   *
   * The ranked three-row board under the card is gone: the hex stack counts the crowd and the
   * recent-activity list names who moved lately, so a second ranked list of the same people
   * was the section saying one thing twice. What CANNOT go with it is the sentence that stops
   * a private backer reading as a fault, and the link to the surface that does claim to list
   * every backer.
   */
  describe("the money column's arithmetic", () => {
    it("offers the way to the full list, and nothing that ranks anybody", () => {
      mockData.mockReturnValue(
        data({
          stats: { total_amount_cents: 20000, pledge_count: 4, unique_backers: 4, private_backer_count: 3 },
          board: {
            entries: Array.from({ length: 8 }, (_, i) =>
              entry({ rank: i + 1, backer_id: `b${i}`, display_name: `Backer ${i}` })
            ),
            named_backer_count: 8,
          },
          privateBackerCount: 3,
        })
      );
      const { container } = render(
        <NominationPledgesSection {...SECTION_PROPS} onSeeAllBackers={jest.fn()} />
      );

      expect(screen.getByText(NOMINATION_PLEDGE_SECTION_COPY.seeAllBackers)).toBeInTheDocument();
      const text = container.textContent ?? "";
      expect(text).not.toMatch(/top \d+ backer/i);
      /* The privacy sentence lives under the Pledging tab in Supporters, which is the surface
         that claims to list the backers. Two apologies for one fact is one too many. */
      expect(text).not.toMatch(/not shown by choice/);
    });

    it("says nothing about a full list the page cannot reach", () => {
      mockData.mockReturnValue(
        data({
          stats: { total_amount_cents: 20000, pledge_count: 4, unique_backers: 4, private_backer_count: 0 },
          board: { entries: [entry()], named_backer_count: 1 },
        })
      );
      render(<NominationPledgesSection {...SECTION_PROPS} />);
      expect(
        screen.queryByText(NOMINATION_PLEDGE_SECTION_COPY.seeAllBackers)
      ).not.toBeInTheDocument();
    });

    it("explains a nameless crowd over a real total", () => {
      mockData.mockReturnValue(
        data({
          stats: { total_amount_cents: 10000, pledge_count: 2, unique_backers: 2, private_backer_count: 2 },
          board: { entries: [], named_backer_count: 0 },
          privateBackerCount: 2,
          allBackersPrivate: true,
        })
      );
      render(<NominationPledgesSection {...SECTION_PROPS} />);
      expect(
        screen.getByText("Every backer on this nomination chose not to be named.")
      ).toBeInTheDocument();
    });

    /**
     * An empty board is not proof that everyone chose privacy: it is also empty when the only
     * countable pledges are declined charges. The sentence is gated on the measured figure, and
     * when it does not hold, NOTHING is said rather than something false.
     */
    it("does not claim everyone chose privacy when nobody is named for another reason", () => {
      mockData.mockReturnValue(
        data({
          stats: { total_amount_cents: 4000, pledge_count: 1, unique_backers: 1, private_backer_count: 0 },
          board: { entries: [], named_backer_count: 0 },
          privateBackerCount: 0,
          allBackersPrivate: false,
        })
      );
      render(<NominationPledgesSection {...SECTION_PROPS} />);
      expect(screen.queryByText(/chose not to be named/)).not.toBeInTheDocument();
      expect(screen.queryByText(/not shown by choice/)).not.toBeInTheDocument();
      // The total still renders: the money is real either way.
      expect(screen.getByText("$40")).toBeInTheDocument();
    });
  });

  /**
   * THE RECENT-ACTIVITY LIST. Two sources, one ordering, and one population rule.
   *
   * The board arrives ranked by AMOUNT, so the merge is asserted on order: a comment left an
   * hour ago outranks a larger pledge from last week, or the list is a leaderboard wearing a
   * clock. And a backer or voter who chose not to be named never appears, whatever they said.
   */
  describe("the recent-activity list", () => {
    const signature = (over: Record<string, unknown> = {}) =>
      ({
        id: "sig-1",
        podcast_id: "podcast-1",
        x_handle: "@ada",
        signer_id: "signer-1",
        first_name: "Levent",
        last_name: "K",
        email: "l@example.com",
        display_name: null,
        is_public: true,
        comment: "Would genuinely love this conversation.",
        invite_code: "abc",
        referrer_code: null,
        is_featured: false,
        shared: false,
        share_platform: null,
        created_at: "2026-02-01T00:00:00.000Z",
        ...over,
      }) as never;

    const populated = () =>
      data({
        stats: { total_amount_cents: 13000, pledge_count: 1, unique_backers: 1, private_backer_count: 0 },
        board: {
          entries: [entry({ display_name: "Ada Lovelace", first_pledged_at: "2026-01-01T00:00:00.000Z" })],
          named_backer_count: 1,
        },
      });

    it("renders a pledge with its amount and a vote with its comment", () => {
      mockData.mockReturnValue(populated());
      render(
        <NominationPledgesSection {...SECTION_PROPS} commentSignatures={[signature()]} />
      );
      expect(screen.getByText(NOMINATION_PLEDGE_SECTION_COPY.recentActivityLabel)).toBeInTheDocument();
      expect(screen.getByText("Levent K")).toBeInTheDocument();
      expect(screen.getByText(/Would genuinely love this conversation\./)).toBeInTheDocument();
    });

    it("orders the two sources by when they happened, not by amount", () => {
      mockData.mockReturnValue(populated());
      const { container } = render(
        <NominationPledgesSection {...SECTION_PROPS} commentSignatures={[signature()]} />
      );
      const names = Array.from(container.querySelectorAll("li p span:first-child")).map(
        (node) => node.textContent
      );
      // February's comment above January's pledge.
      expect(names.indexOf("Levent K")).toBeLessThan(names.indexOf("Ada Lovelace"));
    });

    it("never names a voter who chose not to be public", () => {
      mockData.mockReturnValue(populated());
      render(
        <NominationPledgesSection
          {...SECTION_PROPS}
          commentSignatures={[signature({ is_public: false, first_name: "Private", last_name: "Backer" })]}
        />
      );
      expect(screen.queryByText(/Private Backer/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Anonymous/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Would genuinely love/)).not.toBeInTheDocument();
    });
  });

  /**
   * P5-R5. The two things that did NOT port, asserted as absences so a later "just add the
   * ladder back" has to argue with a test rather than slip in.
   */
  /**
   * The ladder P5-R5 threw out was one whose rungs promised dLogos CONDUCT. The marker itself
   * stays: `getFOMOMilestone` names the next round number and the column states it ("Next
   * milestone at $1,150"), which promises nothing at that figure. So this asserts the absent
   * PROMISE rather than the absent word -- the same scoping the copy register uses.
   */
  it("advertises no founding spots and no rewarded rung", () => {
    mockData.mockReturnValue(
      data({
        stats: { total_amount_cents: 100000, pledge_count: 9, unique_backers: 9, private_backer_count: 0 },
        board: { entries: [entry()], named_backer_count: 1 },
      })
    );
    const { container } = render(<NominationPledgesSection {...SECTION_PROPS} />);
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/founding spot/i);
    expect(text).not.toMatch(/spots left/i);
    expect(text).not.toMatch(/next rung/i);
    expect(text).not.toMatch(/milestone (reward|bonus|perk|gift|tier|prize)/i);
    expect(text).not.toMatch(/unlock/i);
  });

  it("shows the viewer's own pledge from the mirror", () => {
    mockData.mockReturnValue(data({ myPledgeCents: 2500 }));
    render(<NominationPledgesSection {...SECTION_PROPS} />);
    expect(screen.getByText(/You pledged \$25\./)).toBeInTheDocument();
  });
});

/**
 * The cutover flag. With `useNominateFlowCutover` off -- the PRODUCTION DEFAULT -- the engage
 * seam does not route `ENGAGE_INTENTS.PLEDGE` to the nominate flow, so the intent falls
 * through to the old EngageModal, whose four steps contain no pledge step. A Pledge button
 * there would open the wrong journey: the same "the button lies" defect P5-R4 names about the
 * dashboard's "Pledge more".
 *
 * The split is the point. READS render either way, because a total is a fact about money
 * already pledged. ACTIONS gate, because an invitation has to be able to keep its promise --
 * and that includes the vote-first CTA, whose only purpose is to unlock a pledge.
 */
describe("the cutover flag gates actions and not reads", () => {
  const POPULATED = {
    stats: { total_amount_cents: 12500, pledge_count: 3, unique_backers: 3, private_backer_count: 0 },
    board: { entries: [entry()], named_backer_count: 1 },
    privateBackerCount: 2,
  };

  it("section: no CTA when the takeover is unreachable", () => {
    mockData.mockReturnValue(data(POPULATED));
    render(<NominationPledgesSection {...SECTION_PROPS} pledgeFlowReady={false} />);
    expect(screen.queryByRole("button", { name: /^pledge$/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/vote for this nomination first/i)).not.toBeInTheDocument();
  });

  it("section: the reads still render with the flag off", () => {
    mockData.mockReturnValue(data(POPULATED));
    const { container } = render(
      <NominationPledgesSection {...SECTION_PROPS} pledgeFlowReady={false} />
    );
    expect(screen.getByText("$125")).toBeInTheDocument();
    expect(container).toHaveTextContent(
      `${NOMINATION_PLEDGE_SECTION_COPY.pledgedByLead} ${NOMINATION_PLEDGE_SECTION_COPY.backerCountLabel(3)}`
    );
    /* The recent-activity list is a read too, and survives the flag with the rest. */
    expect(screen.getByText(NOMINATION_PLEDGE_SECTION_COPY.recentActivityLabel)).toBeInTheDocument();
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    // And the mechanism disclosure, which is copy rather than an affordance.
    expect(screen.getByRole("button", { name: /how pledging works/i })).toBeInTheDocument();
  });

  /**
   * The beneficiary is a public read, so it survives the flag exactly as the total does.
   *
   * RESTATED (user testing, 2026-08-26), not bent: this asserted `getByText` on the bare
   * organization name, which was unambiguous only while exactly one element rendered it. The
   * money column now names the beneficiary under the figure as well -- that IS the change the
   * round was asked for, and the name appearing twice on one surface is the new contract
   * rather than an accident. So the assertion says where, on both counts.
   */
  it("section: the beneficiary still renders with the flag off", () => {
    mockData.mockReturnValue(data(POPULATED));
    mockBeneficiary.mockReturnValue(readyBeneficiary());
    const { container } = render(
      <NominationPledgesSection {...SECTION_PROPS} pledgeFlowReady={false} />
    );

    const card = container.querySelector("[data-pledge-beneficiary]");
    expect(card).not.toBeNull();
    expect(within(card as HTMLElement).getByText("Girls Who Code")).toBeInTheDocument();
    // And the money column's own connector line, which is a read for the same reason.
    expect(container).toHaveTextContent(
      `${NOMINATION_PLEDGE_SECTION_COPY.beneficiaryForLead} Girls Who Code`
    );
  });

  it("card: no CTA when the takeover is unreachable", () => {
    mockData.mockReturnValue(data(POPULATED));
    render(<NominationPledgeCard {...CARD_PROPS} pledgeFlowReady={false} />);
    expect(screen.queryByRole("button", { name: /^pledge$/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/vote first to pledge/i)).not.toBeInTheDocument();
  });

  it("card: the total and its count still render with the flag off", () => {
    mockData.mockReturnValue(data(POPULATED));
    render(<NominationPledgeCard {...CARD_PROPS} pledgeFlowReady={false} />);
    expect(screen.getByText("$125")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
  });
});

describe("NominationPledgeCard", () => {
  it("renders nothing when the show is not taking pledges", () => {
    const { container } = render(<NominationPledgeCard {...CARD_PROPS} pledgeEnabled={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  /**
   * AR-1 from the card's side. It used to render "Vote first to pledge" for anyone who had not
   * voted; the boost card beside it hides entirely in that state, which teaches nothing. Now it
   * offers the one control, because the takeover casts the vote itself.
   */
  it("offers Pledge without asking for a vote first", () => {
    render(<NominationPledgeCard {...CARD_PROPS} />);
    expect(screen.getByRole("button", { name: /^pledge$/i })).toBeInTheDocument();
    expect(screen.queryByText(/vote first to pledge/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/pledging opens once you have voted/i)).not.toBeInTheDocument();
  });

  it("keeps social proof off the card until there is any", () => {
    render(<NominationPledgeCard {...CARD_PROPS} />);
    expect(screen.queryByText(/backers?$/)).not.toBeInTheDocument();
    // Asserted against the SHARED sentence rather than a copy of it: the card used to restate
    // this fact in its own words ("unless this episode happens"), which both dropped the window
    // term and used "happens" where the canonical term for the charge trigger is "confirmed".
    expect(screen.getByText(PLEDGE_CHARGE_CONDITION_SENTENCE)).toBeInTheDocument();
  });

  it("shows the total with its count once there are backers", () => {
    mockData.mockReturnValue(
      data({ stats: { total_amount_cents: 7500, pledge_count: 2, unique_backers: 2, private_backer_count: 0 } })
    );
    render(<NominationPledgeCard {...CARD_PROPS} />);
    expect(screen.getByText("$75")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText(/backers/)).toBeInTheDocument();
  });

  /**
   * A rank is a claim about a position on a board, so it comes from a row the board returned
   * and from nowhere else. Deriving one from the local mirror would be inventing a number,
   * and an anonymous pledger is not on the board by choice.
   */
  it("claims a rank only when the board carries the viewer's row", () => {
    mockData.mockReturnValue(
      data({
        myPledgeCents: 5000,
        stats: { total_amount_cents: 5000, pledge_count: 1, unique_backers: 1, private_backer_count: 0 },
        board: { entries: [], named_backer_count: 0 },
      })
    );
    render(<NominationPledgeCard {...CARD_PROPS} currentProfileId="me" />);
    expect(screen.getByText(/You pledged/)).toBeInTheDocument();
    expect(screen.queryByText(/on the board/)).not.toBeInTheDocument();

    mockData.mockReturnValue(
      data({
        myPledgeCents: 5000,
        stats: { total_amount_cents: 5000, pledge_count: 1, unique_backers: 1, private_backer_count: 0 },
        board: { entries: [entry({ rank: 2, backer_id: "me" })], named_backer_count: 1 },
      })
    );
    render(<NominationPledgeCard {...CARD_PROPS} currentProfileId="me" />);
    expect(screen.getAllByText(/on the board/).length).toBeGreaterThan(0);
    expect(screen.getByText("#2")).toBeInTheDocument();
  });

  it("points every lifecycle act at the one destination that owns them", () => {
    mockData.mockReturnValue(data({ myPledgeCents: 2500 }));
    render(<NominationPledgeCard {...CARD_PROPS} />);
    const link = screen.getByRole("link", { name: /manage or revoke your pledge/i });
    expect(link).toHaveAttribute("href", "/pledges");
  });

  it("advertises no founding spots and no ladder", () => {
    mockData.mockReturnValue(
      data({ stats: { total_amount_cents: 100000, pledge_count: 9, unique_backers: 9, private_backer_count: 0 } })
    );
    const { container } = render(<NominationPledgeCard {...CARD_PROPS} />);
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/founding spot/i);
    expect(text).not.toMatch(/next rung/i);
    expect(text).not.toMatch(/milestone/i);
  });
});

/**
 * THE EMPTY BOARD IS NOT AN EMPTY ROOM (Ankit, 2026-08-13).
 *
 * With no pledges the right column was a headline over a great deal of paper. The
 * nomination already has votes and comments, so the empty state carries those — and the
 * money feed takes the slot back the moment a pledge exists.
 */
describe("the empty board's own activity feed", () => {
  const sig = (over: Record<string, unknown>) => ({
    id: "sig-1",
    first_name: "Marcus",
    last_name: "Reed",
    display_name: "Marcus Reed",
    is_public: true,
    comment: null,
    created_at: "2026-08-12T10:00:00.000Z",
    signer: { avatar_url: null },
    ...over,
  });

  it("shows a vote row when the board is empty, and never gives it an amount", () => {
    render(
      <NominationPledgesSection
        {...SECTION_PROPS}
        voteSignatures={[sig({})] as never}
      />
    );

    expect(screen.getByText("Marcus Reed")).toBeInTheDocument();
    expect(
      screen.getByText(NOMINATION_PLEDGE_SECTION_COPY.recentVoteVerb)
    ).toBeInTheDocument();
    // A vote is not money: no figure may ride a vote row.
    expect(screen.queryByText(/\$\d/)).not.toBeInTheDocument();
  });

  it("never names a backer who chose privacy", () => {
    render(
      <NominationPledgesSection
        {...SECTION_PROPS}
        voteSignatures={[sig({ id: "sig-2", display_name: "Private Person", is_public: false })] as never}
      />
    );
    expect(screen.queryByText("Private Person")).not.toBeInTheDocument();
  });

  it("renders a person once: quoted, not quoted AND listed as a bare vote", () => {
    const withComment = [sig({ comment: "I have wanted this for years." })] as never;
    const { container } = render(
      <NominationPledgesSection
        {...SECTION_PROPS}
        voteSignatures={withComment}
        commentSignatures={withComment}
      />
    );

    // toHaveTextContent, not getByText: the row wraps the comment in curly quotes as
    // separate text nodes, so the sentence is split across siblings in the DOM.
    expect(container).toHaveTextContent("I have wanted this for years.");
    expect(
      screen.queryByText(NOMINATION_PLEDGE_SECTION_COPY.recentVoteVerb)
    ).not.toBeInTheDocument();
  });
});
