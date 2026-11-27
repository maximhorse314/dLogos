// The preview site wall: an island only non-production builds mount (the root layout checks
// `NEXT_PUBLIC_SITE_WALL`, inlined at build time), asking the server once per browser session.
import { render, waitFor } from "@testing-library/react";
import { isValidElement, type ReactElement, type ReactNode } from "react";

const siteWallAction = jest.fn();
jest.mock("../actions", () => ({ siteWallAction: () => siteWallAction() }));
jest.mock("@/app/_shared/primitives/RootDocument", () => ({ RootDocument: ({ children }: { children: ReactNode }) => children, ROOT_METADATA: {}, ROOT_VIEWPORT: {} }));
jest.mock("@/app/_shared/primitives/SavedShellPrefetch", () => ({ RootShellPrefetch: () => null }));

import { SITE_WALL_OPEN_KEY, SiteWall, siteWallNavigation } from "../SiteWall";

const ENV = process.env.NEXT_PUBLIC_SITE_WALL;
let leave: jest.SpyInstance;
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  process.env.NEXT_PUBLIC_SITE_WALL = "true";
  siteWallAction.mockReset();
  sessionStorage.clear();
  leave = jest.spyOn(siteWallNavigation, "leave").mockImplementation(() => {});
});
afterEach(() => {
  process.env.NEXT_PUBLIC_SITE_WALL = ENV;
  leave.mockRestore();
});

describe("SiteWall", () => {
  it("sends a visitor who needs the password to the gate, and keeps no open answer", async () => {
    siteWallAction.mockResolvedValue(true);
    render(<SiteWall />);
    await waitFor(() => expect(leave).toHaveBeenCalledWith("/password-login"));
    expect(sessionStorage.getItem(SITE_WALL_OPEN_KEY)).toBeNull();
  });

  it("asks once per session: an open answer is kept and the next page does not ask", async () => {
    siteWallAction.mockResolvedValue(false);
    const first = render(<SiteWall />);
    await waitFor(() => expect(sessionStorage.getItem(SITE_WALL_OPEN_KEY)).toBe("1"));
    first.unmount();
    render(<SiteWall />);
    await flush();
    expect(siteWallAction).toHaveBeenCalledTimes(1);
    expect(leave).not.toHaveBeenCalled();
  });

  it("shows no wall when the flag is off (the action answers false) or the call fails", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    siteWallAction.mockRejectedValue(new Error("down"));
    render(<SiteWall />);
    await flush();
    expect(leave).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(SITE_WALL_OPEN_KEY)).toBeNull();
    jest.restoreAllMocks();
  });

  it("renders nothing (no layout shift)", () => {
    siteWallAction.mockResolvedValue(false);
    expect(render(<SiteWall />).container.innerHTML).toBe("");
  });

  it("does nothing in a production build", async () => {
    process.env.NEXT_PUBLIC_SITE_WALL = "false";
    render(<SiteWall />);
    await flush();
    expect(siteWallAction).not.toHaveBeenCalled();
  });
});

describe("the root layout", () => {
  const mountsWall = (env: string) => {
    process.env.NEXT_PUBLIC_SITE_WALL = env;
    const { default: RootLayout } = jest.requireActual("@/app/layout") as { default: (p: { children: ReactNode }) => ReactElement };
    const tree = RootLayout({ children: null }) as ReactElement<{ children: ReactNode[] }>;
    return ([] as ReactNode[]).concat(tree.props.children).some((child) => isValidElement(child) && child.type === SiteWall);
  };

  it("mounts the wall only in a non-production build", () => {
    expect(mountsWall("true")).toBe(true);
    expect(mountsWall("false")).toBe(false);
  });
});
