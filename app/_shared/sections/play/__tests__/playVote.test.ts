import { castPlayVote } from "../spin/playVote";
import type { SpinLanding } from "@/lib/spin/types";

const castVoteAction = jest.fn();
jest.mock("@/app/_shared/votes/actions", () => ({ castVoteAction: (...a: unknown[]) => castVoteAction(...a) }));
const afterVoteInBrowser = jest.fn();
jest.mock("@/app/_shared/votes/voteInBrowser", () => ({ afterVoteInBrowser: (...a: unknown[]) => afterVoteInBrowser(...a), referrerCode: () => "abc123" }));
const announceVoteCast = jest.fn();
jest.mock("@/lib/nomination/voteCastEvent", () => ({ ...jest.requireActual("@/lib/nomination/voteCastEvent"), announceVoteCast: (...a: unknown[]) => announceVoteCast(...a) }));
let voter: { email: string; first_name?: string } | null = { email: "fan@example.com", first_name: "Ada" };
jest.mock("@/utils/userStorage", () => ({ getUserInfo: () => voter }));

const landing = {
  id: "l1",
  card: {},
  speaker: { key: "saylor", name: "Michael Saylor", dlogosSlug: "michael-saylor", imageUrl: "" },
  show: { key: "jre", name: "JRE", dlogosId: "pod-1", dlogosSlug: "jre", imageUrl: "" },
} as unknown as SpinLanding;

const voted = (alreadySigned = false) => ({
  success: true,
  data: { signatureId: "sig", inviteCode: null, signatureNumber: 8, alreadySigned, votedFor: { slug: "michael-saylor", handle: null, profileId: "n" }, shareAlias: null },
});

beforeEach(() => {
  jest.clearAllMocks();
  voter = { email: "fan@example.com", first_name: "Ada" };
});

describe("castPlayVote", () => {
  it("votes through the shared action by slugs, with the why and the play surface", async () => {
    castVoteAction.mockResolvedValue(voted());
    expect(await castPlayVote(landing, "  Ask about the book. ", "swipe")).toEqual({ ok: true, alreadySigned: false, number: 8, signatureId: "sig" });
    expect(castVoteAction).toHaveBeenCalledWith(
      expect.objectContaining({ podcast: "jre", guest: "michael-saylor", web: null, comment: "Ask about the book.", firstName: "Ada", referrerCode: "abc123", surface: "swipe" }),
    );
    expect(afterVoteInBrowser).toHaveBeenCalledWith(voted().data, { id: "pod-1", slug: "jre" });
    expect(announceVoteCast).toHaveBeenCalledTimes(1);
  });

  it("announces nothing for a vote that was already cast", async () => {
    castVoteAction.mockResolvedValue(voted(true));
    expect(await castPlayVote(landing, "", "spin")).toMatchObject({ ok: true, alreadySigned: true });
    expect(announceVoteCast).not.toHaveBeenCalled();
  });

  it("asks for sign-in without a voter, or when the action does", async () => {
    voter = null;
    expect(await castPlayVote(landing, "", "spin")).toEqual({ ok: false, reason: "needs-auth" });
    expect(castVoteAction).not.toHaveBeenCalled();
    voter = { email: "fan@example.com" };
    castVoteAction.mockResolvedValue({ success: false, error: "sign_in", message: "Sign in to vote." });
    expect(await castPlayVote(landing, "", "spin")).toEqual({ ok: false, reason: "needs-auth" });
  });

  it("reads a pairing with no dLogos page as unresolvable, and anything else as failed", async () => {
    const unknownShow = { ...landing, show: { ...landing.show, dlogosId: null } } as unknown as SpinLanding;
    expect(await castPlayVote(unknownShow, "", "spin")).toEqual({ ok: false, reason: "unresolvable" });
    castVoteAction.mockRejectedValue(new Error("network"));
    expect(await castPlayVote(landing, "", "spin")).toEqual({ ok: false, reason: "failed" });
  });
});
