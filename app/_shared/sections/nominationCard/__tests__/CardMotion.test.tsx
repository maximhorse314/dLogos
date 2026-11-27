/**
 * Card motion only on screen (testnet QA F1): one shared IntersectionObserver marks the scope's
 * cards `data-inview` as they come and go, and a swap's new cards are observed too.
 */
import { act, render } from "@testing-library/react";
import { CardMotion } from "../islands/CardMotion";

type Callback = (entries: Array<{ target: Element; isIntersecting: boolean }>) => void;
const observers: Array<{ callback: Callback; observed: Set<Element> }> = [];

beforeAll(() => {
  window.IntersectionObserver = jest.fn((callback: Callback) => {
    const o = { callback, observed: new Set<Element>() };
    observers.push(o);
    return { observe: (el: Element) => o.observed.add(el), unobserve: (el: Element) => o.observed.delete(el), disconnect: jest.fn() };
  }) as unknown as typeof IntersectionObserver;
});

const cards = (ids: string[]) => ids.map((id) => <article key={id} data-nomination-card="grid" id={id} />);

it("observes the scope's cards with one shared observer and marks those in view", () => {
  const { container } = render(<CardMotion>{cards(["a", "b"])}</CardMotion>);
  render(<CardMotion>{cards(["c"])}</CardMotion>);
  expect(observers).toHaveLength(1);
  const [io] = observers;
  expect(Array.from(io.observed).map((el) => el.id).sort()).toEqual(["a", "b", "c"]);
  const a = container.querySelector("#a")!;
  const b = container.querySelector("#b")!;
  act(() => io.callback([{ target: a, isIntersecting: true }, { target: b, isIntersecting: false }]));
  expect(a.hasAttribute("data-inview")).toBe(true);
  expect(b.hasAttribute("data-inview")).toBe(false);
  act(() => io.callback([{ target: a, isIntersecting: false }]));
  expect(a.hasAttribute("data-inview")).toBe(false);
  expect(container.firstElementChild?.getAttribute("data-card-motion")).toBe("");
  expect(container.firstElementChild?.className).toBe("contents");
});

it("observes a swap's new cards and lets the old ones go", () => {
  const [io] = observers;
  io.observed.clear();
  const { rerender } = render(<CardMotion>{cards(["x"])}</CardMotion>);
  rerender(<CardMotion>{cards(["y", "z"])}</CardMotion>);
  expect(Array.from(io.observed).map((el) => el.id).sort()).toEqual(["y", "z"]);
});
