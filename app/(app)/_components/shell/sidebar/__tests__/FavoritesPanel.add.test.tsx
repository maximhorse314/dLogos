import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { OPEN_ONBOARDING_EVENT, type OpenRequest } from "@/app/_shared/onboarding/trigger";
import { FavoritesPanel } from "../FavoritesPanel";

describe("the sidebar's + (Add favorites)", () => {
  it("opens just the favorites pickers, not the onboarding into nominations", () => {
    const asked: OpenRequest[] = [];
    const listen = (event: Event) => asked.push((event as CustomEvent<OpenRequest>).detail);
    window.addEventListener(OPEN_ONBOARDING_EVENT, listen);
    render(
      <TooltipProvider>
        <FavoritesPanel items={[]} views={{}} />
      </TooltipProvider>,
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Add favorites" })[0]);
    window.removeEventListener(OPEN_ONBOARDING_EVENT, listen);
    expect(asked).toEqual([{ step: 2, purpose: "favorites" }]);
  });
});
