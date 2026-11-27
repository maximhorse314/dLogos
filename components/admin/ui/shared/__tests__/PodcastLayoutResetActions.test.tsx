import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { PodcastLayoutResetActions } from "../PodcastLayoutReview";
import type { PodcastLayoutItem } from "../PodcastLayoutReview";

const makeItem = (overrides?: Partial<PodcastLayoutItem["sections"][number]>[]): PodcastLayoutItem => ({
  hidden: false,
  sections: [
    { id: "guest_suggestions", visible: true, order: 2, title: "My Guests" },
    { id: "topics_questions", visible: false, order: 0 },
    { id: "spotlight", visible: true, order: 1 },
  ],
  hero: {},
  pledge_enabled: false,
  boost_enabled: false,
});

test("renders three reset buttons", () => {
  render(
    <PodcastLayoutResetActions
      items={[makeItem()]}
      onChange={jest.fn()}
    />,
  );
  expect(screen.getByRole("button", { name: /reset order/i })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /reset visibility/i })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /reset titles/i })).toBeInTheDocument();
});

test("Reset order calls onChange with sections rebased to manifest order", () => {
  const onChange = jest.fn();
  const item = makeItem();
  render(
    <PodcastLayoutResetActions items={[item]} onChange={onChange} />,
  );
  fireEvent.click(screen.getByRole("button", { name: /reset order/i }));
  expect(onChange).toHaveBeenCalledTimes(1);
  const [result] = onChange.mock.calls[0] as [PodcastLayoutItem[]];
  expect(result).toHaveLength(1);
  // After reset order, sections are in manifest order: the play modules (Kairon, Spin), then the board
  expect(result[0].sections.slice(0, 4).map((s) => s.id)).toEqual(["activity_chiron", "spin", "guest_suggestions", "swipe"]);
  // Orders should be re-based to 0..n
  result[0].sections.forEach((s, i) => expect(s.order).toBe(i));
  // Title override should be preserved on reset order
  const gs = result[0].sections.find((s) => s.id === "guest_suggestions");
  expect(gs?.title).toBe("My Guests");
});

test("Reset visibility calls onChange; sections revert to their real DEFAULT_V3_SECTIONS default (not all true)", () => {
  const onChange = jest.fn();
  const item = makeItem();
  render(
    <PodcastLayoutResetActions items={[item]} onChange={onChange} />,
  );
  fireEvent.click(screen.getByRole("button", { name: /reset visibility/i }));
  expect(onChange).toHaveBeenCalledTimes(1);
  const [result] = onChange.mock.calls[0] as [PodcastLayoutItem[]];
  const visibleById = Object.fromEntries(result[0].sections.map((s) => [s.id, s.visible]));
  // Matches lib/podcast/defaults.ts's DEFAULT_V3_SECTIONS — the same defaults the
  // live page falls back to when page_config is empty. Only guest_suggestions and
  // latest_episodes are on by default; the rest (incl. topics_questions/spotlight
  // here) are admin opt-in.
  expect(visibleById.guest_suggestions).toBe(true);
  expect(visibleById.topics_questions).toBe(false);
  expect(visibleById.spotlight).toBe(false);
});

test("Reset titles calls onChange; title/subtitle overrides are stripped", () => {
  const onChange = jest.fn();
  const item = makeItem();
  render(
    <PodcastLayoutResetActions items={[item]} onChange={onChange} />,
  );
  fireEvent.click(screen.getByRole("button", { name: /reset titles/i }));
  expect(onChange).toHaveBeenCalledTimes(1);
  const [result] = onChange.mock.calls[0] as [PodcastLayoutItem[]];
  result[0].sections.forEach((s) => {
    expect(s.title).toBeUndefined();
    expect(s.subtitle).toBeUndefined();
  });
});

test("returns null when items is empty", () => {
  const { container } = render(
    <PodcastLayoutResetActions items={[]} onChange={jest.fn()} />,
  );
  expect(container.firstChild).toBeNull();
});
