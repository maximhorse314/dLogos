import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { CauseLedger, type CauseLedgerRow } from "../CauseLedger";

// jsdom 26 has no PointerEvent, so fireEvent builds a plain Event and drops pointerType.
// This stand-in lets a test say "this was a finger".
beforeAll(() => {
  if (typeof window.PointerEvent === "undefined") {
    class PointerEventStandIn extends MouseEvent {
      pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerType = init.pointerType ?? "mouse";
      }
    }
    Object.defineProperty(window, "PointerEvent", { configurable: true, writable: true, value: PointerEventStandIn });
  }
});

const rows: CauseLedgerRow[] = ["A", "B", "C"].map((n) => ({
  id: n,
  head: <span>{`Cause ${n}`}</span>,
  detail: <p>{`Detail ${n}`}</p>,
}));
const props = {
  label: "Where your pledge goes",
  footer: "Your pledge goes to the cause you pick.",
  pauseLabel: "Pause the list",
  playLabel: "Play the list",
  rows,
};
const heads = () => screen.getAllByRole("button", { name: /^Cause/ });
const openStates = () => heads().map((h) => h.getAttribute("aria-expanded"));
const fill = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-ledger-fill]")!;
const list = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-ledger-rows]")!;
const finishLine = (c: HTMLElement) => fireEvent.animationEnd(fill(c));

it("opens the first cause, and only the first", () => {
  render(<CauseLedger {...props} />);
  expect(openStates()).toEqual(["true", "false", "false"]);
});

it("opens the next cause when the line is full, and wraps after the last", () => {
  const { container } = render(<CauseLedger {...props} />);
  expect(fill(container).dataset.state).toBe("running");
  finishLine(container);
  expect(openStates()).toEqual(["false", "true", "false"]);
  finishLine(container);
  finishLine(container);
  expect(openStates()).toEqual(["true", "false", "false"]);
});

it("stops on a picked cause with its line full, until Play", () => {
  const { container } = render(<CauseLedger {...props} />);
  fireEvent.click(heads()[2]);
  expect(openStates()).toEqual(["false", "false", "true"]);
  expect(fill(container).dataset.state).toBe("full");
  finishLine(container);
  expect(openStates()[2]).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Play the list" }));
  expect(fill(container).dataset.state).toBe("running");
  finishLine(container);
  expect(openStates()).toEqual(["true", "false", "false"]);
});

it("holds while a mouse rests on the causes", () => {
  const { container } = render(<CauseLedger {...props} />);
  fireEvent.pointerEnter(list(container), { pointerType: "mouse" });
  expect(fill(container).dataset.state).toBe("held");
  fireEvent.pointerLeave(list(container), { pointerType: "mouse" });
  expect(fill(container).dataset.state).toBe("running");
});

it("ignores a finger passing over, holds while it presses, and lets go when a scroll cancels it", () => {
  const { container } = render(<CauseLedger {...props} />);
  fireEvent.pointerEnter(list(container), { pointerType: "touch" });
  expect(fill(container).dataset.state).toBe("running");
  fireEvent.pointerDown(list(container), { pointerType: "touch" });
  expect(fill(container).dataset.state).toBe("held");
  fireEvent.pointerCancel(list(container), { pointerType: "touch" });
  expect(fill(container).dataset.state).toBe("running");
  expect(openStates()[0]).toBe("true");
});

it("holds while keyboard focus is on a cause, without opening it", () => {
  const { container } = render(<CauseLedger {...props} />);
  act(() => heads()[1].focus());
  expect(fill(container).dataset.state).toBe("held");
  expect(openStates()[0]).toBe("true");
  act(() => heads()[1].blur());
  expect(fill(container).dataset.state).toBe("running");
});

it("Pause holds; Play plays even with the pointer and focus on the control", () => {
  const { container } = render(<CauseLedger {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Pause the list" }));
  expect(fill(container).dataset.state).toBe("held");
  const play = screen.getByRole("button", { name: "Play the list" });
  act(() => play.focus());
  fireEvent.pointerEnter(play, { pointerType: "mouse" });
  fireEvent.click(play);
  expect(fill(container).dataset.state).toBe("running");
  expect(screen.getByRole("button", { name: "Pause the list" })).toBeTruthy();
});

it("holds while the list is out of view", () => {
  let report: (entries: Array<{ isIntersecting: boolean }>) => void = () => {};
  const Original = window.IntersectionObserver;
  (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
    constructor(callback: typeof report) {
      report = callback;
    }
    observe() {}
    disconnect() {}
  };
  try {
    const { container } = render(<CauseLedger {...props} />);
    act(() => report([{ isIntersecting: false }]));
    expect(fill(container).dataset.state).toBe("held");
    act(() => report([{ isIntersecting: true }]));
    expect(fill(container).dataset.state).toBe("running");
  } finally {
    window.IntersectionObserver = Original;
  }
});

it("never moves under reduced motion", () => {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query.includes("reduce"),
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
  try {
    const { container } = render(<CauseLedger {...props} />);
    expect(fill(container).dataset.state).toBe("full");
    finishLine(container);
    expect(openStates()[0]).toBe("true");
    expect(screen.queryByRole("button", { name: /the list/ })).toBeNull();
  } finally {
    window.matchMedia = original;
  }
});

it("has no line, no pause and no buttons for one cause", () => {
  const { container } = render(<CauseLedger {...props} footer={null} rows={rows.slice(0, 1)} />);
  expect(container.querySelector("[data-ledger-fill]")).toBeNull();
  expect(screen.queryAllByRole("button")).toHaveLength(0);
  expect(screen.getByText("Detail A")).toBeTruthy();
});

it("renders still on the server", () => {
  const html = renderToString(<CauseLedger {...props} />);
  expect(html).toContain("data-state=\"idle\"");
  expect(html).not.toContain("data-state=\"running\"");
  expect(html).toContain("aria-expanded=\"true\"");
});
