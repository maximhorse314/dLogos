const castVoteAction = jest.fn();
jest.mock("@/app/_shared/votes/actions", () => ({ castVoteAction: (...a: unknown[]) => castVoteAction(...a) }));
const afterVoteInBrowser = jest.fn();
jest.mock("@/app/_shared/votes/voteInBrowser", () => ({ afterVoteInBrowser: (...a: unknown[]) => afterVoteInBrowser(...a), referrerCode: () => "REF123" }));

import { postPendingNominationSignature } from "@/utils/postPendingNominationSignature";

const PENDING = {
  podcastId: "pod-1",
  podcastSlug: "jre",
  xHandle: "elonmusk",
  guestSlug: "elon-musk",
  isPublic: false,
  comment: "  Ask him about Mars.  ",
  returnTo: "/podcasts/jre/guests/elon-musk",
  expiresAt: Date.now() + 60_000,
};
const VOTE = { signatureId: "sig-1", inviteCode: "ABC", signatureNumber: 3, alreadySigned: false, votedFor: { slug: "elon-musk", handle: "elonmusk", profileId: "p" }, shareAlias: null };

beforeEach(() => jest.clearAllMocks());

describe("postPendingNominationSignature", () => {
  it("resumes the vote through the shared vote action, private as chosen, with the words and the sharer", async () => {
    castVoteAction.mockResolvedValue({ success: true, data: VOTE, message: "Vote recorded.", error: null });
    await postPendingNominationSignature(PENDING, { first_name: "Elon", last_name: "Musk" });
    expect(castVoteAction).toHaveBeenCalledWith({
      podcast: "jre",
      guest: "elon-musk",
      web: null,
      comment: "Ask him about Mars.",
      firstName: "Elon",
      lastName: "Musk",
      username: null,
      referrerCode: "REF123",
      isPublic: false,
      surface: "oauth_resume",
    });
    expect(afterVoteInBrowser).toHaveBeenCalledWith(VOTE, { id: "pod-1", slug: "jre" });
  });

  it("throws the action's message when the vote did not land, and never votes without the pair's slugs", async () => {
    castVoteAction.mockResolvedValue({ success: false, data: null, message: "Sign in to vote.", error: "sign_in" });
    await expect(postPendingNominationSignature(PENDING, { first_name: "Elon", last_name: "Musk" })).rejects.toThrow("Sign in to vote.");
    await expect(postPendingNominationSignature({ ...PENDING, guestSlug: undefined }, { first_name: "", last_name: "" })).rejects.toThrow();
    expect(castVoteAction).toHaveBeenCalledTimes(1);
    expect(afterVoteInBrowser).not.toHaveBeenCalled();
  });
});
