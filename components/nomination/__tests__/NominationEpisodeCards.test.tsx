// The guest card on "The Case for This Conversation" must link X-less
// speakers by slug — profileUrl(handle) with an empty handle resolved to the
// bare /profiles index (the "clicking Don Lemon goes nowhere" bug).
import { render, screen } from "@testing-library/react";
import { NominationEpisodeCards } from "@/components/nomination/NominationEpisodeSection";
import type { NominationData } from "@/components/nomination/nom-types";

const baseData = (speaker: Partial<NominationData["speaker"]>): NominationData =>
  ({
    speaker: {
      name: "Don Lemon",
      handle: "",
      image: "",
      bio: "Journalist and independent media host",
      followers: 0,
      ...speaker,
    },
    podcast: {
      name: "Shawn Ryan Show",
      slug: "shawn-ryan-show-8d1e5f9a",
      image: "",
      host: "Shawn Ryan",
    },
  }) as unknown as NominationData;

describe("NominationEpisodeCards guest link", () => {
  it("links an X-less speaker by slug", () => {
    render(<NominationEpisodeCards nominationData={baseData({ slug: "don-lemon-52dde4" })} />);
    const guestLink = screen.getByRole("link", { name: /don lemon/i });
    expect(guestLink.getAttribute("href")).toBe("/profiles/don-lemon-52dde4");
  });

  it("prefers the slug even when a handle exists (canonical URL)", () => {
    render(
      <NominationEpisodeCards
        nominationData={baseData({ slug: "don-lemon-52dde4", handle: "@donlemon" })}
      />,
    );
    const guestLink = screen.getByRole("link", { name: /don lemon/i });
    expect(guestLink.getAttribute("href")).toBe("/profiles/don-lemon-52dde4");
  });

  it("falls back to the handle when no slug is present", () => {
    render(<NominationEpisodeCards nominationData={baseData({ handle: "@donlemon" })} />);
    const guestLink = screen.getByRole("link", { name: /don lemon/i });
    expect(guestLink.getAttribute("href")).toBe("/profiles/donlemon");
  });
});
