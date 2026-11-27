import { runProfileXHandleSet, type ProfileXHandleSetDeps } from "../services/effects/profileXHandleSet";
import type { XEnrichDeps } from "@/services/profiles";

const P = "00000000-0000-4000-8000-0000000000aa";

function deps(send: boolean) {
  const seen: XEnrichDeps[] = [];
  const lookUp = jest.fn(async () => null);
  const d: ProfileXHandleSetDeps = {
    externalSends: async () => send,
    enrich: async (_id, x) => {
      seen.push(x);
      return x.lookUp ? { status: "updated", followers: 12, nodeType: "fan" } : { status: "skipped" };
    },
    x: { lookUp, storePhoto: async (u) => u },
  };
  return { d, seen };
}

it("external sends on: X is asked", async () => {
  const { d, seen } = deps(true);
  expect(await runProfileXHandleSet({ profileId: P }, d)).toEqual({ result: { profileId: P, status: "updated", followers: 12, nodeType: "fan" } });
  expect(seen[0].lookUp).not.toBeNull();
});

it("external sends off: no X lookup, recorded as skipped", async () => {
  const { d, seen } = deps(false);
  expect(await runProfileXHandleSet({ profileId: P }, d)).toEqual({ result: { profileId: P, status: "skipped" } });
  expect(seen[0].lookUp).toBeNull();
});
