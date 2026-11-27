import { render, screen } from "@testing-library/react";
import { PublishStepData, StepDataProvider } from "../islands/StepData";
import { DoneExits, type DoneData } from "../islands/DoneExits";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), prefetch: jest.fn() }) }));

function Done({ data }: { data: DoneData | null }) {
  return (
    <StepDataProvider>
      <DoneExits />
      {data ? <PublishStepData data={data} /> : null}
    </StepDataProvider>
  );
}

describe("DoneExits: Done's exits, in the frame, waiting for their hrefs", () => {
  it("pulses both exits, with no href, until the step publishes", () => {
    render(<Done data={null} />);
    const news = screen.getByText("See news on your nomination");
    const dashboard = screen.getByText("Go to your dashboard");
    for (const exit of [news, dashboard]) {
      expect(exit.closest("a")).toBeNull();
      expect(exit.closest("[aria-disabled]")).toHaveAttribute("aria-disabled", "true");
      expect(exit.closest("[aria-disabled]")?.className).toContain("pending");
    }
  });

  it("links the nomination's page in a new tab and the dashboard once published", () => {
    render(<Done data={{ dashboardHref: "/?auth=email", newsHref: "/podcasts/jre/guests/saylor?auth=email" }} />);
    const news = screen.getByRole("link", { name: /See news on your nomination/ });
    expect(news).toHaveAttribute("href", "/podcasts/jre/guests/saylor?auth=email");
    expect(news).toHaveAttribute("target", "_blank");
    expect(screen.getByRole("link", { name: "Go to your dashboard" })).toBeInTheDocument();
  });

  it("keeps the news link's box, invisible, for a pair with no page (no shift)", () => {
    render(<Done data={{ dashboardHref: "/", newsHref: null }} />);
    expect(screen.queryByRole("link", { name: /See news/ })).toBeNull();
    const box = screen.getByText("See news on your nomination").closest("span");
    expect(box).toHaveAttribute("aria-hidden", "true");
    expect(box?.className).toContain("invisible");
  });
});
