/** @jest-environment node */
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({
  after: (task: () => unknown) => afterQueue.push(task),
}));
const callService = jest.fn(async (..._a: unknown[]): Promise<{ data: unknown }> => ({ data: [] }));
jest.mock("@/lib/services/callService", () => ({
  callService: (...a: unknown[]) => callService(...a),
}));
const ensureNominationFavorite = jest.fn();
jest.mock("@/services/favorites", () => ({
  get ensureNominationFavorite() {
    return ensureNominationFavorite;
  },
}));
const drawVoteShareImages = jest.fn(async (..._a: unknown[]) => undefined);
jest.mock("@/app/_shared/share/draws", () => ({
  drawVoteShareImages: (...a: unknown[]) => drawVoteShareImages(...a),
}));
const missingTaxonomyAfterVote = jest.fn();
jest.mock("@/services/seeding", () => ({
  get missingTaxonomyAfterVote() {
    return missingTaxonomyAfterVote;
  },
}));
const submitSeedingEnsure = jest.fn(async (..._a: unknown[]) => undefined);
const submitEffect = jest.fn(async (..._a: unknown[]) => undefined);
jest.mock("@/services/opsRunner", () => ({ submitSeedingEnsure: (...a: unknown[]) => submitSeedingEnsure(...a), submitEffect: (...a: unknown[]) => submitEffect(...a) }));
const reportError = jest.fn();
jest.mock("@/lib/errors", () => ({ reportError: (...a: unknown[]) => reportError(...a) }));

import { afterNewVote } from "../effects";

const pair = { podcastId: "pod-1", nomineeProfileId: "nom-1" };
const run = () => Promise.all(afterQueue.map((task) => task()));

beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
});

describe("afterNewVote", () => {
  it("sets off the favourite, the share images and the taxonomy, all after the response", async () => {
    callService.mockImplementation(async (fn: unknown) => ({ data: fn === missingTaxonomyAfterVote ? [{ scopes: ["podcast"] }] : undefined }));
    afterNewVote({ pair, signatureId: "sig-1", source: "fan", signerId: "fan-1", nomineeXHandle: "@ada" });
    expect(callService).not.toHaveBeenCalled();
    expect(drawVoteShareImages).not.toHaveBeenCalled();
    await run();
    expect(callService).toHaveBeenCalledWith(ensureNominationFavorite, { profileId: "fan-1", ...pair });
    expect(drawVoteShareImages).toHaveBeenCalledWith(pair);
    expect(callService).toHaveBeenCalledWith(missingTaxonomyAfterVote, { ...pair, xHandle: "@ada" });
    expect(submitSeedingEnsure).toHaveBeenCalledWith({ scopes: ["podcast"] });
    // The Slack notice and the in-app notifications: ops-runner's side-effect job, by signature id.
    expect(submitEffect).toHaveBeenCalledWith("vote.recorded", { signatureIds: ["sig-1"], source: "fan" });
  });

  it("favourites nothing without a signer, and no failure escapes", async () => {
    callService.mockRejectedValue(new Error("down"));
    drawVoteShareImages.mockRejectedValueOnce(new Error("down"));
    afterNewVote({ pair, signatureId: "sig-2", source: "catalyst", signerId: null, nomineeXHandle: null });
    await expect(run()).resolves.toBeDefined();
    expect(callService).not.toHaveBeenCalledWith(ensureNominationFavorite, expect.anything());
  });
});
