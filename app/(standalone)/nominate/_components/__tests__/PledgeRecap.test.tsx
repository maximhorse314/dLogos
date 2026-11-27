import "@testing-library/jest-dom";
import React from "react";
import { render, screen } from "@testing-library/react";
import { PledgeRecap } from "../PledgeRecap";

/**
 * Shape after a pledge keeps what the fan pledged in view, under the pair chip. The row is
 * always drawn (empty without a fact) so the centred step never moves when the viewer part answers.
 */

const FULL = { amountCents: 2_500, organizationName: "St. Jude Children's Research Hospital", organizationLogoUrl: "https://cdn.example.org/stjude.png" };

describe("PledgeRecap", () => {
  it("names the amount, the cause and its logo", () => {
    const { container } = render(<PledgeRecap fact={FULL} />);
    const row = screen.getByTestId("pledge-recap");
    expect(row).toHaveTextContent("You pledged $25");
    expect(row).toHaveTextContent("St. Jude Children's Research Hospital");
    expect(screen.getByTitle("St. Jude Children's Research Hospital")).toBeInTheDocument();
    expect(container.querySelector("img")).not.toBeNull();
  });

  it("shows the cause's initials and no image when there is no logo", () => {
    const { container } = render(<PledgeRecap fact={{ ...FULL, organizationLogoUrl: null }} />);
    expect(screen.getByTestId("pledge-recap")).toHaveTextContent("St. Jude");
    expect(container.querySelector("img")).toBeNull();
  });

  it("shows the amount alone when the pledge names no cause", () => {
    render(<PledgeRecap fact={{ ...FULL, organizationName: null, organizationLogoUrl: null }} />);
    const row = screen.getByTestId("pledge-recap");
    expect(row).toHaveTextContent(/^You pledged \$25$/);
  });

  it("keeps cents the pledge flow's way", () => {
    render(<PledgeRecap fact={{ ...FULL, amountCents: 1_250 }} />);
    expect(screen.getByTestId("pledge-recap")).toHaveTextContent("You pledged $12.50");
  });

  it("draws an empty, hidden row of the same box when there is nothing to show", () => {
    const { container } = render(<PledgeRecap fact={null} />);
    expect(screen.queryByTestId("pledge-recap")).not.toBeInTheDocument();
    const row = container.firstElementChild as HTMLElement;
    expect(row).toHaveAttribute("aria-hidden", "true");
    expect(row).toBeEmptyDOMElement();
  });
});
