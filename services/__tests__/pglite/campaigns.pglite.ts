// The speaker campaigns and their votes against real SQL (PGlite, demo fixtures). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { campaignSpeakers, campaigns } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import { listSpeakerCampaigns, removeCampaignSpeakerVote, voteForCampaignSpeaker } from "@/services/campaigns";

const A = "40000000-0000-4000-8000-0000000000a1";
const B = "40000000-0000-4000-8000-0000000000b2";
const code = (c: string) => (e: unknown) => isAppError(e) && e.code === c;

test("vote, list, vote again, take back; the last vote taken back removes the speaker", async () => {
  const db = await getDemoDb();
  const [campaign] = await db.select({ id: campaigns.id, slug: campaigns.slug }).from(campaigns).where(eq(campaigns.status, "active")).limit(1);
  assert.ok(campaign, "an active demo campaign is loaded");
  const [speaker] = await db
    .insert(campaignSpeakers)
    .values({ campaignId: campaign.id, xHandle: "@ada_test", displayName: "Ada" })
    .returning({ id: campaignSpeakers.id });

  const target = (anonymousId: string) => ({ slug: campaign.slug, speakerId: speaker.id, voter: { anonymousId } });
  assert.deepEqual(await voteForCampaignSpeaker(db, target(A)), { speaker_id: speaker.id, vote_count: 1, voted: true });
  assert.deepEqual(await voteForCampaignSpeaker(db, target(A)), { speaker_id: speaker.id, vote_count: 1, voted: true }, "voting again is no error");
  await voteForCampaignSpeaker(db, target(B));

  const [listed] = await listSpeakerCampaigns(db, { username: "@Ada_Test", voter: { anonymousId: A } });
  assert.equal(listed.id, speaker.id);
  assert.equal(listed.campaign_slug, campaign.slug);
  assert.equal(listed.vote_count, 2);
  assert.equal(listed.has_voted, true);
  assert.equal(listed.voters?.length, 2);
  assert.deepEqual(await listSpeakerCampaigns(db, { username: "ada%test", voter: {} }), [], "no wildcard match");

  assert.deepEqual(await removeCampaignSpeakerVote(db, target(A)), { speaker_id: speaker.id, vote_count: 1, voted: false });
  assert.deepEqual(await removeCampaignSpeakerVote(db, target(B)), { speaker_id: speaker.id, vote_count: 0, voted: false, deleted: true });
  assert.equal((await db.select().from(campaignSpeakers).where(eq(campaignSpeakers.id, speaker.id))).length, 0);
});

test("refusals: an unknown campaign or speaker, a speaker of another campaign, no voter", async () => {
  const db = await getDemoDb();
  const all = await db.select({ id: campaigns.id, slug: campaigns.slug }).from(campaigns).limit(2);
  const [speaker] = await db.insert(campaignSpeakers).values({ campaignId: all[0].id, xHandle: "@bob_test", displayName: "Bob" }).returning({ id: campaignSpeakers.id });
  await assert.rejects(voteForCampaignSpeaker(db, { slug: "no-such-campaign", speakerId: speaker.id, voter: { anonymousId: A } }), code("not_found"));
  await assert.rejects(voteForCampaignSpeaker(db, { slug: all[0].slug, speakerId: "00000000-0000-4000-8000-00000000dead", voter: { anonymousId: A } }), code("not_found"));
  if (all[1]) await assert.rejects(voteForCampaignSpeaker(db, { slug: all[1].slug, speakerId: speaker.id, voter: { anonymousId: A } }), code("invalid_input"));
  await assert.rejects(voteForCampaignSpeaker(db, { slug: all[0].slug, speakerId: speaker.id, voter: {} }), code("invalid_input"));
});
