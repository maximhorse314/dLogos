import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { Deferred, type DeferredWhen } from "../Deferred";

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

function renderDeferred(when?: DeferredWhen) {
  return render(
    <section data-testid="region">
      <Deferred when={when} live={<p>live</p>}>
        <p>server</p>
      </Deferred>
    </section>,
  );
}

describe("Deferred", () => {
  it("server-renders its first state once, with no Suspense boundary around it", () => {
    const html = renderToString(
      <Deferred live={<p>live</p>}>
        <p>server</p>
      </Deferred>,
    );
    expect(html.match(/server/g)).toHaveLength(1);
    expect(html).not.toContain("<!--$");
    expect(html).not.toContain("live");
  });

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

  it("with `load`, waits for the page's load event, not the viewport", () => {
    const readyState = jest.spyOn(document, "readyState", "get").mockReturnValue("interactive");
    renderDeferred("load");
    expect(observe).not.toHaveBeenCalled();
    expect(screen.getByText("server")).toBeTruthy();
    act(() => {
      window.dispatchEvent(new Event("load"));
    });
    expect(screen.getByText("live")).toBeTruthy();
    readyState.mockRestore();
  });

  it("with `load`, renders the island at once when the page has already loaded", () => {
    renderDeferred("load");
    expect(screen.getByText("live")).toBeTruthy();
  });
});
