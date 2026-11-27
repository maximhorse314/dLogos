import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { V3SectionNav } from "../V3SectionNav";

const mockBack = jest.fn();
const mockPush = jest.fn();

jest.mock("next/router", () => ({
  useRouter: () => ({
    back: mockBack,
    push: mockPush,
  }),
}));

// jsdom polyfill — scrollTo is not implemented in jsdom.
// Cast to the FULL overloaded signature: Element.prototype.scrollTo accepts either
// (options) or (x, y), so a bare `(x: number, y: number) => void` is not assignable
// and tripped tsc (TS2322, "target signature provides too few arguments").
Element.prototype.scrollTo = jest.fn() as unknown as Element["scrollTo"];

// Mock next/link so we can assert on href without a real Next.js router.
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({
    children,
    href,
    ...rest
  }: {
    children: React.ReactNode;
    href: string;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

// Mock tooltip — renders children directly (V3SectionNav wraps itself in TooltipProvider).
jest.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipTrigger: ({
    children,
    asChild,
  }: {
    children: React.ReactNode;
    asChild?: boolean;
  }) => <>{children}</>,
  TooltipContent: ({ children }: { children: React.ReactNode }) => (
    <span data-testid="tooltip-content">{children}</span>
  ),
  TooltipProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

const sections = [
  { id: "overview", label: "Overview" },
  { id: "takeaways", label: "Takeaways" },
  { id: "discussion", label: "Discussion" },
];

describe("V3SectionNav", () => {
  beforeEach(() => {
    mockBack.mockClear();
    mockPush.mockClear();
  });

  it("renders the back button as a link with the correct href", () => {
    render(
      <V3SectionNav
        sections={sections}
        activeSection="overview"
        backHref="/podcasts/test-podcast"
        backLabel="Back to Test Podcast"
      />
    );

    const backLink = screen.getByRole("link", { name: "Back to Test Podcast" });
    expect(backLink).toBeInTheDocument();
    expect(backLink).toHaveAttribute("href", "/podcasts/test-podcast");
    // The title attribute provides a native tooltip as a fallback.
    expect(backLink).toHaveAttribute("title", "Back to Test Podcast");
  });

  it("renders the default backHref when none is provided", () => {
    render(
      <V3SectionNav
        sections={sections}
        activeSection="overview"
      />
    );

    const backLink = screen.getByRole("link", { name: "Back to Podcasts" });
    expect(backLink).toHaveAttribute("href", "/podcasts");
  });

  it("renders all section tabs", () => {
    render(
      <V3SectionNav
        sections={sections}
        activeSection="overview"
      />
    );

    expect(screen.getByText("Overview")).toBeInTheDocument();
    expect(screen.getByText("Takeaways")).toBeInTheDocument();
    expect(screen.getByText("Discussion")).toBeInTheDocument();
  });

  it("goes back through history on a plain click when there is history to return to", () => {
    Object.defineProperty(window, "history", {
      value: { length: 3 },
      writable: true,
      configurable: true,
    });

    render(
      <V3SectionNav
        sections={sections}
        activeSection="overview"
        backHref="/podcasts/test-podcast"
        backLabel="Back to Test Podcast"
      />
    );

    fireEvent.click(screen.getByRole("link", { name: "Back to Test Podcast" }));

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("pushes backHref on a plain click when there is no history to return to", () => {
    Object.defineProperty(window, "history", {
      value: { length: 2 },
      writable: true,
      configurable: true,
    });

    render(
      <V3SectionNav
        sections={sections}
        activeSection="overview"
        backHref="/podcasts/test-podcast"
        backLabel="Back to Test Podcast"
      />
    );

    fireEvent.click(screen.getByRole("link", { name: "Back to Test Podcast" }));

    expect(mockPush).toHaveBeenCalledWith("/podcasts/test-podcast");
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("pushes the default backHref when there is no history and none was provided", () => {
    Object.defineProperty(window, "history", {
      value: { length: 2 },
      writable: true,
      configurable: true,
    });

    render(<V3SectionNav sections={sections} activeSection="overview" />);

    fireEvent.click(screen.getByRole("link", { name: "Back to Podcasts" }));

    expect(mockPush).toHaveBeenCalledWith("/podcasts");
  });

  it("does not intercept a ctrl/cmd-click, leaving it to the browser", () => {
    Object.defineProperty(window, "history", {
      value: { length: 3 },
      writable: true,
      configurable: true,
    });

    render(
      <V3SectionNav
        sections={sections}
        activeSection="overview"
        backHref="/podcasts/test-podcast"
        backLabel="Back to Test Podcast"
      />
    );

    const backLink = screen.getByRole("link", { name: "Back to Test Podcast" });
    const event = fireEvent.click(backLink, { ctrlKey: true });

    // fireEvent.click returns false if preventDefault() was called.
    expect(event).toBe(true);
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
    expect(backLink).toHaveAttribute("href", "/podcasts/test-podcast");
  });
});
