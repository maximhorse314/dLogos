// components/admin/hub/__tests__/AdminHubMount.test.tsx
import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { AdminHubMount } from "@/components/admin/hub/AdminHubMount";
import type { HubEntity } from "@/components/admin/hub/types";
// The hub modal is a `next/dynamic` boundary. Loading its module with the test file (outside any test
// timeout) lets that import resolve at once; otherwise a cold cache spends the test's 5 s transforming
// the whole hub tree.
import "@/components/admin/hub/AdminHubModal";

let query: Record<string, string> = {};
jest.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(query) }));
const replaceState = jest.spyOn(window.history, "replaceState");
const lastUrl = () => replaceState.mock.calls[replaceState.mock.calls.length - 1]?.[2];
jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));
jest.mock("@/utils/auth", () => ({ getFEAccessToken: jest.fn(async () => "tok") }));

const ENTITY: HubEntity = {
  kind: "podcast",
  key: "23bc333e-295a-48d9-b873-0e3d5e882f95",
  name: "The Joe Rogan Experience",
  href: "https://dlogos.xyz/podcasts/jre",
  podcast: { id: "23bc333e-295a-48d9-b873-0e3d5e882f95", slug: "jre", name: "The Joe Rogan Experience", imageUrl: null },
};

function mount(ui: React.ReactElement) {
  return render(<>{ui}</>);
}

describe("AdminHubMount", () => {
  beforeEach(() => {
    replaceState.mockClear();
    window.history.pushState(null, "", "/podcasts/x");
    query = {};
    global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true, data: {} }) })) as unknown as typeof fetch;
  });

  it("renders the one hub button and opens it through the URL", () => {
    mount(<AdminHubMount entity={ENTITY} />);
    const btn = screen.getByRole("button", { name: /Admin/i });
    expect(btn).toHaveAttribute("data-admin-hub-button");
    fireEvent.click(btn);
    expect(lastUrl()).toBe("/podcasts/x?hub=overview");
  });

  // A null entity is a page that could not identify itself. Rendering the button
  // anyway gives an admin a control whose every read 400s.
  it("renders nothing without an entity", () => {
    const { container } = mount(<AdminHubMount entity={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  // "seed"/"manage" are Hub-native now (SeedSection/ManageSection) and no longer
  // routed through a tool host — this exercises a tool that still is.
  it("closes the hub before the page's own modal opens, so the tool is not behind it", async () => {
    const open = jest.fn(() => true);
    query = { hub: "tools" };
    await act(async () => {
      mount(<AdminHubMount entity={ENTITY} toolHost={{ available: ["add-csv"], open }} />);
    });
    await screen.findByRole("button", { name: /Add voters from CSV/ });
    expect(screen.queryByRole("button", { name: /Add voters from a post/ })).toBeNull(); // not in `available`
    fireEvent.click(screen.getByRole("button", { name: /Add voters from CSV/ }));
    expect(open).toHaveBeenCalledWith("add-csv");
    expect(lastUrl()).toBe("/podcasts/x");
  });
});
