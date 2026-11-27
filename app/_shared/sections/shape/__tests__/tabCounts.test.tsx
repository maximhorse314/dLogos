import { render, screen } from "@testing-library/react";
import { ShapeBody, visibleTabsFor, type ShapeView } from "../ShapeBody";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn() }), usePathname: () => "/podcasts/the-show", useSearchParams: () => new URLSearchParams() }));

const view = (counts: ShapeView["counts"]): ShapeView => ({ activeTab: "all", visibleTabs: visibleTabsFor(counts.featured), counts, rows: [] });
const options = { viewerProfileId: null, shareAttrs: () => ({}) };

describe("Shape tab counts", () => {
  it("shows each known count on its tab", () => {
    render(<ShapeBody view={view({ all: 9, topics: 5, questions: 4, featured: 0 })} count={3} sort="top" options={options} />);
    expect(screen.getByRole("tab", { name: /All\s*9/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Questions\s*4/ })).toBeTruthy();
  });

  it("shows no number, never 0, on a tab whose count failed", () => {
    render(<ShapeBody view={view({ all: null, topics: 5, questions: 4, featured: null })} count={3} sort="top" options={options} />);
    expect(screen.getByRole("tab", { name: /All/ }).textContent).not.toMatch(/\d/);
    expect(screen.getByRole("tab", { name: /Topics\s*5/ })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: /Featured/ })).toBeNull();
  });
});
