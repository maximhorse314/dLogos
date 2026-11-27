import { render, screen } from "@testing-library/react";

const counts = jest.fn();

jest.mock("@/lib/services/callService", () => ({
  callService: (_service: unknown, input: unknown) => counts(input),
}));
jest.mock("@/services/nominations", () => ({ getNominationCounts: jest.fn() }));
jest.mock("@/services/podcasts", () => ({ getPodcastGate: jest.fn() }));
jest.mock("@/app/_shared/primitives/SiteLink", () => ({
  SiteLink: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

import { loadSaylorSpotlight } from "../load";
import { SaylorCard } from "../SaylorCard";

const podcast = { slug: "jre", name: "The Joe Rogan Experience", image_url: null };

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
});

const saylor = { id: "p-saylor", first_name: "Michael", last_name: "Saylor", image_url: null, slug: "michael-saylor" };

describe("Saylor spotlight count", () => {
  it("reads the vote count of the page's own person, by profile id", async () => {
    counts.mockResolvedValueOnce({ data: { signatureCount: 321 } });
    await expect(loadSaylorSpotlight("pod-a", saylor, "profile", "k1")).resolves.toMatchObject({ votes: 321, nominee: { slug: "michael-saylor" } });
    expect(counts).toHaveBeenCalledWith({ podcastId: "pod-a", nomineeProfileId: "p-saylor" });
  });

  it("reports a failed count as unknown, never 0", async () => {
    counts.mockRejectedValueOnce(new Error("timeout"));
    await expect(loadSaylorSpotlight("pod-b", saylor, "profile", "k2")).resolves.toMatchObject({ votes: null, nominee: { slug: "michael-saylor" } });
  });

  it("the card shows a known count", () => {
    render(<SaylorCard spotlight={{ votes: 321, nominee: null }} podcast={podcast} />);
    expect(screen.getByText("321").closest("div")?.className).not.toMatch(/invisible/);
  });

  it("the card hides an unknown count and keeps its space", () => {
    const { container } = render(<SaylorCard spotlight={{ votes: null, nominee: null }} podcast={podcast} />);
    const pill = screen.getByText("—").closest("div");
    expect(pill?.className).toMatch(/invisible/);
    expect(pill?.getAttribute("aria-hidden")).toBe("true");
    expect(container.textContent).not.toMatch(/\b[01] votes?\b/);
  });
});
