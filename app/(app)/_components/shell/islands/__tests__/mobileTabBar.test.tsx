import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MobileTabBar, activeTab } from "../MobileTabBar";

let mockPath = "/explore";
let mockViewer: { status: string; viewer: unknown } = { status: "out", viewer: null };
jest.mock("next/navigation", () => ({ usePathname: () => mockPath, useRouter: () => ({ refresh: jest.fn() }) }));
jest.mock("@/app/_shared/islands/viewer/ViewerProvider", () => ({ useViewer: () => mockViewer }));
jest.mock("../liveUnread", () => ({ useLiveUnread: (initial: number) => initial }));
jest.mock("../SearchOverlayHost", () => ({ SearchOverlayHost: () => <div data-testid="search-sheet" /> }));

const signedIn = (unread = 0) => ({
  status: "in",
  viewer: { display: { profileHref: "/profiles/maya" }, supabaseUserId: "u1", unread },
});

describe("activeTab", () => {
  it("lights Discover on the feed and the dashboard, Notifications on the inbox", () => {
    expect(activeTab("/explore")).toBe("discover");
    expect(activeTab("/home")).toBe("discover");
    expect(activeTab("/spin")).toBe("nominate");
    expect(activeTab("/notifications")).toBe("notifications");
  });

  it("lights nothing on a page no tab owns, or before the path is known", () => {
    expect(activeTab("/")).toBeNull();
    expect(activeTab("/podcasts")).toBeNull();
    expect(activeTab("/profiles/maya")).toBeNull();
    expect(activeTab("/explorer")).toBeNull();
    expect(activeTab(null)).toBeNull();
  });
});

describe("MobileTabBar", () => {
  it("is Discover, Nominate, Search, Notifications; signed out, Notifications opens sign-in", () => {
    mockPath = "/explore";
    mockViewer = { status: "out", viewer: null };
    render(<MobileTabBar />);
    expect(screen.getByRole("link", { name: "Discover" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Nominate" })).toHaveAttribute("href", "/spin");
    expect(screen.getByRole("button", { name: "Search" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Profile" })).toBeNull();
  });

  it("Search opens the search sheet, lights its tab and keeps the bar over the sheet", async () => {
    mockPath = "/explore";
    mockViewer = signedIn();
    render(<MobileTabBar />);
    const search = screen.getByRole("button", { name: "Search" });
    fireEvent.click(search);
    expect(await screen.findByTestId("search-sheet")).toBeInTheDocument();
    expect(search).toHaveAttribute("aria-expanded", "true");
    const bar = screen.getByRole("navigation", { name: "Main" });
    expect(bar).toHaveAttribute("data-active", "search");
    expect(bar).toHaveAttribute("data-search-open");

    fireEvent.click(search);
    expect(screen.queryByTestId("search-sheet")).toBeNull();
    expect(bar).toHaveAttribute("data-active", "discover");
  });

  it("signed in, Notifications carries the unread count", () => {
    mockPath = "/notifications";
    mockViewer = signedIn(3);
    render(<MobileTabBar />);
    const inbox = screen.getByRole("link", { name: "3 unread Notifications" });
    expect(inbox).toHaveAttribute("href", "/notifications");
    expect(inbox).toHaveAttribute("aria-current", "page");
  });

  it("a page that passes its path (Spin) lights its tab without reading the router, in the dark tone", () => {
    mockPath = "/explore";
    mockViewer = { status: "out", viewer: null };
    render(<MobileTabBar tone="dark" pathname="/spin" />);
    expect(screen.getByRole("link", { name: "Nominate" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("navigation", { name: "Main" })).toHaveAttribute("data-tone", "dark");
  });

  it("an email-only sign-in has no inbox: Notifications asks for a full sign-in", () => {
    mockPath = "/explore";
    mockViewer = { status: "in", viewer: { display: { profileHref: "/profiles/maya" }, supabaseUserId: null, unread: 0 } };
    render(<MobileTabBar />);
    expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument();
  });
});
