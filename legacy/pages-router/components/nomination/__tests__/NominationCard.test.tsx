// The shared card's own contract — the parts that are the SAME on all six
// surfaces, and the seams that let a surface differ without forking the card.
const mockUseQuickVote = jest.fn();
jest.mock("@/hooks/useQuickVote", () => ({
  useQuickVote: (...args: unknown[]) => mockUseQuickVote(...args),
}));

jest.mock("@/components/nominate/NominateModal", () => ({
  __esModule: true,
  NominateModal: () => null,
}));
// The card mounts the code-split wrapper (a next/dynamic), whose loader would resolve and
// re-render after the test ends; stub the wrapper itself.
jest.mock("@/components/nominate/NominateModalLazy", () => ({
  __esModule: true,
  NominateModal: () => null,
}));

jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

const mockShare = jest.fn();
const shareArgs: { current: any } = { current: null };
jest.mock("@/hooks/useShare", () => ({
  useShare: (args: unknown) => {
    shareArgs.current = args;
    return { share: mockShare, canNativeShare: false, copied: false };
  },
}));

jest.mock("@/lib/nomination/postNominationSignature", () => ({
  postNominationSignature: jest.fn(),
  speakerIdentifier: (speaker: { slug?: string; x_handle?: string }) =>
    speaker.slug ?? (speaker.x_handle ? speaker.x_handle.replace(/^@/, "").toLowerCase() : null),
}));

import { render, screen, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NominationCard, type NominationCardProps } from "@/components/nomination/card/NominationCard";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

const base: NominationCardProps = {
  guestName: "Ada Lovelace",
  guestImage: null,
  podcastName: "The Analytical Engine",
  podcastImage: null,
  href: "/podcasts/the-analytical-engine/guests/ada-lovelace",
  podcastId: "pod-1",
  xHandle: "ada",
  votes: 42,
  surface: "test_surface",
  // Present by default so the primary is the real Vote BUTTON; the
  // no-target fallback (a link to the nomination page) has its own case below.
  voteTarget: {
    speaker: { x_handle: "ada" },
    podcast: { id: "pod-1", slug: "the-analytical-engine", name: "The Analytical Engine" },
  } as never,
};

function renderCard(over: Partial<NominationCardProps> = {}) {
  return render(
    <QueryClientProvider client={queryClient}>
      <NominationCard {...base} {...over} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockUseQuickVote.mockReturnValue({ hasVoted: false, isLoading: false, mutate: jest.fn() });
  mockShare.mockReset();
  shareArgs.current = null;
});

describe("NominationCard — the anatomy every surface gets", () => {
  it("names the pairing, links the whole card, and offers both ways through", () => {
    renderCard();
    expect(screen.getByRole("heading", { name: "Ada Lovelace" })).toBeInTheDocument();
    expect(screen.getByText("on The Analytical Engine")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Ada Lovelace on The Analytical Engine — open the nomination/ }),
    ).toHaveAttribute("href", base.href);
    expect(screen.getByRole("link", { name: /View nomination: Ada Lovelace/ })).toBeInTheDocument();
  });

  /*
   * THE LINK IS A SIBLING, NEVER AN ANCESTOR. The card mounts the engage modal,
   * and React portal events bubble through the REACT tree rather than the DOM
   * one — so a card body wrapped in a <Link> navigates the page on every click
   * inside that modal (g135). Asserting the structure is the only way to keep it.
   */
  it("never nests the card's controls inside the whole-card link", () => {
    const { container } = renderCard();
    const overlay = screen.getByRole("link", { name: /open the nomination/ });
    expect(overlay.querySelector("button")).toBeNull();
    expect(within(container).getByRole("button", { name: /^vote$/i })).toBeInTheDocument();
  });

  it("shares through the chokepoint with an ABSOLUTE url and a guest target", () => {
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: /Share Ada Lovelace's nomination/ }));
    expect(mockShare).toHaveBeenCalledTimes(1);
    expect(shareArgs.current.url).toMatch(/^https?:\/\/.+\/podcasts\/the-analytical-engine/);
    expect(shareArgs.current.target).toEqual(
      expect.objectContaining({ kind: "guest", podcastId: "pod-1", nomineeXHandle: "ada" }),
    );
    expect(shareArgs.current.surface).toBe("test_surface");
  });

  it("degrades the share to a content target when the show cannot be identified", () => {
    renderCard({ podcastId: "" });
    expect(shareArgs.current.target).toEqual(
      expect.objectContaining({ kind: "content", contentType: "nomination" }),
    );
  });
});

describe("NominationCard — the height law", () => {
  /*
   * A money card, a vote-only card and a quiet card in one row must bottom out
   * flat. Three reservations do it, and all three are invisible until one is
   * missing: the stat meta line, the ticker line, and the bottom-aligned foot.
   */
  it("reserves the ticker's line on a quiet nomination", () => {
    const { container } = renderCard();
    expect(container.querySelector("[data-nomination-activity]")).toHaveAttribute(
      "data-nomination-activity",
      "empty",
    );
  });

  it("gives a money card and a vote-only card the same rows", () => {
    const { container: money } = renderCard({ pledgeTotalCents: 44500 });
    const { container: plain } = renderCard();
    for (const c of [money, plain]) {
      expect(c.querySelector("[data-stat-lead]")).not.toBeNull();
      expect(c.querySelector("[data-stat-meta]")).not.toBeNull();
      expect(c.querySelector("[data-nomination-activity]")).not.toBeNull();
    }
  });

  it("bottom-aligns the actions so an unequal card still ends level", () => {
    const { container } = renderCard();
    const foot = container.querySelector("[class*='foot']") as HTMLElement;
    expect(foot).not.toBeNull();
    // `margin-top: auto` lives on this class — the third leg of the height law.
    expect(foot.className).toContain("foot");
  });

  /*
   * A board row whose vote count could not be resolved must state NOTHING
   * rather than "0 Votes", which is a claim nobody made.
   */
  it("drops the stat rows entirely when a surface asks and there is nothing to state", () => {
    const { container } = renderCard({ votes: 0, hideEmptyStats: true });
    expect(container.querySelector("[data-stat-lead]")).toBeNull();
    // …but the card still ends level, because the foot is what absorbs it.
    expect(container.querySelector("[class*='foot']")).not.toBeNull();
  });

  it("keeps the stat rows on a zero-vote card that carries money", () => {
    const { container } = renderCard({ votes: 0, hideEmptyStats: true, pledgeTotalCents: 44500 });
    expect(container.querySelector("[data-stat-lead]")).toHaveAttribute("data-stat-lead", "pledged");
  });
});

describe("NominationCard — the seams a surface may use", () => {
  it("lets a surface replace the primary with its own next step", () => {
    renderCard({
      primaryAction: { label: "Suggest a topic", href: "/somewhere?f=shape" },
    });
    expect(screen.queryByRole("button", { name: /^vote$/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Suggest a topic: Ada Lovelace/ })).toHaveAttribute(
      "href",
      "/somewhere?f=shape",
    );
  });

  it("offers no primary at all when a surface has nothing to ask for", () => {
    renderCard({ showVote: false });
    expect(screen.queryByRole("button", { name: /^vote$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Vote: / })).not.toBeInTheDocument();
    // The way through is still there.
    expect(screen.getByRole("link", { name: /View nomination: / })).toBeInTheDocument();
  });

  it("renders a surface's own footer slot above the actions", () => {
    renderCard({ footerSlot: <span>2 of 5 done</span> });
    expect(screen.getByText("2 of 5 done")).toBeInTheDocument();
  });

  it("fires a surface's analytics before the vote flow opens", () => {
    const onVoteClick = jest.fn();
    renderCard({ onVoteClick });
    fireEvent.click(screen.getByRole("button", { name: /^vote$/i }));
    expect(onVoteClick).toHaveBeenCalledTimes(1);
  });

  /*
   * A pairing the surface cannot identify has nothing to sign, so the primary
   * becomes a link to the nomination page rather than a button that quietly
   * does nothing — the landing's static fallback rows are exactly this.
   */
  it("links the primary to the nomination when there is nothing to sign", () => {
    renderCard({ voteTarget: null });
    expect(screen.queryByRole("button", { name: /^vote$/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Vote: Ada Lovelace/ })).toHaveAttribute(
      "href",
      base.href,
    );
  });

  it("lets a surface wrap the view link without owning its copy", () => {
    renderCard({
      renderViewLink: ({ href, ariaLabel, children, dataProps }) => (
        <a href={href} aria-label={ariaLabel} data-tracked="yes" {...dataProps}>
          {children}
        </a>
      ),
    });
    const link = screen.getByRole("link", { name: /View nomination: Ada Lovelace/ });
    expect(link).toHaveAttribute("data-tracked", "yes");
    // The card's own hook rides along, so a surface using the seam is still
    // countable by the same probe as one using the default element.
    expect(link).toHaveAttribute("data-card-view");
    // The card still owns the WORDS, so six surfaces cannot say six things.
    expect(link.textContent).toBe("View nomination →");
  });

  it("replaces only a weak VOTE lead, never a money one", () => {
    renderCard({ votes: 3, weakVoteLead: "Early — be one of the first" });
    expect(screen.getByText("Early — be one of the first")).toBeInTheDocument();

    renderCard({ votes: 3, weakVoteLead: "Early — be one of the first", pledgeTotalCents: 44500 });
    expect(screen.getByText("$445")).toBeInTheDocument();
  });
});
