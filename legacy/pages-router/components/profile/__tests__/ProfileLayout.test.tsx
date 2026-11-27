import "@testing-library/jest-dom";
import React from "react";
import { render } from "@testing-library/react";

// ProfileLayout's only external dependencies — stub them so the test focuses on
// the routing/remount behavior of the profile view.
jest.mock("next/router", () => ({ useRouter: () => ({ query: {} }) }));
jest.mock("@/hooks/useAuthState", () => ({ useAuthState: () => ({ userInfo: null }) }));
jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));
const mockIsFan = jest.fn(() => false);
const mockIsKOL = jest.fn(() => true);
jest.mock("@/utils/utils", () => ({
  isFanProfile: () => mockIsFan(),
  isKOLProfile: () => mockIsKOL(),
}));
// The delphi footer pulls the whole landing Footer tree in; this test is about
// which view renders and when it remounts, so it stands in for it.
jest.mock("../DelphiProfileFooter", () => ({
  DelphiProfileFooter: () => {
    const ReactLib = require("react");
    return ReactLib.createElement("footer", { "data-testid": "delphi-footer" });
  },
}));

// Track how many times the speaker view actually mounts. A mount-only effect
// (deps []) fires once per real mount, so a reused instance keeps it at 1 while
// a remount bumps it.
const mockKolMount = jest.fn();
jest.mock("../KOLProfileView", () => ({
  KOLProfileView: ({ profile }: { profile: { x_handle: string } }) => {
    const ReactLib = require("react");
    ReactLib.useEffect(() => {
      mockKolMount(profile.x_handle);
    }, []);
    return ReactLib.createElement(
      "div",
      { "data-testid": "kol-view", "data-handle": profile.x_handle },
      profile.x_handle,
    );
  },
}));
jest.mock("../FanProfileView", () => {
  const ReactLib = require("react");
  return { FanProfileView: () => ReactLib.createElement("div", { "data-testid": "fan-view" }) };
});

import { ProfileLayout } from "../ProfileLayout";

describe("ProfileLayout speaker routing", () => {
  beforeEach(() => {
    mockKolMount.mockReset();
    mockIsFan.mockReturnValue(false);
    mockIsKOL.mockReturnValue(true);
  });

  it("remounts the speaker view when navigating to a different speaker (resets stale leaderboard state)", () => {
    const saylor = { id: "p-saylor", x_handle: "saylor", username: "saylor", node_type: "kol" } as any;
    const joerogan = { id: "p-joerogan", x_handle: "joerogan", username: "joerogan", node_type: "kol" } as any;

    const { rerender, getByTestId } = render(<ProfileLayout profile={saylor} />);
    expect(getByTestId("kol-view")).toHaveAttribute("data-handle", "saylor");
    expect(mockKolMount).toHaveBeenCalledTimes(1);

    // Simulate a client-side route change to a different speaker. The
    // /profiles/[username] page reuses the same React instance across these
    // navigations, so the view must be keyed on profile identity to remount and
    // drop stale per-speaker state (pagination page, search term, accumulated
    // leaderboard rows) — otherwise the leaderboard shows the wrong/empty list.
    rerender(<ProfileLayout profile={joerogan} />);
    expect(getByTestId("kol-view")).toHaveAttribute("data-handle", "joerogan");
    expect(mockKolMount).toHaveBeenCalledTimes(2);
  });
});

describe("ProfileLayout footer", () => {
  beforeEach(() => {
    mockIsFan.mockReturnValue(false);
    mockIsKOL.mockReturnValue(true);
  });

  // AppLayout suppresses its own footer for the whole
  // /profiles/[username] route, and that gate cannot tell the two views apart.
  // So if the footer ever moves inside one of them, the other silently ends up
  // with no footer at all.
  it("mounts the delphi footer for the speaker view", () => {
    const { getByTestId } = render(
      <ProfileLayout profile={{ id: "p1", username: "saylor", node_type: "kol" } as any} />,
    );
    expect(getByTestId("kol-view")).toBeInTheDocument();
    expect(getByTestId("delphi-footer")).toBeInTheDocument();
  });

  it("mounts the delphi footer for the fan view too", () => {
    mockIsFan.mockReturnValue(true);
    mockIsKOL.mockReturnValue(false);
    const { getByTestId } = render(
      <ProfileLayout profile={{ id: "p2", username: "ankit", node_type: "fan" } as any} />,
    );
    expect(getByTestId("fan-view")).toBeInTheDocument();
    expect(getByTestId("delphi-footer")).toBeInTheDocument();
  });
});
