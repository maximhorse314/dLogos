import { externalSendsEnabled } from "../services/effects/externalSends";
import { runVoteRecorded, voteSlackMessage, type VoteRecordedDeps } from "../services/effects/voteRecorded";
import { runEffect } from "../services/effects";
import { effectDedupeKey, validateEffectBody } from "../http/routes/effects";
import type { VoteNotice } from "@/services/votes";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const BASE = "https://dlogos.test";

function notice(o: Partial<VoteNotice> = {}): VoteNotice {
  return {
    signatureId: A,
    podcastId: "pod",
    nomineeProfileId: "nom",
    podcast: { name: "The Show", slug: "the-show" },
    nominee: { slug: "ada-lovelace", firstName: "Ada", lastName: "Lovelace", xHandle: "@ada" },
    signer: { profileId: "fan", authUserId: "auth", firstName: "Grace", lastName: "Hopper", displayName: "Grace H.", email: "grace@x.test", isPublic: true },
    comment: null,
    inviteCode: "ABC123",
    referrerCode: null,
    referrerName: null,
    signatureNumber: 3,
    createdAt: "2026-10-30T12:00:00Z",
    source: "app",
    rank: 3,
    pairTotal: 3,
    ...o,
  };
}

function deps(o: Partial<VoteRecordedDeps> = {}) {
  const posted: { text: string; blocks?: unknown[] }[] = [];
  const d: VoteRecordedDeps = {
    notices: async () => [notice()],
    notify: async () => ({ signed: 1, milestones: [] }),
    postSlack: async (m) => { posted.push(m); },
    slackConfigured: true,
    externalSends: async () => true,
    appBaseUrl: BASE,
    ...o,
  };
  return { d, posted };
}

describe("externalSendsEnabled", () => {
  it("an explicit switch wins over the environment", async () => {
    const env = jest.fn(async () => "production");
    expect(await externalSendsEnabled(false, env)).toBe(false);
    expect(await externalSendsEnabled(true, async () => "testnet")).toBe(true);
    expect(env).not.toHaveBeenCalled();
  });
  it("unset, only production sends", async () => {
    expect(await externalSendsEnabled(null, async () => "production")).toBe(true);
    expect(await externalSendsEnabled(null, async () => "testnet")).toBe(false);
    expect(await externalSendsEnabled(null, async () => "development")).toBe(false);
  });
});

describe("voteSlackMessage", () => {
  it("one vote: the old notifier's message, the nominee linked by profile slug", () => {
    const m = voteSlackMessage([notice({ comment: "Please!", referrerCode: "REF1", referrerName: "Alan Turing" })], "fan", BASE);
    const json = JSON.stringify(m.blocks);
    expect(m.text).toBe("✍️ New Petition Signature");
    expect(json).toContain("*Podcast:*\\nThe Show");
    expect(json).toContain("Ada Lovelace (@ada)");
    expect(json).toContain("3 of 3");
    expect(json).toContain("Grace H.");
    expect(json).toContain("Alan Turing");
    expect(json).toContain("Please!");
    expect(json).toContain(`${BASE}/podcasts/the-show/guests/ada-lovelace`);
  });
  it("a first vote is a new petition; a private signer is Anonymous; an X-less nominee has no handle", () => {
    const m = voteSlackMessage([notice({ rank: 1, pairTotal: 1, signer: { ...notice().signer, isPublic: false }, nominee: { ...notice().nominee, xHandle: null } })], "fan", BASE);
    expect(m.text).toBe("🎉 New Nomination Petition Started!");
    const json = JSON.stringify(m.blocks);
    expect(json).toContain("Anonymous");
    expect(json).not.toContain("(@");
  });
  it("a batch is ONE summary: per nomination the new votes and the total", () => {
    const many = [notice({ signatureId: A, rank: 4, pairTotal: 5 }), notice({ signatureId: B, rank: 5, pairTotal: 5 }), notice({ signatureId: "c", nomineeProfileId: "other", nominee: { slug: "bob", firstName: "Bob", lastName: null, xHandle: null }, rank: 1, pairTotal: 1 })];
    const m = voteSlackMessage(many, "import", BASE);
    expect(m.text).toBe("📥 3 new votes (import)");
    const json = JSON.stringify(m.blocks);
    expect(json).toContain("+2 (5 total)");
    expect(json).toContain("+1 (1 total)");
    expect(json).toContain(`${BASE}/podcasts/the-show/guests/bob`);
  });
});

describe("runVoteRecorded", () => {
  it("writes the in-app rows and posts to Slack", async () => {
    const { d, posted } = deps();
    const out = await runVoteRecorded({ signatureIds: [A], source: "fan" }, d);
    expect(out.error).toBeUndefined();
    expect(out.result).toMatchObject({ signatures: 1, inApp: { signed: 1 }, slack: "sent" });
    expect(posted).toHaveLength(1);
  });
  it("gated off: in-app still written, Slack skipped and recorded", async () => {
    const notify = jest.fn(async () => ({ signed: 1, milestones: [] }));
    const { d, posted } = deps({ externalSends: async () => false, notify });
    const out = await runVoteRecorded({ signatureIds: [A], source: "fan" }, d);
    expect(notify).toHaveBeenCalled();
    expect(posted).toHaveLength(0);
    expect(out.result).toMatchObject({ slack: "skipped: external sends off" });
    expect(out.error).toBeUndefined();
  });
  it("no bot token: skipped, not failed", async () => {
    const { d } = deps({ slackConfigured: false });
    expect((await runVoteRecorded({ signatureIds: [A], source: "fan" }, d)).result).toMatchObject({ slack: "skipped: no bot token" });
  });
  it("a Slack failure still writes the in-app rows and fails the job with the reason", async () => {
    const notify = jest.fn(async () => ({ signed: 1, milestones: [] }));
    const { d } = deps({ notify, postSlack: async () => { throw new Error("slack chat.postMessage failed: channel_not_found"); } });
    const out = await runVoteRecorded({ signatureIds: [A], source: "fan" }, d);
    expect(notify).toHaveBeenCalled();
    expect(out.error).toContain("slack: slack chat.postMessage failed: channel_not_found");
  });
  it("signatures that no longer exist: nothing to do", async () => {
    const { d, posted } = deps({ notices: async () => [] });
    const out = await runVoteRecorded({ signatureIds: [A], source: "fan" }, d);
    expect(out.result).toMatchObject({ signatures: 0, skipped: "no signatures found" });
    expect(posted).toHaveLength(0);
  });
});

describe("runEffect", () => {
  it("dispatches by key", async () => {
    const vote = jest.fn(async () => ({ result: { ok: 1 } }));
    const profile = jest.fn(async () => ({ result: { ok: 2 } }));
    const handlers = { "vote.recorded": vote, "profile.xHandleSet": profile };
    expect(await runEffect({ key: "profile.xHandleSet", payload: { profileId: A } }, handlers)).toEqual({ result: { ok: 2 } });
    expect(profile).toHaveBeenCalledWith({ profileId: A });
    expect(vote).not.toHaveBeenCalled();
  });
});

describe("POST /effects body", () => {
  it("accepts a registry effect and refuses anything else", () => {
    expect(validateEffectBody({ key: "vote.recorded", payload: { signatureIds: [A], source: "fan" } })).toEqual({ key: "vote.recorded", payload: { signatureIds: [A], source: "fan" } });
    expect(validateEffectBody({ key: "nope", payload: {} })).toEqual({ error: "unknown effect: nope" });
    expect(validateEffectBody(null)).toMatchObject({ error: expect.any(String) });
  });
  it("dedupes the same effect whatever the id order, and stays short for a 5,000-row batch", () => {
    const one = effectDedupeKey({ key: "vote.recorded", payload: { signatureIds: [A, B], source: "import" } });
    expect(one).toBe(effectDedupeKey({ key: "vote.recorded", payload: { signatureIds: [B, A], source: "import" } }));
    expect(one).not.toBe(effectDedupeKey({ key: "vote.recorded", payload: { signatureIds: [A], source: "import" } }));
    const big = Array.from({ length: 5000 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    expect(effectDedupeKey({ key: "vote.recorded", payload: { signatureIds: big, source: "import" } }).length).toBeLessThan(100);
  });
});
