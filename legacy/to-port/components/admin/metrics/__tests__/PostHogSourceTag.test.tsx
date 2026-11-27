import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { PostHogSourceTag } from "../PostHogSourceTag";
import { POSTHOG_LINKS } from "../posthogLinks";

describe("PostHogSourceTag", () => {
  it("renders a 'via PostHog' link to the given href, opening safely in a new tab", () => {
    render(<PostHogSourceTag href={POSTHOG_LINKS.dashboard} label="Core counts" />);
    const link = screen.getByRole("link", { name: /via PostHog/i });
    expect(link).toHaveAttribute("href", POSTHOG_LINKS.dashboard);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
    expect(link).toHaveAttribute("title", "Core counts");
  });
});

describe("POSTHOG_LINKS", () => {
  it("points at PostHog project 136456 (dashboard + insights)", () => {
    expect(POSTHOG_LINKS.dashboard).toMatch(/posthog\.com\/project\/136456\/dashboard\/\d+/);
    Object.values(POSTHOG_LINKS.insights).forEach((url) => {
      expect(url).toMatch(/posthog\.com\/project\/136456\/insights\/\w+/);
    });
  });
});
