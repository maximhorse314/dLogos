/** @jest-environment node */
// The + is decided on the server: the viewer's role on the show against CATALYST_ADDERS.
const podcastRole = jest.fn();
jest.mock("@/lib/guard/roles", () => ({ podcastRole: (...a: unknown[]) => podcastRole(...a) }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("../AddCatalystButtonLazy", () => ({ AddCatalystButton: () => null }));

import { AddCatalystButton } from "../AddCatalystButtonLazy";
import { AddCatalystIfAllowed } from "../AddCatalystGate";

const viewer = { profileId: "p-hal", email: "hal@show.fm" };
const POD = "10000000-0000-4000-8000-000000000001";

describe("AddCatalystGate", () => {
  it.each(["admin", "manager", "host"])("streams the + for a %s", async (role) => {
    podcastRole.mockResolvedValueOnce(role);
    const out = await AddCatalystIfAllowed({ viewer, podcastId: POD });
    expect(out?.type).toBe(AddCatalystButton);
    expect(podcastRole).toHaveBeenLastCalledWith("db", { actor: { email: "hal@show.fm", profileId: "p-hal" }, podcastId: POD });
  });

  it("renders nothing for a fan, or when the role read fails", async () => {
    podcastRole.mockResolvedValueOnce(null);
    expect(await AddCatalystIfAllowed({ viewer, podcastId: POD })).toBeNull();
    podcastRole.mockRejectedValueOnce(new Error("db down"));
    expect(await AddCatalystIfAllowed({ viewer, podcastId: POD })).toBeNull();
  });
});
