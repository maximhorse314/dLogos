import { render, screen } from "@testing-library/react";
import { SeedingTrackerRowMenu } from "../SeedingTrackerRowMenu";

// Radix DropdownMenu relies on pointer events jsdom doesn't implement, so the
// portal content never opens on click. Mock the primitives to render inline so
// we can assert which items appear per page type.
jest.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: any) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: any) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: any) => <div>{children}</div>,
  DropdownMenuItem: ({ children, onClick }: any) => <div onClick={onClick}>{children}</div>,
  DropdownMenuLabel: ({ children }: any) => <div>{children}</div>,
  DropdownMenuSeparator: () => <hr />,
}));

describe("SeedingTrackerRowMenu", () => {
  it("offers Open page + Seed entire page for nomination rows", () => {
    render(<SeedingTrackerRowMenu pageType="nomination" href="/podcasts/jre/guests/saylor" />);
    expect(screen.getByText(/open page/i)).toBeInTheDocument();
    expect(screen.getByText(/seed entire page/i)).toBeInTheDocument();
  });

  it("omits Seed entire page for speaker rows", () => {
    render(<SeedingTrackerRowMenu pageType="speaker" href="/elon" />);
    expect(screen.getByText(/open page/i)).toBeInTheDocument();
    expect(screen.queryByText(/seed entire page/i)).not.toBeInTheDocument();
  });
});
