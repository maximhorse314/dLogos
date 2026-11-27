/** @jest-environment node */
import type { SessionViewer } from "@/app/_shared/lib/viewer/session";

jest.mock("next/server", () => ({ connection: async () => undefined }));
const callService = jest.fn();
jest.mock("@/lib/services/callService", () => ({ callService: (...a: unknown[]) => callService(...a) }));
jest.mock("@/services/profiles", () => ({ getOwnProfile: "getOwnProfile" }));
const settingsGate = jest.fn();
jest.mock("../gate", () => ({ settingsGate: (...a: unknown[]) => settingsGate(...a) }));
jest.mock("../../_components/SettingsViews", () => ({ OwnerSettings: () => null, SettingsDeniedView: () => null, SettingsFailed: () => null }));

import { settingsViewerHoles } from "../viewerHoles";
import { OwnerSettings, SettingsDeniedView, SettingsFailed } from "../../_components/SettingsViews";

const GATE = { profile: { id: "p1", slug: "jane" }, slug: "jane", profileHref: "/profiles/jane" };
const viewer = (profileId: string | null) =>
  ({ identity: profileId ? { profile_id: profileId, email: `${profileId}@example.com` } : null, isAdmin: false, viewAsFan: false }) as unknown as SessionViewer;
const render = settingsViewerHoles(Promise.resolve({ slug: "jane" }));
type Node = { type: unknown; props: Record<string, unknown> };

beforeEach(() => {
  jest.clearAllMocks();
  settingsGate.mockResolvedValue(GATE);
  callService.mockResolvedValue({ data: { id: "p1", first_name: "Jane" } });
});

it("reads the gate and the owner's own profile at once, and answers the form", async () => {
  let gateStarted = false;
  settingsGate.mockImplementation(async () => {
    gateStarted = true;
    return GATE;
  });
  callService.mockImplementation(async () => {
    // The profile read starts before the gate (one wave).
    expect(gateStarted).toBe(false);
    return { data: { id: "p1", first_name: "Jane" } };
  });
  const node = (await render({ id: "settings" }, viewer("p1"))) as Node;
  expect(node.type).toBe(OwnerSettings);
  expect(node.props).toEqual({ slug: "jane", profileHref: "/profiles/jane", profile: { id: "p1", first_name: "Jane" } });
  expect(settingsGate).toHaveBeenCalledWith("jane");
  expect(callService).toHaveBeenCalledWith("getOwnProfile", { profileId: "p1" });
});

it("answers the denial to anyone else; a visitor with no session keeps the slot's default", async () => {
  const node = (await render({ id: "settings" }, viewer("p2"))) as Node;
  expect(node.type).toBe(SettingsDeniedView);
  expect(node.props).toEqual({ profileHref: "/profiles/jane" });
  callService.mockClear();
  expect(await render({ id: "settings" }, viewer(null))).toBeNull();
  expect(callService).not.toHaveBeenCalled();
  expect(settingsGate).toHaveBeenCalledTimes(1);
});

it("a failed profile read answers the card's failed state; another hole keeps its default", async () => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  callService.mockRejectedValueOnce(new Error("down"));
  expect(((await render({ id: "settings" }, viewer("p1"))) as Node).type).toBe(SettingsFailed);
  expect(await render({ id: "other" }, viewer("p1"))).toBeNull();
});

it("the gate's 404 and redirect pass through", async () => {
  const notFound = Object.assign(new Error("NEXT_HTTP_ERROR_FALLBACK;404"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  settingsGate.mockRejectedValueOnce(notFound);
  await expect(render({ id: "settings" }, viewer("p1"))).rejects.toBe(notFound);
});
