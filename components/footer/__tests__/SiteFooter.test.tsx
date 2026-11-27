import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureEvent } from "@/utils/analytics";
import { SiteFooter } from "../SiteFooter";
import type { FooterNomination } from "../footerLogic";

jest.mock("@/utils/analytics", () => ({
  captureEvent: jest.fn(),
}));

const captureEventMock = jest.mocked(captureEvent);
const originalFetch = global.fetch;

const NOMS: FooterNomination[] = [
  {
    key: "modern-wisdom:bryan",
    name: "Bryan Johnson",
    showName: "Modern Wisdom",
    href: "/podcasts/modern-wisdom/guests/bryan-johnson",
    faceUrl: null,
    artUrl: null,
    votes: 20,
  },
  {
    key: "jre:saylor",
    name: "Michael Saylor",
    showName: "The Joe Rogan Experience",
    href: "/podcasts/jre/guests/michael-saylor",
    faceUrl: null,
    artUrl: null,
    votes: 1031,
  },
];

describe("SiteFooter", () => {
  beforeEach(() => {
    localStorage.clear();
    captureEventMock.mockClear();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it("lists Terms and Privacy once, in the bottom bar, under the PBC", () => {
    render(<SiteFooter nominations={[]} />);
    expect(screen.getAllByRole("link", { name: "Terms" })).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: "Privacy" })).toHaveLength(1);
    expect(screen.queryByRole("link", { name: /terms of/i })).toBeNull();
    expect(screen.getByText(/dLogos, PBC\. All rights reserved\./)).toBeInTheDocument();
  });

  it("links the six socials, and not Telegram", () => {
    render(<SiteFooter nominations={[]} />);
    const hrefs = ["X", "YouTube", "TikTok", "Instagram", "LinkedIn", "Discord"].map((n) =>
      screen.getByRole("link", { name: `dLogos on ${n}` }).getAttribute("href"),
    );
    expect(hrefs.slice(0, 5)).toEqual([
      "https://x.com/dlogosxyz",
      "https://www.youtube.com/@artofdialogos",
      "https://www.tiktok.com/@artofdialogos",
      "https://www.instagram.com/dlogosxyz",
      "https://www.linkedin.com/company/dlogos",
    ]);
    expect(screen.queryByRole("link", { name: /telegram/i })).toBeNull();
    expect(document.querySelector("a[href*=\"t.me\"]")).toBeNull();
  });

  it("closes on the statement, with a way back to the top", () => {
    render(<SiteFooter nominations={NOMS} />);
    expect(screen.getByRole("heading", { name: /^The best conversations haven't happened yet ?\.$/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to top" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Explore nominations" })).toHaveAttribute("href", "/explore");
  });

  it("puts the wordmark at the center of the constellation", () => {
    const { container } = render(<SiteFooter nominations={NOMS} />);
    // CSS modules resolve to their own key names under jest.
    expect(container.querySelector(".coreMark")?.textContent).toBe("dLogos");
  });

  it("runs every nomination along the strip, each chip a link, loop copies out of the tab order", () => {
    render(<SiteFooter nominations={NOMS} />);
    const strip = screen.getByRole("region", { name: "Open nominations" });
    const reachable = within(strip)
      .getAllByRole("link")
      .filter((a) => a.getAttribute("tabindex") !== "-1");
    // Each nomination once in the tab order; the rest only feed the loop.
    expect(reachable.map((a) => a.getAttribute("href"))).toEqual(NOMS.map((n) => n.href));
    expect(strip.querySelectorAll("a").length).toBeGreaterThanOrEqual(16);
  });

  it("drops the strip when nothing is pinned", () => {
    render(<SiteFooter nominations={[]} />);
    expect(screen.queryByRole("region", { name: "Open nominations" })).toBeNull();
  });

  it("captures the newsletter success only after the subscribe endpoint accepts it", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      json: async () => ({
        success: true,
        data: { message: "Successfully subscribed to Art of Dialogos!" },
      }),
    });
    global.fetch = fetchMock;

    render(<SiteFooter nominations={[]} />);
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "reader@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Subscribe" }));

    await waitFor(() => {
      expect(captureEventMock).toHaveBeenCalledWith(ANALYTICS_EVENTS.landing.newsletterSubscribed, {
        surface: "footer",
        outcome: "subscribed",
      });
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/v2/newsletter/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "reader@example.com" }),
    });
    expect(screen.getByRole("status")).toHaveTextContent("You're subscribed.");
  });

  it("does not record a subscription the endpoint refused", async () => {
    global.fetch = jest.fn().mockResolvedValue({ json: async () => ({ success: false, error: "x" }) });
    render(<SiteFooter nominations={[]} />);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "a@b.co" } });
    fireEvent.click(screen.getByRole("button", { name: "Subscribe" }));
    await screen.findByRole("alert");
    expect(captureEventMock).not.toHaveBeenCalledWith(ANALYTICS_EVENTS.landing.newsletterSubscribed, expect.anything());
  });
});
