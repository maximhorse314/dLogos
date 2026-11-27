import { postNominationSignature } from "@/lib/nomination/postNominationSignature";
import { roomFromSignatures } from "../crowd";
import { spinCards, spinShows, spinSpeakers } from "../data";
import { resolveLandings, unchartedLanding } from "../spinLogic";
import { SPIN_SURFACE, castSpinVote, clearPendingSpin, peekPendingSpin, savePendingSpin, voteTarget } from "../spinVote";

jest.mock("@/lib/nomination/postNominationSignature", () => ({
  postNominationSignature: jest.fn(),
}));
const post = postNominationSignature as jest.Mock;

const landing = resolveLandings(spinSpeakers, spinShows, spinCards)[0];
const fresh = unchartedLanding(spinSpeakers[0], spinShows[1]);

describe("voteTarget", () => {
  it("carries both images, the split name and the page ids the vote and its share card need (BLD-2494)", () => {
    const t = voteTarget(fresh);
    expect(t).not.toBeNull();
    expect(t?.podcast).toMatchObject({ id: spinShows[1].dlogosId, slug: spinShows[1].dlogosSlug, name: spinShows[1].name, image_url: spinShows[1].imageUrl });
    expect(t?.podcast.image_url).toMatch(/^https:\/\//);
    expect(t?.speaker).toMatchObject({ slug: spinSpeakers[0].dlogosSlug, image_url: spinSpeakers[0].imageUrl });
    expect(`${t?.speaker.first_name} ${t?.speaker.last_name}`.trim()).toBe(spinSpeakers[0].name);
  });

  it("writes an X handle in the canonical @lowercase form, and none when there is none", () => {
    const withHandle = voteTarget({ ...fresh, speaker: { ...fresh.speaker, xHandle: "SomeOne" } });
    expect(withHandle?.speaker.x_handle).toBe("@someone");
    expect(voteTarget({ ...fresh, speaker: { ...fresh.speaker, xHandle: null } })?.speaker.x_handle).toBeUndefined();
  });

  it("refuses a pairing missing either page", () => {
    expect(voteTarget({ ...fresh, speaker: { ...fresh.speaker, dlogosSlug: null } })).toBeNull();
    expect(voteTarget({ ...fresh, show: { ...fresh.show, dlogosId: null } })).toBeNull();
  });
});

describe("castSpinVote", () => {
  beforeEach(() => post.mockReset());

  it("writes the vote and the why in ONE request, public, tagged as coming from Spin", async () => {
    post.mockResolvedValue({ alreadySigned: false, signature: { id: "s", invite_code: "c", first_name: "A", signature_number: 42 } });
    const out = await castSpinVote(landing, { email: "fan@example.com", first_name: "Ada" }, "  Ask about the book.  ");
    expect(out).toEqual({ ok: true, alreadySigned: false, number: 42, signatureId: "s" });
    expect(post).toHaveBeenCalledTimes(1);
    const [target, user, opts] = post.mock.calls[0];
    expect(target).toEqual(voteTarget(landing));
    expect(user).toMatchObject({ email: "fan@example.com", first_name: "Ada" });
    expect(opts).toEqual({ comment: "Ask about the book.", isPublic: true, surface: SPIN_SURFACE });
  });

  it("sends no comment for a skipped why, and reports an earlier vote as already counted", async () => {
    post.mockResolvedValue({ alreadySigned: true });
    const out = await castSpinVote(landing, { email: "fan@example.com" }, "   ");
    expect(out).toEqual({ ok: true, alreadySigned: true, number: null, signatureId: null });
    expect(post.mock.calls[0][2].comment).toBeUndefined();
  });

  it("asks for sign-in without an email, and says so rather than throwing on a failed write", async () => {
    expect(await castSpinVote(landing, null, "x")).toEqual({ ok: false, reason: "needs-auth" });
    expect(await castSpinVote(landing, { email: "" }, "x")).toEqual({ ok: false, reason: "needs-auth" });
    expect(post).not.toHaveBeenCalled();
    post.mockRejectedValue(new Error("Vote failed (500)"));
    expect(await castSpinVote(landing, { email: "fan@example.com" }, "x")).toEqual({ ok: false, reason: "failed" });
  });
});

describe("the record that survives an X or Google sign-in", () => {
  beforeEach(() => clearPendingSpin());

  it("keeps the pairing for ten minutes, is not cleared by reading, and is gone once cleared", () => {
    savePendingSpin("a--b", 1_000);
    expect(peekPendingSpin(1_000 + 60_000)).toBe("a--b");
    expect(peekPendingSpin(1_000 + 60_000)).toBe("a--b");
    expect(peekPendingSpin(1_000 + 11 * 60_000)).toBeNull();
    clearPendingSpin();
    expect(peekPendingSpin(1_000)).toBeNull();
  });

  it("reads anything unreadable as nothing to resume", () => {
    window.localStorage.setItem("dlogos_pending_spin_vote", "{not json");
    expect(peekPendingSpin()).toBeNull();
  });
});

describe("roomFromSignatures", () => {
  const row = (name: string, comment: string | null, image: string | null) => ({ id: name, display_name: name, comment, signer: image ? { image_url: image } : null });

  it("is the real room: faces with photos first, only what people actually wrote, and the real total", () => {
    const room = roomFromSignatures(
      [row("Ann", "Book him", null), row("Bo", null, "bo.jpg"), row("Cy", "  ", "cy.jpg"), row("Di", "Please", null)],
      57
    );
    expect(room.count).toBe(57);
    expect(room.sampleCount).toBe(false);
    expect(room.faces.map((f) => f.name)).toEqual(["Bo", "Cy", "Ann", "Di"]);
    expect(room.comments.map((c) => [c.fan.name, c.text])).toEqual([
      ["Ann", "Book him"],
      ["Di", "Please"],
    ]);
    expect(room.videos).toEqual([]);
  });

  it("is an empty room for a pairing nobody has backed, never a made-up crowd", () => {
    expect(roomFromSignatures([], 0)).toEqual({ count: 0, sampleCount: false, faces: [], comments: [], videos: [] });
  });
});
