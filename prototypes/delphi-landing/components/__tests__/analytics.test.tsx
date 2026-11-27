import { fireEvent, render, screen } from "@testing-library/react";

import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureEvent } from "@/utils/analytics";
import {
  LandingTrackedLink,
  recordLandingNewsletterSubscribed,
  recordLandingView,
} from "../analytics";

jest.mock("@/utils/analytics", () => ({
  captureEvent: jest.fn(),
}));

const captureEventMock = jest.mocked(captureEvent);

describe("landing analytics", () => {
  beforeEach(() => {
    captureEventMock.mockClear();
  });

  it("records a CTA through the shared link chokepoint", () => {
    const onClick = jest.fn();
    render(
      <LandingTrackedLink
        href="/explore"
        trackingAction="start_nomination"
        trackingSurface="hero"
        trackingProperties={{ experiment: "gold" }}
        onClick={onClick}
      >
        Start a nomination
      </LandingTrackedLink>
    );

    fireEvent.click(screen.getByRole("link", { name: "Start a nomination" }));

    expect(captureEventMock).toHaveBeenCalledWith(ANALYTICS_EVENTS.landing.ctaClicked, {
      experiment: "gold",
      action: "start_nomination",
      surface: "hero",
      destination: "/explore",
    });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("records the landing experiment variants without inventing a page URL", () => {
    recordLandingView({ accent_variant: "gold", hero_variant: "vote" });

    expect(captureEventMock).toHaveBeenCalledWith(ANALYTICS_EVENTS.landing.viewed, {
      accent_variant: "gold",
      hero_variant: "vote",
    });
  });

  it("records newsletter success without including an email address", () => {
    recordLandingNewsletterSubscribed("already_subscribed");

    expect(captureEventMock).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.landing.newsletterSubscribed,
      {
        surface: "footer",
        outcome: "already_subscribed",
      }
    );
  });
});
