import { render, screen, fireEvent } from "@testing-library/react";
import { SeedingTrackerRow } from "../SeedingTrackerRow";
import type { SeedingOverviewRow } from "../types";

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ children, href }: any) => <a href={href}>{children}</a>,
}));
jest.mock("../SeedingTrackerRowMenu", () => ({ SeedingTrackerRowMenu: () => <div data-testid="menu" /> }));
jest.mock("../SectionDots", () => ({ SectionDots: () => <div data-testid="dots" /> }));

const baseRow: SeedingOverviewRow = {
  page_id: "p1",
  page_type: "nomination",
  name: "JRE × Michael Saylor",
  subtitle: "@saylor",
  image_url: null,
  href: "/podcasts/jre/guests/saylor",
  section_flags: {},
  sections_seeded: 0,
  sections_total: 8,
  last_seeded_at: null,
  nominations_count: null,
};

describe("SeedingTrackerRow — Create content", () => {
  it("opens the social feed with a parsed target on nomination rows", () => {
    const onOpenSocialFeed = jest.fn();
    render(<SeedingTrackerRow row={baseRow} onOpenSocialFeed={onOpenSocialFeed} />);
    fireEvent.click(screen.getByRole("button", { name: /create content/i }));
    expect(onOpenSocialFeed).toHaveBeenCalledWith({
      podcastSlug: "jre",
      xHandle: "saylor",
      campaignName: "JRE × Michael Saylor",
    });
  });

  it("offers no Create content on podcast and speaker rows (their cards live in /admin/share-cards and the hub)", () => {
    const onOpenSocialFeed = jest.fn();
    for (const page_type of ["podcast", "speaker"] as const) {
      const { unmount } = render(<SeedingTrackerRow row={{ ...baseRow, page_type, href: "/podcasts/jre" }} onOpenSocialFeed={onOpenSocialFeed} />);
      expect(screen.queryByRole("button", { name: /create content/i })).not.toBeInTheDocument();
      unmount();
    }
  });
});
