import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { GoldRingAvatar } from "../V3Primitives";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";

/**
 * A failed image falls back to initials, keyed by its URL (no reset effect): a new URL is tried
 * again, the failed one stays on initials.
 */
describe("an avatar's failed image is keyed by its URL", () => {
  it("GoldRingAvatar: initials after an error, the image again for a new URL", () => {
    const { rerender } = render(<GoldRingAvatar name="Maya Chen" imageUrl="https://example.com/a.jpg" />);
    fireEvent.error(screen.getByRole("img", { name: "Maya Chen" }));
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("MC")).toBeInTheDocument();

    rerender(<GoldRingAvatar name="Maya Chen" imageUrl="https://example.com/b.jpg" />);
    expect(screen.getByRole("img", { name: "Maya Chen" })).toBeInTheDocument();
  });

  it("HexagonVoterAvatar: initials after an error, the image again for a new URL", () => {
    const { container, rerender } = render(<HexagonVoterAvatar alt="Sam Lee" initials="SL" src="https://example.com/a.jpg" />);
    const img = () => container.querySelector("img");
    expect(img()).not.toBeNull();
    fireEvent.error(img()!);
    expect(img()).toBeNull();

    rerender(<HexagonVoterAvatar alt="Sam Lee" initials="SL" src="https://example.com/b.jpg" />);
    expect(img()).not.toBeNull();
  });
});
