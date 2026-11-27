import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { HexagonFanStack, getFanInitials } from "../HexagonFanStack";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";

const fans = [
  { id: 1, name: "Marta Wieland", imageUrl: "https://example.com/m.jpg", amountCents: 15000 },
  { id: 2, name: "Sara Devine", imageUrl: "s-devine.jpg", amountCents: 2500 },
  { id: 3, name: "Jo Rooney" },
];

describe("HexagonFanStack", () => {
  it("renders nothing when there are no fans", () => {
    const { container } = render(<HexagonFanStack fans={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("stacks the hexes in order, overlapping every one after the first", () => {
    render(<HexagonFanStack fans={fans} size={50} />);
    const hexes = screen.getAllByTestId("fan-hex");
    expect(hexes).toHaveLength(3);
    expect(hexes.map((h) => h.getAttribute("aria-label"))).toEqual([
      "Marta Wieland, $150",
      "Sara Devine, $25",
      "Jo Rooney",
    ]);
    // Prototype geometry: 50x57 with a -14px bite out of each neighbour.
    expect(hexes[0]).toHaveStyle({ marginLeft: "0px", width: "50px", height: "57px" });
    expect(hexes[1]).toHaveStyle({ marginLeft: "-14px" });
    expect(hexes[2]).toHaveStyle({ marginLeft: "-14px" });
  });

  it("collapses everything past `max` into a +N chip", () => {
    render(<HexagonFanStack fans={fans} max={2} />);
    expect(screen.getAllByTestId("fan-hex")).toHaveLength(2);
    const overflow = screen.getByTestId("fan-hex-overflow");
    expect(overflow).toHaveTextContent("+1");
    expect(overflow).toHaveAttribute("aria-label", "+1 more");
  });

  it("counts fans the caller holds but did not pass, via totalCount", () => {
    render(<HexagonFanStack fans={fans} totalCount={12} />);
    expect(screen.getByTestId("fan-hex-overflow")).toHaveTextContent("+9");
  });

  it("renders no overflow chip when every fan is visible", () => {
    render(<HexagonFanStack fans={fans} max={5} />);
    expect(screen.queryByTestId("fan-hex-overflow")).not.toBeInTheDocument();
  });

  it("counts a private fan without naming them", () => {
    render(
      <HexagonFanStack
        fans={[{ id: "p", name: "Ada Lovelace", isPrivate: true, amountCents: 13000 }]}
      />
    );
    const hex = screen.getByTestId("fan-hex");
    expect(hex).toHaveAttribute("data-private", "true");
    expect(hex).toHaveAttribute("aria-label", "A private backer, $130");
    expect(hex).toHaveTextContent("·");
    expect(screen.queryByText(/Ada Lovelace/)).not.toBeInTheDocument();
    // Private fans never leak an avatar, even when one was passed through.
    expect(hex.querySelector("img")).toBeNull();
  });

  it("shows name and gold amount in the tooltip", async () => {
    render(<HexagonFanStack fans={[fans[1]]} />);
    fireEvent.focus(screen.getByTestId("fan-hex"));
    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent("Sara Devine, $25");
    const amount = within(tip).getByText("$25");
    expect(amount).toHaveStyle({ color: "#e3bd6a" });
  });

  it("shows the name alone when there is no amount", async () => {
    render(<HexagonFanStack fans={[{ name: "Jo Rooney" }]} />);
    fireEvent.focus(screen.getByTestId("fan-hex"));
    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent("Jo Rooney");
    expect(tip.textContent).not.toContain("$");
  });

  it("names a private backer generically in the tooltip", async () => {
    render(<HexagonFanStack fans={[{ name: "Ada Lovelace", isPrivate: true }]} />);
    fireEvent.focus(screen.getByTestId("fan-hex"));
    await waitFor(() =>
      expect(screen.getByRole("tooltip")).toHaveTextContent("A private backer")
    );
  });

  it("paints the separation stroke from --fan-stack-gap, overridable per surface", () => {
    const { rerender } = render(<HexagonFanStack fans={fans} />);
    const stack = screen.getByTestId("hexagon-fan-stack");
    expect(stack.style.getPropertyValue("--fan-stack-gap")).toBe("");
    expect(screen.getAllByTestId("fan-hex-mat")[0]).toHaveStyle({
      background: "var(--fan-stack-gap, #fbf6f0)",
    });

    rerender(<HexagonFanStack fans={fans} gapColor="#ffffff" />);
    expect(
      screen.getByTestId("hexagon-fan-stack").style.getPropertyValue("--fan-stack-gap")
    ).toBe("#ffffff");
  });

  it("keeps each hex keyboard-reachable", () => {
    render(<HexagonFanStack fans={fans} />);
    screen.getAllByTestId("fan-hex").forEach((hex) => {
      expect(hex).toHaveAttribute("tabindex", "0");
      expect(hex).toHaveAttribute("role", "img");
    });
  });

  it("resolves avatars through the same house chain as HexagonVoterAvatar", () => {
    const raw = "https://pbs.twimg.com/profile_images/1/abc_normal.jpg";
    const { unmount } = render(
      <HexagonVoterAvatar src={raw} alt="Sara Devine" initials="SD" />
    );
    const atomSrc = document.querySelector("img")?.getAttribute("src");
    unmount();

    render(<HexagonFanStack fans={[{ name: "Sara Devine", imageUrl: raw }]} />);
    const stackSrc = screen
      .getByTestId("fan-hex")
      .querySelector("img")
      ?.getAttribute("src");

    expect(atomSrc).toBeTruthy();
    // The `_normal` thumbnail must have been upgraded, not passed through raw.
    expect(atomSrc).not.toBe(raw);
    expect(stackSrc).toBe(atomSrc);
  });

  describe("getFanInitials", () => {
    // Real profile names in this app routinely end (or start) with an emoji;
    // flags in particular are two surrogate pairs. Indexing by UTF-16 code
    // unit instead of code point lands on a lone surrogate half, which
    // renders fine in isolation but produces a permanent hydration mismatch
    // ("" on the server, "�" on the client) — see the bug this guards.
    it("never returns a lone surrogate half for a name ending in a flag emoji", () => {
      const initials = getFanInitials("David Noël 🇪🇺");
      expect(initials).toBe("DN");
      for (const ch of initials) {
        const cp = ch.codePointAt(0)!;
        expect(cp < 0xd800 || cp > 0xdfff).toBe(true);
      }
    });

    it("never returns a lone surrogate half for a name starting with emoji", () => {
      const initials = getFanInitials("🕷🏍💋🇪🇺Jasmin St Claire");
      for (const ch of initials) {
        const cp = ch.codePointAt(0)!;
        expect(cp < 0xd800 || cp > 0xdfff).toBe(true);
      }
    });

    it("still produces plain two-letter initials for ordinary names", () => {
      expect(getFanInitials("Marta Wieland")).toBe("MW");
      expect(getFanInitials("Jo")).toBe("J");
      expect(getFanInitials("")).toBe("?");
    });
  });
});
