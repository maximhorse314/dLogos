import { render, screen } from "@testing-library/react";
import { STEPS } from "@/lib/nominate/logic";
import { TopBar } from "../TopBar";

/*
 * Reset is icon-only below 520px (prod's c9696c1f8): the label is its own span
 * that CSS hides there, so the button keeps an accessible name and a 40px tap
 * target, and its flank stays as narrow as the other.
 */
describe("TopBar Reset", () => {
  it("names the button, and keeps its label hideable", () => {
    render(
      <TopBar
        rail={STEPS}
        step={STEPS[0]}
        reachedIndex={0}
        entryRailIndex={0}
        stepHref={(step) => `/nominate?step=${step}`}
        resetHref="/nominate"
        closeHref={null}
      />,
    );
    const reset = screen.getByRole("link", { name: "Reset" });
    expect(reset).toHaveClass("resetBtn");
    expect(reset.querySelector(".resetLabel")).toHaveTextContent("Reset");
  });
});

describe("TopBar step announcement", () => {
  it("announces Done as the rail's last step, never one past it", () => {
    render(
      <TopBar
        rail={STEPS}
        step="done"
        reachedIndex={STEPS.length - 1}
        entryRailIndex={0}
        stepHref={(step) => `/nominate?step=${step}`}
        resetHref="/nominate"
        closeHref={null}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(`Step ${STEPS.length} of ${STEPS.length}`);
  });
});
