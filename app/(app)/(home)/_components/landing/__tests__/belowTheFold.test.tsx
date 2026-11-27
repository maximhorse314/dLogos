import { act, fireEvent, render, screen } from "@testing-library/react";
import { Deferred } from "@/app/_shared/islands/Deferred";
import { FeaturedTabs } from "../FeaturedTabs";

let intersect: (isIntersecting: boolean) => void = () => {};
const observe = jest.fn();
const disconnect = jest.fn();

beforeEach(() => {
  observe.mockClear();
  disconnect.mockClear();
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
      intersect = (isIntersecting) => callback([{ isIntersecting }]);
    }
    observe = observe;
    disconnect = disconnect;
  };
});

afterEach(() => {
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
});

function renderDeferred() {
  return render(
    <section data-testid="region">
      <Deferred live={<p>live</p>}>
        <p>server</p>
      </Deferred>
    </section>,
  );
}

describe("Deferred", () => {
  it("keeps the server markup until the region nears the viewport, then renders the island", () => {
    renderDeferred();
    expect(observe).toHaveBeenCalledWith(screen.getByTestId("region"));
    act(() => intersect(false));
    expect(screen.getByText("server")).toBeTruthy();
    expect(screen.queryByText("live")).toBeNull();
    act(() => intersect(true));
    expect(screen.queryByText("server")).toBeNull();
    expect(screen.getByText("live")).toBeTruthy();
    expect(disconnect).toHaveBeenCalled();
  });

  it("wakes at once when the visitor reaches into the region", () => {
    renderDeferred();
    act(() => {
      fireEvent.focusIn(screen.getByText("server"));
    });
    expect(screen.getByText("live")).toBeTruthy();
  });
});

describe("FeaturedTabs", () => {
  it("renders one radio per pill, the first checked, each panel laid out", () => {
    const tabs = ["comments", "questions"].map((key) => ({ key, label: key, count: 2, panel: <p>{`${key} panel`}</p> }));
    render(<FeaturedTabs group="fn-a" tabs={tabs} />);
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios.map((r) => [r.value, r.name, r.checked])).toEqual([
      ["comments", "fn-a", true],
      ["questions", "fn-a", false],
    ]);
    fireEvent.click(screen.getByText("questions"));
    expect(radios[1].checked).toBe(true);
    expect(screen.getByText("comments panel").parentElement?.getAttribute("data-tab")).toBe("comments");
    expect(screen.getByText("questions panel")).toBeTruthy();
  });
});
