/**
 * The wizard is a full-screen takeover and MUST render through a portal to
 * document.body. Rendered inline it sits inside StudioShell's children
 * wrapper (`.hs4-above` — position:relative; z-index:1) inside `.root`
 * (isolation:isolate), which traps its z-index at effective 1: the sticky
 * tab strip (z-30) and the app navbar (z-50) paint straight over it. The
 * module's palette remap also re-points its `dark:bg-[#0b0b0f]` at the
 * translucent --hs4-surface, so the "opaque" takeover became 3.5% white.
 * The portal escapes both at once. Live repro: ?onboarding=1, 2026-08-04.
 */
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { OnboardingWizard } from "../OnboardingWizard";
import { studioData } from "../data";
import { useStudio } from "../useStudio";

function Harness({ onFinish }: { onFinish: () => void }) {
  const studio = useStudio(studioData);
  return (
    <div data-shell-tree>
      {/* The wizard drives the SAME useStudio instance the studio reads, so
          the board is the observable to assert against. */}
      <div data-testid="board-names">{studio.guests.map((g) => g.name).join("|")}</div>
      <OnboardingWizard studio={studio} onFinish={onFinish} />
    </div>
  );
}

describe("OnboardingWizard portal", () => {
  it("renders the takeover as a direct child of document.body, not inside the shell tree", () => {
    const { container } = render(<Harness onFinish={jest.fn()} />);

    const dialog = screen.getByRole("dialog", { name: /onboarding/i });
    expect(dialog.parentElement).toBe(document.body);
    expect(container.querySelector("[role='dialog']")).toBeNull();
  });

  it("stacks above the app navbar (z-50) and the shell tab strip (z-30)", () => {
    render(<Harness onFinish={jest.fn()} />);
    const dialog = screen.getByRole("dialog", { name: /onboarding/i });
    // The class is the mechanism here: an arbitrary-value z below the app
    // navbar's z-50 silently loses even from body level.
    expect(dialog.className).toMatch(/z-\[1[0-9]{2}\]/);
  });

  it("dream guests picked at step 2 post through to the real board on Continue, exactly once", () => {
    // The picker's live search is prod's /profiles/search; in jsdom it must
    // never actually fire, and the free-text add must not depend on it.
    const fetchSpy = jest.fn(() => new Promise(() => undefined));
    (global as { fetch?: unknown }).fetch = fetchSpy;

    render(<Harness onFinish={jest.fn()} />);
    const next = () => screen.getByRole("button", { name: /continue|enter your studio/i });

    act(() => next().click()); // Welcome → Dream guests
    const input = document.querySelector("[data-dream-search]") as HTMLInputElement;
    expect(input).not.toBeNull();
    fireEvent.change(input, { target: { value: "Naval Ravikant" } });
    act(() => (document.querySelector("[data-dream-add-free]") as HTMLButtonElement).click());

    act(() => next().click()); // Dream guests → Your causes: the commit point
    expect(screen.getByTestId("board-names").textContent).toContain("Naval Ravikant");

    // Back and forward again must NOT open a second request for the same name.
    act(() => screen.getByRole("button", { name: /back/i }).click());
    act(() => next().click());
    const names = (screen.getByTestId("board-names").textContent ?? "").split("|");
    expect(names.filter((n) => n === "Naval Ravikant")).toHaveLength(1);
  });

  it("skip plays the exit curtain on a TIMER, calls onFinish once, and never double-fires", () => {
    jest.useFakeTimers();
    try {
      const onFinish = jest.fn();
      render(<Harness onFinish={onFinish} />);

      const skip = screen.getByRole("button", { name: /skip for now/i });
      act(() => {
        skip.click();
        skip.click();
      });
      // Completion rides setTimeout, not animationend (g50): nothing yet…
      expect(onFinish).not.toHaveBeenCalled();
      act(() => {
        jest.advanceTimersByTime(300);
      });
      // …and exactly once despite the double click.
      expect(onFinish).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});
