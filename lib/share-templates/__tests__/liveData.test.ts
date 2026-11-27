// The hub gallery's live loaders: each asks its facts action with the admin's token, and a refused
// or failed read answers the empty shape (the families are then withheld, never drawn hollow).
jest.mock("@/utils/auth", () => ({ getFEAccessToken: async () => "tok" }));
const actions = {
  hubPodcastCardAction: jest.fn(),
  hubSpeakerCardAction: jest.fn(),
  hubSpeakerMomentumAction: jest.fn(),
  hubNominationCardAction: jest.fn(),
  hubNominationExtrasAction: jest.fn(),
};
jest.mock("@/app/_shared/admin/shareFactsActions", () => ({
  hubPodcastCardAction: (...a: unknown[]) => actions.hubPodcastCardAction(...a),
  hubSpeakerCardAction: (...a: unknown[]) => actions.hubSpeakerCardAction(...a),
  hubSpeakerMomentumAction: (...a: unknown[]) => actions.hubSpeakerMomentumAction(...a),
  hubNominationCardAction: (...a: unknown[]) => actions.hubNominationCardAction(...a),
  hubNominationExtrasAction: (...a: unknown[]) => actions.hubNominationExtrasAction(...a),
}));

import { EMPTY_EXTRAS, loadNominationCard, loadNominationExtras, loadPodcastCard, loadSpeakerMomentum } from "../data/liveData";

const NOM = { podcastId: "p", podcastName: "JRE", podcastImage: null, nomineeProfileId: "n", guestName: "Ada", guestImage: null };

beforeEach(() => jest.clearAllMocks());

it("passes the admin's token and the pick, and returns the server's facts", async () => {
  const card = { podcast: { name: "JRE", imageUrl: null }, nominationsCount: 2, votesTotal: 5, topGuests: [] };
  actions.hubPodcastCardAction.mockResolvedValueOnce({ success: true, data: card, error: null });
  expect(await loadPodcastCard({ id: "p", name: "JRE", image: null })).toBe(card);
  expect(actions.hubPodcastCardAction).toHaveBeenCalledWith("tok", { id: "p", name: "JRE", image: null });
});

it("answers the empty shapes on a refusal or a thrown call", async () => {
  actions.hubNominationCardAction.mockResolvedValueOnce({ success: false, data: null, error: "forbidden", message: "x" });
  expect(await loadNominationCard(NOM)).toEqual({ guest: { name: "Ada", imageUrl: null }, podcast: { name: "JRE", imageUrl: null }, votes: null, recentVoters: [] });
  actions.hubNominationExtrasAction.mockRejectedValueOnce(new Error("offline"));
  expect(await loadNominationExtras(NOM)).toBe(EMPTY_EXTRAS);
  expect(actions.hubNominationExtrasAction).toHaveBeenCalledWith("tok", { podcastId: "p", nomineeProfileId: "n" });
  actions.hubSpeakerMomentumAction.mockResolvedValueOnce({ success: false, data: null, error: "internal", message: "x" });
  expect(await loadSpeakerMomentum({ id: "s", name: "Ada", image: null }, 90)).toMatchObject({ windowDays: 90, votesInWindow: null, topShowsInWindow: [] });
});
