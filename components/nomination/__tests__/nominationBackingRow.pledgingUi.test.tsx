import { render, screen } from "@testing-library/react";
import { NominationBackingRow } from "@/components/nomination/NominationBackingRow";

/**
 * The backing row with the pledging UI off.
 *
 * The row is the one component BOTH the sign form and the voted card mount, so it is
 * where "no Pledge button on production" has to be true. Boost is not flagged and must
 * survive untouched — a gate that took boost with it would hide live money.
 */
jest.mock("@/lib/pledging/pledgingUi", () => ({
  usePledgingUiEnabled: () => mockPledgingUi,
}));
let mockPledgingUi = true;

describe("NominationBackingRow with pledging off", () => {
  beforeEach(() => {
    mockPledgingUi = false;
  });

  it("renders no Pledge button and no pledge explainer", () => {
    render(<NominationBackingRow onPledge={jest.fn()} onBoost={jest.fn()} />);
    expect(document.querySelector("[data-backing-action=\"pledge\"]")).toBeNull();
    // The (i) is the tooltip's only trigger, so it has to go with the button.
    expect(screen.queryByLabelText(/pledge/i)).toBeNull();
  });

  it("still renders Boost, and lays out as a single column", () => {
    const { container } = render(<NominationBackingRow onPledge={jest.fn()} onBoost={jest.fn()} />);
    const boost = container.querySelector("[data-backing-action=\"boost\"]");
    expect(boost).not.toBeNull();
    expect(container.querySelector(".grid-cols-1")).not.toBeNull();
    expect(container.querySelector(".grid-cols-2")).toBeNull();
  });

  it("renders nothing at all when pledge was the only control", () => {
    const { container } = render(<NominationBackingRow onPledge={jest.fn()} withDivider />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the Pledge button again when pledging is on", () => {
    mockPledgingUi = true;
    const { container } = render(<NominationBackingRow onPledge={jest.fn()} onBoost={jest.fn()} />);
    expect(container.querySelector("[data-backing-action=\"pledge\"]")).not.toBeNull();
    expect(container.querySelector(".grid-cols-2")).not.toBeNull();
  });
});
