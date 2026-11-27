/** @jest-environment node */
import type { ServerIdentity } from "@/utils/serverIdentity";

jest.mock("@/lib/services/callService", () => ({ callService: jest.fn() }));
jest.mock("@/services/notifications", () => ({ countUnread: jest.fn() }));
jest.mock("@/services/profiles", () => ({ getViewerAccount: jest.fn() }));

import { viewerDisplay, type ViewerProfile } from "../reads";

const identity = { profile_id: "p-1", email: "fan@example.com" } as unknown as ServerIdentity;
const profile = (over: Partial<ViewerProfile>) => ({ first_name: "Maya", last_name: "Chen", ...over }) as ViewerProfile;

describe("viewerDisplay profileHref", () => {
  it("links the viewer's own page by their profile slug, never their username (CLAUDE.md rule 17)", () => {
    expect(viewerDisplay(profile({ slug: "maya-chen-7f2", username: "mayac" }), identity).profileHref).toBe("/profiles/maya-chen-7f2");
  });

  it("has a page to link to without a username: the slug is enough", () => {
    expect(viewerDisplay(profile({ slug: "demo-fan", username: null }), identity).profileHref).toBe("/profiles/demo-fan");
  });

  it("is /profiles (no page) only when there is no profile row", () => {
    expect(viewerDisplay(null, identity).profileHref).toBe("/profiles");
  });
});
