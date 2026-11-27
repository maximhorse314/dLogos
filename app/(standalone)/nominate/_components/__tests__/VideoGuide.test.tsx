import "@testing-library/jest-dom";
import React from "react";
import { render, screen, within } from "@testing-library/react";
import { CUE_SECONDS, VideoGuide } from "../islands/VideoGuide";

/**
 * The guide beside the video box: four prompts, the guest and show named when
 * the step has them, one prompt lit at a time while recording (following the
 * take's clock), and a still list under reduced motion.
 */

function mockReducedMotion(reduced: boolean) {
  window.matchMedia = jest.fn().mockImplementation((query: string) => ({
    matches: reduced && query.includes("reduce"),
    media: query,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  })) as unknown as typeof window.matchMedia;
}

const cues = () =>
  within(screen.getByRole("list"))
    .getAllByRole("listitem")
    .map((li) => li.getAttribute("data-cue"));

beforeEach(() => mockReducedMotion(false));

it("lists four prompts and names the guest and the show", () => {
  render(<VideoGuide live={false} seconds={0} guestName="Richard" showName="The Joe Rogan Experience" />);
  expect(screen.getByText("What makes a good video")).toBeInTheDocument();
  expect(screen.getAllByRole("listitem")).toHaveLength(4);
  expect(screen.getByText("Why Richard on The Joe Rogan Experience? Give your reason.")).toBeInTheDocument();
  expect(cues()).toEqual([null, null, null, null]);
});

it("falls back to plain words without names", () => {
  render(<VideoGuide live={false} seconds={0} />);
  expect(screen.getByText("Why this guest on this show? Give your reason.")).toBeInTheDocument();
});

it("pulses the prompt that names the pair while the pair is not known (Shape's static frame)", () => {
  render(<VideoGuide live={false} seconds={0} pending />);
  expect(screen.getAllByRole("listitem")).toHaveLength(4);
  expect(screen.queryByText("Why this guest on this show? Give your reason.")).toBeNull();
  expect(screen.getAllByRole("listitem")[1].querySelector("[aria-hidden='true']")).not.toBeNull();
  expect(screen.getByText("Say who you are, in one line.")).toBeInTheDocument();
});

it("lights one prompt at a time while recording, on the take's clock", () => {
  const { rerender } = render(<VideoGuide live seconds={0} />);
  expect(screen.getByText("Your cues")).toBeInTheDocument();
  expect(cues()).toEqual(["on", "off", "off", "off"]);
  rerender(<VideoGuide live seconds={CUE_SECONDS} />);
  expect(cues()).toEqual(["off", "on", "off", "off"]);
  rerender(<VideoGuide live seconds={CUE_SECONDS * 4 + 1} />);
  expect(cues()).toEqual(["on", "off", "off", "off"]);
  rerender(<VideoGuide live={false} seconds={CUE_SECONDS * 2} />);
  expect(cues()).toEqual([null, null, null, null]);
});

it("stays a still list under reduced motion, even while recording", () => {
  mockReducedMotion(true);
  render(<VideoGuide live seconds={CUE_SECONDS * 2} />);
  expect(cues()).toEqual([null, null, null, null]);
});

it("never announces the cue changes", () => {
  const { container } = render(<VideoGuide live seconds={0} />);
  expect(container.querySelector("[aria-live]")).toBeNull();
});
