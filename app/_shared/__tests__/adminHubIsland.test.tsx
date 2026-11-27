import React from "react";
import { renderToString } from "react-dom/server";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

const authState = { userSignedIn: false, userInfo: null as { email: string } | null };
jest.mock("@/hooks/useAuthState", () => ({ useAuthState: () => authState }));
const getToken = jest.fn(async () => "tok");
jest.mock("@/utils/auth", () => ({ getFEAccessToken: () => getToken() }));
const access = jest.fn();
jest.mock("@/app/_shared/admin/hubActions", () => ({ hubAccessAction: (...args: unknown[]) => access(...args) }));
jest.mock("@/app/_shared/islands/AdminHubHost", () => ({ AdminHubHost: () => <div data-testid="hub-host" /> }));

import { AdminHub } from "@/app/_shared/islands/AdminHub";
import { setViewAsFan } from "@/lib/admin/viewAsFan";
import type { HubEntity } from "@/components/admin/hub/types";

const PODCAST = "10000000-0000-4000-8000-000000000001";
const entity: HubEntity = {
  kind: "podcast",
  key: PODCAST,
  name: "The Show",
  href: "https://dlogos.xyz/podcasts/the-show",
  podcast: { id: PODCAST, slug: "the-show", name: "The Show", imageUrl: null },
};

function answer(viewer: unknown, { success = true } = {}) {
  access.mockResolvedValue(success ? { success, data: { viewer } } : { success, error: "authentication_required" });
}

// The island remembers one good answer per (viewer, page) for the page load, so
// each test signs in as someone new.
let n = 0;
function signIn(domain = "example.com") {
  authState.userSignedIn = true;
  authState.userInfo = { email: `user${++n}@${domain}` };
}

const hubButton = () => screen.queryByRole("button", { name: "Admin Hub" });

beforeEach(() => {
  access.mockReset();
  getToken.mockImplementation(async () => "tok");
  authState.userSignedIn = false;
  authState.userInfo = null;
});

afterEach(() => {
  act(() => setViewAsFan(false));
});

describe("AdminHub island", () => {
  it("renders nothing and asks nothing when signed out", () => {
    const { container } = render(<AdminHub entity={entity} />);
    expect(container).toBeEmptyDOMElement();
    expect(access).not.toHaveBeenCalled();
  });

  it("puts nothing in the server HTML or the first client render, even for an admin", async () => {
    signIn("dlogos.xyz");
    answer("admin");
    expect(renderToString(<AdminHub entity={entity} />)).toBe("");
    const { container } = render(<AdminHub entity={entity} />);
    expect(container).toBeEmptyDOMElement();
    // (Then the answer arrives, as the other tests show.)
    expect(await screen.findByRole("button", { name: "Admin Hub" })).toBeInTheDocument();
  });

  it("shows the button once the server says this viewer manages the podcast", async () => {
    signIn();
    answer("manager");
    render(<AdminHub entity={entity} />);
    expect(await screen.findByRole("button", { name: "Admin Hub" })).toBeInTheDocument();
    expect(access).toHaveBeenCalledWith("tok", { kind: "podcast", podcastId: PODCAST, profileId: undefined });
  });

  it("shows the button for an admin", async () => {
    signIn("dlogos.xyz");
    answer("admin");
    render(<AdminHub entity={entity} />);
    expect(await screen.findByRole("button", { name: "Admin Hub" })).toBeInTheDocument();
  });

  it("shows nothing for a signed-in reader without access", async () => {
    signIn();
    answer(null);
    const { container } = render(<AdminHub entity={entity} />);
    await waitFor(() => expect(access).toHaveBeenCalled());
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
  });

  it("shows nothing when the stored session is gone (no token), and sends nothing", async () => {
    signIn("dlogos.xyz");
    getToken.mockImplementation(async () => {
      throw new Error("Authentication required: No valid session found");
    });
    const { container } = render(<AdminHub entity={entity} />);
    await waitFor(() => expect(getToken).toHaveBeenCalled());
    await act(async () => {});
    expect(access).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it("shows nothing when the session has expired (the action answers authentication_required)", async () => {
    signIn("dlogos.xyz");
    answer(null, { success: false });
    const { container } = render(<AdminHub entity={entity} />);
    await waitFor(() => expect(access).toHaveBeenCalled());
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
  });

  it("shows nothing for an answer that is not admin or manager", async () => {
    signIn();
    answer("owner");
    const { container } = render(<AdminHub entity={entity} />);
    await waitFor(() => expect(access).toHaveBeenCalled());
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
  });

  it("asks nothing and shows nothing while viewing as a fan, and comes back as a button", async () => {
    signIn("dlogos.xyz");
    answer("admin");
    act(() => setViewAsFan(true));
    const { container } = render(<AdminHub entity={entity} />);
    await act(async () => {});
    expect(access).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();

    act(() => setViewAsFan(false));
    expect(await screen.findByRole("button", { name: "Admin Hub" })).toBeInTheDocument();
  });

  it("drops a loaded hub when fan view turns on, so leaving it shows the button, not the hub", async () => {
    signIn("dlogos.xyz");
    answer("admin");
    render(<AdminHub entity={entity} />);
    fireEvent.click(await screen.findByRole("button", { name: "Admin Hub" }));
    expect(await screen.findByTestId("hub-host")).toBeInTheDocument();

    act(() => setViewAsFan(true));
    expect(screen.queryByTestId("hub-host")).toBeNull();
    expect(hubButton()).toBeNull();

    act(() => setViewAsFan(false));
    expect(await screen.findByRole("button", { name: "Admin Hub" })).toBeInTheDocument();
    expect(screen.queryByTestId("hub-host")).toBeNull();
  });
});
