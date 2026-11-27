import { render, screen } from "@testing-library/react";
import { NominationUpdatesSection } from "../NominationUpdatesSection";

// The section only needs a token for its admin seed dialog; the rule under test
// runs before any of that, so stub the hook rather than standing up auth.
jest.mock("@/hooks/useAccessToken", () => ({
  useAccessToken: () => ({ accessToken: "test-token", isLoading: false, error: null }),
}));

const update = (id: string) => ({
  id,
  title: `Update ${id}`,
  content: "Something happened.",
  is_pinned: false,
  created_at: "2026-01-20T00:00:00.000Z",
  updated_at: "2026-01-20T00:00:00.000Z",
});

/**
 * An Updates section with nothing in it used to render a hairline, a heading and a
 * "No updates yet" panel between two real sections -- ~275px of page saying nothing,
 * which is what made the spacing read as broken. It now behaves like its siblings
 * (NominationCatalystsSection): hide from readers, keep for admins, and stay put
 * while the fetch is still out so a nomination that HAS updates never flashes empty.
 */
describe("NominationUpdatesSection — empty state", () => {
  it("renders nothing for a reader when there are no updates", () => {
    const { container } = render(<NominationUpdatesSection updates={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("stays mounted while the fetch is still out, so it cannot flash empty", () => {
    render(<NominationUpdatesSection updates={[]} isLoading />);
    expect(screen.getByText("Updates")).toBeInTheDocument();
  });

  it("keeps the section for admins so they can post the first update", () => {
    render(<NominationUpdatesSection updates={[]} isAdmin onAddUpdate={() => {}} />);
    expect(screen.getByText("Post First Update")).toBeInTheDocument();
  });

  it("renders normally for a reader once there is an update", () => {
    render(<NominationUpdatesSection updates={[update("a")]} />);
    expect(screen.getByText("Update a")).toBeInTheDocument();
  });
});
