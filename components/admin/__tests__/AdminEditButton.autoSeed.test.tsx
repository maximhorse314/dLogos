// `?admin_seed=<key>` (the Seeding Tracker's 3-dot link) opens the seed modal
// once on arrival and strips the param, so a refresh does not reopen it.

import React from "react";
import { render, screen } from "@testing-library/react";
import { AdminEditButton } from "@/components/admin/AdminEditButton";

const mockReplace = jest.fn();
let mockQuery: Record<string, string> = {};
// BulkNominationsTool (inside the pencil) votes through this Server Action; its server code stays out of jsdom.
jest.mock("@/app/_shared/votes/actions", () => ({ castVoteAction: jest.fn() }));

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => "/podcasts/test-podcast/guests/johndoe",
  useSearchParams: () => new URLSearchParams(mockQuery),
}));

jest.mock("@/hooks/useAccessToken", () => ({ useAccessToken: () => ({ accessToken: null }) }));

jest.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuContent: () => null,
  DropdownMenuSeparator: () => null,
  DropdownMenuItem: () => null,
}));

// next/dynamic: render the jest-mocked module the loader resolves to.
jest.mock("next/dynamic", () => {
  const ReactLib = require("react");
  return {
    __esModule: true,
    default: (loader: () => Promise<unknown>) => {
      const Dynamic = (props: Record<string, unknown>) => {
        const [Comp, setComp] = ReactLib.useState(null);
        ReactLib.useEffect(() => {
          let active = true;
          Promise.resolve(loader()).then((C: unknown) => {
            if (active) setComp(() => C);
          });
          return () => {
            active = false;
          };
        }, []);
        return Comp ? ReactLib.createElement(Comp, props) : null;
      };
      return Dynamic;
    },
  };
});

jest.mock("@/components/admin/seeding/SeedingModal", () => ({
  SeedingModal: () => <div data-testid="seeding-modal" />,
}));
jest.mock("@/components/admin/manage/ManageModal/ManageModal", () => ({ ManageModal: () => null }));
jest.mock("@/components/admin/SeedPageModal/SeedPageModal", () => ({
  SeedPageModal: ({ open }: { open: boolean }) => <div data-testid="seed-page-modal" data-open={String(open)} />,
}));

const podcast = { id: "podcast-123", name: "Test Podcast", slug: "test-podcast", image_url: undefined };
const speaker = { id: "prof-1", x_handle: "johndoe", first_name: "John", last_name: "Doe", image_url: undefined };

describe("AdminEditButton ?admin_seed auto-open", () => {
  beforeEach(() => {
    mockReplace.mockClear();
    mockQuery = {};
  });

  it("opens the nomination seeding modal and strips only admin_seed", async () => {
    mockQuery = { tab: "voices", admin_seed: "why_this_matters" };
    const { rerender } = render(
      <AdminEditButton context="nomination" podcast={podcast} speaker={speaker} onSeedNominationSuccess={jest.fn()} />,
    );
    expect(await screen.findByTestId("seeding-modal")).toBeInTheDocument();
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith("/podcasts/test-podcast/guests/johndoe?tab=voices", { scroll: false });

    // Still the stale query on a re-render: neither reopen logic nor a second strip.
    rerender(
      <AdminEditButton context="nomination" podcast={podcast} speaker={speaker} onSeedNominationSuccess={jest.fn()} />,
    );
    expect(mockReplace).toHaveBeenCalledTimes(1);
  });

  it("falls back to the page seed modal on a podcast page", () => {
    mockQuery = { admin_seed: "layout" };
    render(<AdminEditButton context="podcast" podcast={podcast} onSeedSuccess={jest.fn()} />);
    expect(screen.getByTestId("seed-page-modal")).toHaveAttribute("data-open", "true");
    expect(mockReplace).toHaveBeenCalledTimes(1);
  });

  it("does nothing without a usable admin_seed", () => {
    mockQuery = { admin_seed: "" };
    render(<AdminEditButton context="podcast" podcast={podcast} onSeedSuccess={jest.fn()} />);
    expect(screen.getByTestId("seed-page-modal")).toHaveAttribute("data-open", "false");
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("leaves the param alone when no seed modal can open here", () => {
    mockQuery = { admin_seed: "layout" };
    render(<AdminEditButton context="podcast" podcast={podcast} />);
    expect(screen.queryByTestId("seed-page-modal")).not.toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
