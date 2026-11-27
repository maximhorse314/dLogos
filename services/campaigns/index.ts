import { and, count, desc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { campaignSignatures, campaignSpeakerVotes, campaignSpeakers, campaigns } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields } from "@/db/bundle";
import { AppError } from "@/lib/errors";
import type { CampaignTopicVoter, SpeakerCampaign } from "@/interfaces/campaign";
import { toHandle } from "@/services/profiles/identity";

/**
 * A speaker's legacy campaigns (`campaigns`, `campaign_speakers`) and their speaker votes
 * (`campaign_speaker_votes`), shown on the speaker's profile. The voter is a campaign signature or
 * a browser-held anonymous id: neither is a dLogos account, so voting needs no sign-in.
 */

/** Who votes: a campaign signature or a browser's anonymous id (one of them). */
export interface VoterKey {
  signatureId?: string;
  anonymousId?: string;
}

export interface CampaignSpeakerVote {
  speaker_id: string;
  vote_count: number;
  voted: boolean;
  /** The speaker's last vote was removed, and with it the speaker. */
  deleted?: boolean;
}

/** The speaker's active campaigns by votes, each with up to five voters and whether this voter voted. One statement (`speakerCampaignsQuery`). */
export async function listSpeakerCampaigns(db: Db, { username, voter }: { username: string; voter: VoterKey }): Promise<SpeakerCampaign[]> {
  const handle = toHandle(username);
  if (!handle) return [];
  return (await speakerCampaignsQuery(db, { handle, voter })).map(toSpeakerCampaign);
}

/** Most voters a campaign card names. */
const CARD_VOTERS = 5;

/**
 * `listSpeakerCampaigns`' builder (unawaited, `db/bundle.ts`): the speaker's active campaigns, most
 * votes first (a tie by the speaker row's id; `n` orders the rows inside a bundle), each with its vote
 * count, its newest five voters and whether `voter` voted. `handle` is canonical (`@lowercase`, as
 * `campaign_speakers.x_handle` is stored): in hand (`toHandle`), or an expression the statement
 * resolves (the profile's stored handle, canonical by the same CHECK). Map with `toSpeakerCampaign`.
 */
export function speakerCampaignsQuery(db: Db, { handle, voter }: { handle: string | SQL; voter: VoterKey }) {
  const v = campaignSpeakerVotes;
  const votes = sql<number>`(select count(*) from ${v} where ${v.campaignSpeakerId} = ${campaignSpeakers.id})::int`;
  const mine = voter.signatureId
    ? sql<boolean>`exists (select 1 from ${v} where ${v.campaignSpeakerId} = ${campaignSpeakers.id} and ${v.signatureId} = ${voter.signatureId})`
    : voter.anonymousId
      ? sql<boolean>`exists (select 1 from ${v} where ${v.campaignSpeakerId} = ${campaignSpeakers.id} and ${v.anonymousId} = ${voter.anonymousId})`
      : sql<boolean>`false`;
  // The newest five, named as the card names them: the signature's display name, else its first name, else "Anonymous".
  const voters = sql`(select coalesce(json_agg(json_build_object('id', w.id, 'name', w.name, 'voted_at', w.voted_at) order by w.at desc nulls first), '[]'::json) from (
      select ${v.id} as id, coalesce(nullif(${campaignSignatures.displayName}, ''), nullif(${campaignSignatures.firstName}, ''), 'Anonymous') as name,
        coalesce(${v.createdAt}::text, '') as voted_at, ${v.createdAt} as at
      from ${v} left join ${campaignSignatures} on ${campaignSignatures.id} = ${v.signatureId}
      where ${v.campaignSpeakerId} = ${campaignSpeakers.id}
      order by ${v.createdAt} desc nulls first limit ${CARD_VOTERS}) w)`;
  const page = db
    .select({
      ...jsonFields({ id: campaignSpeakers.id, campaignId: campaignSpeakers.campaignId, slug: campaigns.slug, title: campaigns.title, hook: campaigns.hook, image: campaigns.heroImageUrl }),
      voteCount: votes.as("voteCount"),
      hasVoted: mine.as("hasVoted"),
      voters: voters.as("voters"),
    })
    .from(campaignSpeakers)
    .innerJoin(campaigns, eq(campaigns.id, campaignSpeakers.campaignId))
    .where(and(eq(campaignSpeakers.xHandle, handle), isNull(campaigns.deletedAt), eq(campaigns.status, "active")))
    .as("page");
  return db
    .select({
      id: page.id,
      campaignId: page.campaignId,
      slug: page.slug,
      title: page.title,
      hook: page.hook,
      image: page.image,
      voteCount: page.voteCount,
      hasVoted: page.hasVoted,
      voters: page.voters,
      n: sql<number>`row_number() over (order by ${page.voteCount} desc, ${page.id})`.as("n"),
    })
    .from(page)
    .orderBy(desc(page.voteCount), page.id);
}

/** One `speakerCampaignsQuery` row (awaited or from a bundle's JSON) as a campaign card. */
export function toSpeakerCampaign(raw: unknown): SpeakerCampaign {
  const r = raw as Record<string, unknown>;
  return {
    id: r.id as string,
    campaign_id: r.campaignId as string,
    campaign_slug: r.slug as string,
    campaign_title: r.title as string,
    campaign_hook: (r.hook as string | null) ?? undefined,
    campaign_image_url: (r.image as string | null) ?? undefined,
    vote_count: Number(r.voteCount),
    has_voted: Boolean(r.hasVoted),
    voters: r.voters as CampaignTopicVoter[],
  } as SpeakerCampaign;
}

type VoteTarget = { slug: string; speakerId: string; voter: VoterKey };

/**
 * The speaker, checked against the campaign the request names: `not_found` for an unknown or
 * deleted campaign or speaker, `invalid_input` for a speaker or signature of another campaign, or
 * a voter with neither key.
 */
async function checkTarget(db: Db, { slug, speakerId, voter }: VoteTarget): Promise<void> {
  if (!voter.signatureId && !voter.anonymousId) throw new AppError("invalid_input", { details: { field: "voter" } });
  const [campaign] = await db
    .select({ id: campaigns.id })
    .from(campaigns)
    .where(and(eq(campaigns.slug, slug), isNull(campaigns.deletedAt)))
    .limit(1);
  if (!campaign) throw new AppError("not_found", { details: { campaign: slug } });
  const [speaker] = await db.select({ campaignId: campaignSpeakers.campaignId }).from(campaignSpeakers).where(eq(campaignSpeakers.id, speakerId)).limit(1);
  if (!speaker) throw new AppError("not_found", { details: { speakerId } });
  if (speaker.campaignId !== campaign.id) throw new AppError("invalid_input", { details: { field: "speakerId" } });
  if (voter.signatureId) {
    const [signature] = await db
      .select({ campaignId: campaignSignatures.campaignId })
      .from(campaignSignatures)
      .where(eq(campaignSignatures.id, voter.signatureId))
      .limit(1);
    if (!signature || signature.campaignId !== campaign.id) throw new AppError("invalid_input", { details: { field: "signatureId" } });
  }
}

async function voteCount(db: Db, speakerId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(campaignSpeakerVotes).where(eq(campaignSpeakerVotes.campaignSpeakerId, speakerId));
  return Number(row?.n ?? 0);
}

/** This voter's rows for the speaker. */
const voterWhere = (speakerId: string, voter: VoterKey) =>
  and(
    eq(campaignSpeakerVotes.campaignSpeakerId, speakerId),
    voter.signatureId ? eq(campaignSpeakerVotes.signatureId, voter.signatureId) : eq(campaignSpeakerVotes.anonymousId, voter.anonymousId!),
  );

/** A vote for a speaker in a campaign. Voting again is no error: the answer is the current count. */
export async function voteForCampaignSpeaker(db: Db, target: VoteTarget): Promise<CampaignSpeakerVote> {
  await checkTarget(db, target);
  const { speakerId, voter } = target;
  const [existing] = await db.select({ id: campaignSpeakerVotes.id }).from(campaignSpeakerVotes).where(voterWhere(speakerId, voter)).limit(1);
  if (!existing) {
    await db
      .insert(campaignSpeakerVotes)
      .values({ campaignSpeakerId: speakerId, ...(voter.signatureId ? { signatureId: voter.signatureId } : { anonymousId: voter.anonymousId }) })
      .onConflictDoNothing();
  }
  return { speaker_id: speakerId, vote_count: await voteCount(db, speakerId), voted: true };
}

/** The voter's vote taken back; a speaker left with no votes leaves the campaign (one transaction). */
export async function removeCampaignSpeakerVote(db: Db, target: VoteTarget): Promise<CampaignSpeakerVote> {
  await checkTarget(db, target);
  const { speakerId, voter } = target;
  return db.transaction(async (tx) => {
    await tx.delete(campaignSpeakerVotes).where(voterWhere(speakerId, voter));
    const left = await voteCount(tx as unknown as Db, speakerId);
    if (left > 0) return { speaker_id: speakerId, vote_count: left, voted: false };
    await tx.delete(campaignSpeakers).where(eq(campaignSpeakers.id, speakerId));
    return { speaker_id: speakerId, vote_count: 0, voted: false, deleted: true };
  });
}
