/** @jest-environment node */
// The hub gallery's facts actions: a hub caller only (the access token, never the cookie), ids in,
// the service's facts out; a failed read is a sentence, never internals.
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
let actor: { email: string; userId: string } | null = { email: "host@show.fm", userId: "u" };
jest.mock("@/services/admin/actor", () => ({ resolveActor: async () => actor }));
const podcastCardFacts = jest.fn();
const speakerMomentumFacts = jest.fn();
jest.mock("@/services/shareCards/boards", () => ({
  podcastCardFacts: (...a: unknown[]) => podcastCardFacts(...a),
  speakerCardFacts: jest.fn(),
  speakerMomentumFacts: (...a: unknown[]) => speakerMomentumFacts(...a),
}));
const nominationExtras = jest.fn();
jest.mock("@/services/shareCards/hubFacts", () => ({ nominationCardFacts: jest.fn(), nominationExtras: (...a: unknown[]) => nominationExtras(...a) }));

import { hubNominationExtrasAction, hubPodcastCardAction, hubSpeakerMomentumAction } from "../shareFactsActions";

const TOKEN = "t".repeat(40);
const ID = "30000000-0000-4000-8000-000000000003";
const ID2 = "30000000-0000-4000-8000-000000000004";
let ip = 0;
beforeEach(() => {
  jest.clearAllMocks();
  actor = { email: "host@show.fm", userId: "u" };
  requestHeaders = new Headers({ "x-forwarded-for": `60.0.0.${++ip}` });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

it("answers a hub caller with the service's facts", async () => {
  const card = { podcast: { name: "JRE", imageUrl: null }, nominationsCount: 3, votesTotal: 9, topGuests: [] };
  podcastCardFacts.mockResolvedValueOnce(card);
  expect(await hubPodcastCardAction(TOKEN, { id: ID, name: "JRE", image: null })).toEqual({ success: true, data: card, message: undefined, error: null });
  expect(podcastCardFacts).toHaveBeenCalledWith("db", { id: ID, name: "JRE", image: null });
});

it("refuses a caller without a verified token, and a pick that is not ids", async () => {
  actor = null;
  expect(await hubPodcastCardAction(TOKEN, { id: ID, name: "JRE", image: null })).toMatchObject({ success: false, error: "sign_in" });
  actor = { email: "host@show.fm", userId: "u" };
  expect(await hubPodcastCardAction(TOKEN, { id: "@jre", name: "JRE", image: null })).toMatchObject({ success: false, error: "invalid_input" });
  expect(await hubSpeakerMomentumAction(TOKEN, { id: ID, name: "A", image: null, windowDays: 9999 })).toMatchObject({ success: false, error: "invalid_input" });
  expect(podcastCardFacts).not.toHaveBeenCalled();
  expect(speakerMomentumFacts).not.toHaveBeenCalled();
});

it("a failed read is the gallery's sentence", async () => {
  nominationExtras.mockRejectedValueOnce(new Error("57014 statement timeout"));
  expect(await hubNominationExtrasAction(TOKEN, { podcastId: ID, nomineeProfileId: ID2 })).toEqual({
    success: false,
    data: null,
    error: "internal",
    message: "This page's card facts could not be read. Reload and try again.",
  });
  expect(nominationExtras).toHaveBeenCalledWith("db", { podcastId: ID, nomineeProfileId: ID2 });
});
