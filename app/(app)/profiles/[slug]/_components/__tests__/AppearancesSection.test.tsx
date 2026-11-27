import { render, screen, within } from "@testing-library/react";
import { AppearanceList } from "../sections/AppearancesSection";
import type { ProfileAppearance } from "@/services/podcastIndex";

const appearance = (over: Partial<ProfileAppearance> = {}): ProfileAppearance => ({
  episode: { id: "e1", slug: "ep-482", title: "#482 – AI timelines", imageUrl: null, publishedAt: "2026-10-03T15:00:00.000Z" },
  podcast: { id: "p1", slug: "lex-fridman", name: "Lex Fridman Podcast", imageUrl: null },
  role: "guest",
  guestHost: false,
  minutes: 42,
  with: [{ name: "Lex Fridman", slug: "lex-fridman-1a2b3c" }],
  ...over,
});

describe("Recent Appearances", () => {
  it("each row's title opens our episode page, with show, date, role and minutes", () => {
    render(<AppearanceList appearances={[appearance()]} name="Dwarkesh" nominateHref="/nominate?guest=dwarkesh" year={2026} />);
    expect(screen.getByRole("link", { name: "#482 – AI timelines" })).toHaveAttribute("href", "/podcasts/lex-fridman/episodes/ep-482");
    expect(screen.getByText("Lex Fridman Podcast · Oct 3 · Guest · 42 min")).toBeInTheDocument();
  });

  it("names a guest host, and leaves the minutes out of a credit with no transcript", () => {
    render(<AppearanceList appearances={[appearance({ role: "host", guestHost: true, minutes: null, with: [] })]} name="Dwarkesh" nominateHref="/n" year={2026} />);
    expect(screen.getByText("Lex Fridman Podcast · Oct 3 · Guest host")).toBeInTheDocument();
    expect(screen.queryByText(/^With/)).toBeNull();
  });

  it("links who else was on by their profile", () => {
    render(<AppearanceList appearances={[appearance({ with: [{ name: "Lex Fridman", slug: "lex-fridman-1a2b3c" }, { name: "No Page", slug: null }] })]} name="D" nominateHref="/n" year={2026} />);
    const line = screen.getByText(/^With/);
    expect(within(line).getByRole("link", { name: "Lex Fridman" })).toHaveAttribute("href", "/profiles/lex-fridman-1a2b3c");
    expect(within(line).getByText("No Page").tagName).toBe("SPAN");
  });

  it("closes with Nominate for another show, into the nominate flow", () => {
    render(<AppearanceList appearances={[appearance()]} name="Dwarkesh" nominateHref="/nominate?guest=dwarkesh" year={2026} />);
    expect(screen.getByRole("link", { name: /Nominate Dwarkesh for another show/ })).toHaveAttribute("href", "/nominate?guest=dwarkesh");
  });
});
