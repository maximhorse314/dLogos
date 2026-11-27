/**
 * THE ROTATING TITLE (2026-10-07, item 19). Pairs rotate as a pair every 5s. The first pair
 * is what the server renders and hydration never changes it (g116); reduced motion holds
 * it. The h1's accessible name is fixed, so a screen reader hears one heading, not five.
 */
import { act, render, screen } from "@testing-library/react";
import { PledgeTitle } from "../islands/PledgeTitle";

const pairs = [
  { title: "Pledge now. Pay only if the episode is published.", subtext: "Your card is saved, not charged." },
  { title: "Put real money behind this conversation.", subtext: "Nothing is charged until it is published." },
];

function setReducedMotion(reduce: boolean) {
  window.matchMedia = jest.fn().mockImplementation((query: string) => ({
    matches: reduce && query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  }));
}

beforeEach(() => {
  jest.useFakeTimers();
  setReducedMotion(false);
});
afterEach(() => jest.useRealTimers());

it("renders the first pair under a fixed heading name", () => {
  render(<PledgeTitle pairs={pairs} />);
  const heading = screen.getByRole("heading", { level: 1 });
  expect(heading).toHaveAttribute("aria-label", "Make a pledge");
  expect(heading).toHaveTextContent(pairs[0].title);
  expect(screen.getByText(pairs[0].subtext)).toBeInTheDocument();
});

it("advances to the next pair after 5 seconds, and wraps", () => {
  render(<PledgeTitle pairs={pairs} />);
  act(() => jest.advanceTimersByTime(4_999));
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(pairs[0].title);
  act(() => jest.advanceTimersByTime(1));
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(pairs[1].title);
  expect(screen.getByText(pairs[1].subtext)).toBeInTheDocument();
  act(() => jest.advanceTimersByTime(5_000));
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(pairs[0].title);
});

it("holds the first pair on reduced motion", () => {
  setReducedMotion(true);
  render(<PledgeTitle pairs={pairs} />);
  act(() => jest.advanceTimersByTime(20_000));
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(pairs[0].title);
});

it("does not rotate a single pair", () => {
  render(<PledgeTitle pairs={pairs.slice(0, 1)} />);
  act(() => jest.advanceTimersByTime(20_000));
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(pairs[0].title);
});
