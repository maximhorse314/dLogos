import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { TopBackButton } from "../TopBackButton";

const back = jest.fn();
const push = jest.fn();
let mockDepth = 1;
jest.mock("next/navigation", () => ({ useRouter: () => ({ back, push }) }));
jest.mock("@/app/_shared/sections/sectionNav/islands/navDepth", () => ({ readNavDepth: () => mockDepth }));

afterEach(() => {
  document.body.innerHTML = "";
  jest.clearAllMocks();
});

describe("TopBackButton", () => {
  it("presses the page's own back arrow, so the two never disagree", () => {
    const pageBack = jest.fn((e: Event) => e.preventDefault());
    const nav = document.createElement("div");
    nav.setAttribute("data-section-nav", "");
    const link = document.createElement("a");
    link.href = "/speakers";
    link.setAttribute("data-back-link", "");
    link.addEventListener("click", pageBack);
    nav.appendChild(link);
    document.body.appendChild(nav);

    render(<TopBackButton />);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(pageBack).toHaveBeenCalledTimes(1);
    expect(back).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("without one, goes back when this tab has a page behind it, else to the feed", () => {
    mockDepth = 2;
    const { unmount } = render(<TopBackButton />);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(back).toHaveBeenCalledTimes(1);
    unmount();

    mockDepth = 1;
    render(<TopBackButton />);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(push).toHaveBeenCalledWith("/explore");
  });
});
