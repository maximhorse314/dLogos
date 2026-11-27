import React from "react";
import { render, screen } from "@testing-library/react";
import { V3DiveDeeper } from "../V3DiveDeeper";

// V3SectionHeader hides the subtitle when "stuck" (rect.top < 47px in jsdom all
// elements return top=0, so it defaults to stuck). Return a large top so the
// header renders in its normal (non-stuck) state and the subtitle is visible.
beforeEach(() => {
  jest.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    top: 200, bottom: 400, left: 0, right: 0, width: 0, height: 200, x: 0, y: 200,
    toJSON: () => ({}),
  } as DOMRect);
});
afterEach(() => jest.restoreAllMocks());

test("uses the title/subtitle overrides when provided", () => {
  // isAdmin: with zero links the component now hides entirely for non-admins
  // (see the admin-empty-state test below), so an admin view is needed to
  // exercise the title/subtitle override rendering here.
  render(<V3DiveDeeper podcastName="Acme" isAdmin titleOverride="Go Deeper" subtitleOverride="Custom sub" /> as any);
  expect(screen.getByText("Go Deeper")).toBeInTheDocument();
  expect(screen.getByText("Custom sub")).toBeInTheDocument();
});

test("falls back to the hardcoded heading when no override", () => {
  render(<V3DiveDeeper podcastName="Acme" isAdmin /> as any);
  expect(screen.getByText("Dive Deeper")).toBeInTheDocument();
  expect(screen.getByText(/Resources, community, and more from the Acme universe/)).toBeInTheDocument();
});

test("hides entirely for non-admins when there are no links", () => {
  const { container } = render(<V3DiveDeeper podcastName="Acme" /> as any);
  expect(container).toBeEmptyDOMElement();
});

test("shows an empty-state notice for admins when there are no links", () => {
  render(<V3DiveDeeper podcastName="Acme" isAdmin /> as any);
  expect(screen.getByText(/hidden from visitors/i)).toBeInTheDocument();
  expect(screen.getByText("No links added yet")).toBeInTheDocument();
});
