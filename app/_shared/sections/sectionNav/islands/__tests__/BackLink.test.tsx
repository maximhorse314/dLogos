import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { BackLink } from "../BackLink";

const mockBack = jest.fn();
const mockPush = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ back: mockBack, push: mockPush }),
}));

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ children, href, prefetch: _prefetch, ...rest }: { children: React.ReactNode; href: string; prefetch?: boolean; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useLinkStatus: () => ({ pending: false }),
}));

function setDepth(depth: number) {
  window.sessionStorage.setItem("dlogos:nav-depth", JSON.stringify({ depth, last: "/x" }));
}

function renderLink(href = "/podcasts") {
  render(
    <BackLink href={href} aria-label="Back to Podcasts" className="icon">
      <span>arrow</span>
    </BackLink>,
  );
  return screen.getByRole("link", { name: "Back to Podcasts" });
}

beforeEach(() => {
  window.sessionStorage.clear();
  mockBack.mockClear();
  mockPush.mockClear();
});

describe("BackLink", () => {
  it("keeps the real href and label", () => {
    const link = renderLink("/podcasts/jre");
    expect(link.getAttribute("href")).toBe("/podcasts/jre");
    expect(link.className).toBe("icon");
  });

  it("goes back when this tab has an in-app page behind it", () => {
    setDepth(2);
    const link = renderLink();
    const notPrevented = fireEvent.click(link);
    expect(notPrevented).toBe(false);
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("falls back to href on the first page of the tab", () => {
    setDepth(1);
    const link = renderLink("/podcasts/jre");
    fireEvent.click(link);
    expect(mockPush).toHaveBeenCalledWith("/podcasts/jre");
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("leaves modifier clicks alone", () => {
    setDepth(2);
    const link = renderLink();
    const notPrevented = fireEvent.click(link, { ctrlKey: true });
    expect(notPrevented).toBe(true);
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("falls back to href when nothing was recorded", () => {
    const link = renderLink("/speakers");
    fireEvent.click(link);
    expect(mockPush).toHaveBeenCalledWith("/speakers");
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("leaves middle clicks alone", () => {
    setDepth(2);
    const link = renderLink();
    fireEvent.click(link, { button: 1 });
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });
});
