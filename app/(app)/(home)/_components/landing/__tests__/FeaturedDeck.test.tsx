import { fireEvent, render, screen } from "@testing-library/react";
import { FeaturedDeck } from "../islands/FeaturedDeck";

const slides = ["a", "b", "c"].map((key) => ({ key, label: `Slide ${key}`, content: <p>{key}</p> }));

function swipe(el: Element, dx: number) {
  fireEvent.touchStart(el, { touches: [{ clientX: 200, clientY: 100 }] });
  fireEvent.touchEnd(el, { changedTouches: [{ clientX: 200 + dx, clientY: 100 }] });
}

const active = () => screen.getAllByRole("tab").findIndex((t) => t.getAttribute("aria-selected") === "true");

describe("FeaturedDeck", () => {
  it("swipes between slides, wrapping at both ends", () => {
    render(<FeaturedDeck slides={slides} revealClass="" />);
    const deck = screen.getByText("a").closest("article")!.parentElement!;
    expect(active()).toBe(0);
    swipe(deck, -120);
    expect(active()).toBe(1);
    swipe(deck, 120);
    swipe(deck, 120);
    expect(active()).toBe(2);
  });
});
