// components/admin/hub/__tests__/liveTools.test.ts
//
// Phase 4: on a live page the Tools section opens the page's OWN modals. The
// host is what the page's pencil can really open, so the section must not offer
// a tool that would do nothing.
import { createLiveHubDataSource } from "@/components/admin/hub/data/live";
import { HUB_COPY } from "@/components/admin/hub/copy";
import type { HubEntity } from "@/components/admin/hub/types";

jest.mock("@/utils/auth", () => ({ getFEAccessToken: jest.fn(async () => "tok") }));

const PODCAST_ID = "23bc333e-295a-48d9-b873-0e3d5e882f95";
const PROFILE_ID = "803f38fc-96ed-40e4-bcb8-17326a90637f";
const NOMINATION: HubEntity = {
  kind: "nomination",
  key: `${PODCAST_ID}:${PROFILE_ID}`,
  name: "Michael Saylor on The Joe Rogan Experience",
  href: "https://dlogos.xyz/podcasts/jre/guests/michael-saylor",
  podcast: { id: PODCAST_ID, slug: "jre", name: "JRE", imageUrl: null },
  speaker: { id: PROFILE_ID, slug: "michael-saylor", name: "Michael Saylor", xHandle: "@saylor", imageUrl: null },
};

describe("live source tools", () => {
  it("without a host, lists the registry and announces (the /admin tab and the prototype)", () => {
    const announce = jest.fn();
    const caps = createLiveHubDataSource({ announce }).tools(NOMINATION);
    expect(caps.tools.map((t) => t.id)).toContain("toggle-pledges");
    caps.open("hosts");
    expect(announce).toHaveBeenCalledWith(HUB_COPY.tools.mockOpens("Manage hosts"));
  });

  it("with a host, lists only what the page can open and opens it for real", () => {
    const open = jest.fn(() => true);
    const announce = jest.fn();
    const caps = createLiveHubDataSource({ announce, tools: { available: ["hosts", "sponsors"], open } }).tools(NOMINATION);
    expect(caps.tools.map((t) => t.id)).toEqual(["hosts", "sponsors"]);
    caps.open("hosts");
    expect(open).toHaveBeenCalledWith("hosts");
    expect(announce).not.toHaveBeenCalled();
  });

  // The host answers false when its own gate has moved since the list was built
  // (a nominee resolved late, a modal unmounted). Silence there is a dead button.
  it("says so when the host refuses", () => {
    const announce = jest.fn();
    const caps = createLiveHubDataSource({ announce, tools: { available: ["hosts"], open: () => false } }).tools(NOMINATION);
    caps.open("hosts");
    expect(announce).toHaveBeenCalledWith(HUB_COPY.tools.unavailable("Manage hosts"));
  });
});
