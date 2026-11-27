import { render, screen } from "@testing-library/react";
import { NominationStatusBadge } from "../NominationStatusBadge";
import type { NominationBadge } from "@/services/nominations";

const EPISODE = { kind: "episode", podcastSlug: "lex-fridman", episodeSlug: "ep-482" } as const;
const badge = (over: Partial<NominationBadge>): NominationBadge => ({ kind: "appeared", on: null, link: null, note: null, ...over });

describe("NominationStatusBadge", () => {
  it("labels each kind", () => {
    const { rerender } = render(<NominationStatusBadge badge={badge({ on: "2026-10-03T00:00:00.000Z", link: EPISODE })} />);
    expect(screen.getByText("Appeared · Oct 3")).toBeInTheDocument();
    rerender(<NominationStatusBadge badge={badge({})} />);
    expect(screen.getByText("Appeared")).toBeInTheDocument();
    rerender(<NominationStatusBadge badge={badge({ kind: "scheduled" })} />);
    expect(screen.getByText("Scheduled")).toBeInTheDocument();
    rerender(<NominationStatusBadge badge={badge({ kind: "contacted" })} />);
    expect(screen.getByText("Contacted")).toBeInTheDocument();
    rerender(<NominationStatusBadge badge={badge({ kind: "on_before", on: "2024-03-14T00:00:00.000Z", link: EPISODE })} />);
    expect(screen.getByText("On before · Mar 2024")).toBeInTheDocument();
  });

  it("an episode link opens our episode page", () => {
    render(<NominationStatusBadge badge={badge({ on: "2026-10-03T00:00:00.000Z", link: EPISODE })} />);
    expect(screen.getByRole("link", { name: /Appeared · Oct 3/ })).toHaveAttribute("href", "/podcasts/lex-fridman/episodes/ep-482");
  });

  it("an admin URL is an external link", () => {
    render(<NominationStatusBadge badge={badge({ link: { kind: "url", url: "https://youtu.be/x" } })} />);
    const link = screen.getByRole("link", { name: /Appeared/ });
    expect(link).toHaveAttribute("href", "https://youtu.be/x");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("no link, or inside another link, renders plain text", () => {
    const { rerender } = render(<NominationStatusBadge badge={badge({})} />);
    expect(screen.queryByRole("link")).toBeNull();
    rerender(<NominationStatusBadge badge={badge({ link: EPISODE })} linked={false} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("Appeared")).toBeInTheDocument();
  });

  it("null renders nothing", () => {
    const { container } = render(<NominationStatusBadge badge={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
