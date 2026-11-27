import { act, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { PublishStepData, StepDataProvider, useStepData } from "../islands/StepData";

type Data = { label: string };

function Reader({ id = "reader" }: { id?: string }) {
  const data = useStepData<Data>();
  return <span data-testid={id}>{data ? data.label : "pending"}</span>;
}

describe("StepData: a step's data, handed from its facts hole to its frame's controls", () => {
  it("is null on the server snapshot (the static shell), so nothing mismatches on hydration", () => {
    const html = renderToString(
      <StepDataProvider>
        <Reader />
        <PublishStepData data={{ label: "Saylor on JRE" }} />
      </StepDataProvider>,
    );
    expect(html).toContain("pending");
    expect(html).not.toContain("Saylor on JRE");
  });

  it("is null until the hole publishes, then the data", async () => {
    const { rerender } = render(
      <StepDataProvider>
        <Reader />
      </StepDataProvider>,
    );
    expect(screen.getByTestId("reader")).toHaveTextContent("pending");
    await act(async () =>
      rerender(
        <StepDataProvider>
          <Reader />
          <PublishStepData data={{ label: "Saylor on JRE" }} />
        </StepDataProvider>,
      ),
    );
    expect(screen.getByTestId("reader")).toHaveTextContent("Saylor on JRE");
  });

  it("follows a republish (the latest data wins)", async () => {
    const { rerender } = render(
      <StepDataProvider>
        <Reader />
        <PublishStepData data={{ label: "first" }} />
      </StepDataProvider>,
    );
    expect(screen.getByTestId("reader")).toHaveTextContent("first");
    await act(async () =>
      rerender(
        <StepDataProvider>
          <Reader />
          <PublishStepData data={{ label: "second" }} />
        </StepDataProvider>,
      ),
    );
    expect(screen.getByTestId("reader")).toHaveTextContent("second");
  });

  it("keeps two steps apart (one provider per step page) and reads null with no provider", () => {
    render(
      <>
        <StepDataProvider>
          <Reader id="a" />
          <PublishStepData data={{ label: "step a" }} />
        </StepDataProvider>
        <StepDataProvider>
          <Reader id="b" />
        </StepDataProvider>
        <Reader id="none" />
      </>,
    );
    expect(screen.getByTestId("a")).toHaveTextContent("step a");
    expect(screen.getByTestId("b")).toHaveTextContent("pending");
    expect(screen.getByTestId("none")).toHaveTextContent("pending");
  });
});
