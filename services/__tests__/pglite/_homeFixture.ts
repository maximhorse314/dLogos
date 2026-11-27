// Two fans for the /home dashboard's tests, on top of the demo fixtures (Maya, the fixtures' own fan,
// stars two JRE nominations): a RICH fan whose board takes every branch of the dashboard's reads, and
// an EMPTY fan with nothing of their own (the zero state). Each test file runs in its own process, so
// these rows reach no other file.
//
// The rich fan:
// - stars 7 nominations on 6 shows: an X-less nominee (Jensen on Acquired), a hidden one (Vitalik on
//   Bankless), and one whose nominee's slug is their bare X handle (Kara on All-In: the only kind the
//   dashboard's updates match today, by handle against the href's slug segment), which Maya and Dev
//   signed too;
// - signed 6 of them: 4 by profile id (one private), 2 email-only (no signer id, the fan's address);
// - is suggested Peterson on JRE (a pair Dev signed: every other visible demo pair is one of theirs);
// - filed a topic and a question, commented on a topic and shared a nomination;
// - saved 3 episodes to the watchlist;
// - boosted twice (paid) and once more (unpaid);
// - pledged on the pair whose pledges count publicly (Altman on the Lex Fridman Podcast).
import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { episodeSaves, episodes, nominationBoosts, nominationFavorites, nominationShares, nominationSignatures, podcastPledges, profiles, topicComments, topics } from "@/db/schema";
import { IDS } from "@/mocks/demo/fixtures/ids";

export interface HomeFan {
  profileId: string;
  email: string;
}

const RICH = "d3000000-0000-4000-8000-0000000a0001";
const EMPTY = "d3000000-0000-4000-8000-0000000a0002";
const RICH_EMAIL = "rich.fan@example.com";
const EMPTY_EMAIL = "empty.fan@example.com";
/** A nominee whose slug is their bare X handle. */
const KARA = "d3000000-0000-4000-8000-0000000a0003";

/** `days` days before the database's now, as SQL (rows that land in the dashboard's recent windows). */
const ago = (days: number) => sql`now() - make_interval(days => ${days})`;

export async function seedHomeFans(db: Db): Promise<{ maya: HomeFan; rich: HomeFan; empty: HomeFan }> {
  const [maya] = await db.select({ email: profiles.email }).from(profiles).where(eq(profiles.id, IDS.voterMaya));
  if (!maya?.email) throw new Error("the demo fixtures have Maya with an address");

  await db.insert(profiles).values([
    { id: RICH, slug: "rich-fan-home", firstName: "Rhea", lastName: "Fanning", email: RICH_EMAIL, profileType: "user" },
    { id: EMPTY, slug: "empty-fan-home", firstName: "Eli", lastName: "Newcomb", email: EMPTY_EMAIL, profileType: "user" },
    { id: KARA, slug: "karaswisher", firstName: "Kara", lastName: "Swisher", xHandle: "@karaswisher", profileType: "reserved" },
  ]);

  // Seven stars on six shows, newest first in this order.
  const stars: Array<[string, string]> = [
    [IDS.podcastJre, IDS.profCarmack],
    [IDS.podcastJre, IDS.profAltman],
    [IDS.podcastAcquired, IDS.profJensen], // X-less nominee
    [IDS.podcastLexFridman, IDS.profAltman], // pledges count publicly here
    [IDS.podcastBankless, IDS.profVitalik], // hidden nomination
    [IDS.podcastHubermanLab, IDS.profPeterson],
    [IDS.podcastAllIn, KARA], // slug = bare handle: the updates panel matches it
  ];
  await db.insert(nominationFavorites).values(
    stars.map(([podcastId, nomineeProfileId], i) => ({ profileId: RICH, podcastId, nomineeProfileId, createdAt: ago(i + 1) })),
  );

  // Signatures: by profile id (one private) and email-only (the fan's address, no signer id).
  const signature = (podcastId: string, nomineeProfileId: string, xHandle: string | null, n: number, byId: boolean, isPublic = true) => ({
    podcastId,
    nomineeProfileId,
    xHandle,
    signerId: byId ? RICH : null,
    firstName: "Rhea",
    lastName: "Fanning",
    email: RICH_EMAIL,
    isPublic,
    inviteCode: `rich${n}`,
    comment: n === 1 ? "Long overdue." : null,
    createdAt: ago(n),
  });
  await db.insert(nominationSignatures).values([
    signature(IDS.podcastJre, IDS.profCarmack, "@id_aa_carmack", 1, true),
    signature(IDS.podcastAcquired, IDS.profJensen, null, 2, true),
    signature(IDS.podcastHubermanLab, IDS.profPeterson, "@jordanbpeterson", 3, true, false),
    signature(IDS.podcastJre, IDS.profAltman, "@sama", 4, false),
    signature(IDS.podcastLexFridman, IDS.profAltman, "@sama", 5, false),
    signature(IDS.podcastAllIn, KARA, "@karaswisher", 6, true),
    { ...signature(IDS.podcastAllIn, KARA, "@karaswisher", 2, true), signerId: IDS.voterMaya, firstName: "Maya", lastName: "Chen", email: maya.email, inviteCode: "homemaya1" },
    { ...signature(IDS.podcastAllIn, KARA, "@karaswisher", 3, true), signerId: IDS.voterDev, firstName: "Dev", lastName: "Patel", email: "dev.patel@example.com", inviteCode: "homedev1" },
    { ...signature(IDS.podcastJre, IDS.profPeterson, "@jordanbpeterson", 2, true), signerId: IDS.voterDev, firstName: "Dev", lastName: "Patel", email: "dev.patel@example.com", inviteCode: "homedev2" },
  ]);

  // Activity of each kind: a topic, a question, a comment (on Maya's topic), a nomination share.
  const [mayaTopic] = await db
    .insert(topics)
    .values({ type: "statement", title: "What would you build with a tiny team?", creatorId: IDS.voterMaya, podcastId: IDS.podcastHubermanLab, speakerProfileId: IDS.profPeterson, speakerXHandle: "@jordanbpeterson", createdAt: ago(3) })
    .returning({ id: topics.id });
  await db.insert(topics).values([
    { type: "statement", title: "The economics of the chip supply chain", creatorId: RICH, podcastId: IDS.podcastAcquired, speakerProfileId: IDS.profJensen, createdAt: ago(2) },
    { type: "question", title: "What would make you change your mind on open weights?", creatorId: RICH, podcastId: IDS.podcastLexFridman, speakerProfileId: IDS.profAltman, speakerXHandle: "@sama", createdAt: ago(1) },
  ]);
  await db.insert(topicComments).values({ topicId: mayaTopic.id, authorId: RICH, content: "Yes, this one.", createdAt: ago(1) });
  await db.insert(nominationShares).values({ podcastId: IDS.podcastJre, nomineeProfileId: IDS.profCarmack, xHandle: "@id_aa_carmack", sharerId: RICH, platform: "x", createdAt: ago(1) });

  // Three episodes on the watchlist (the demo has one episode; two more on starred shows).
  const [first] = await db.select({ id: episodes.id }).from(episodes).limit(1);
  const extra = await db
    .insert(episodes)
    .values([
      { podcastId: IDS.podcastAcquired, guid: "home-fixture-acquired-1", slug: "home-fixture-nvidia", title: "Nvidia, Part IV", datePublished: "2026-09-01T12:00:00Z" },
      { podcastId: IDS.podcastLexFridman, guid: "home-fixture-lex-1", slug: "home-fixture-open-weights", title: "Open weights and the frontier", datePublished: "2026-09-15T12:00:00Z" },
    ])
    .returning({ id: episodes.id });
  await db.insert(episodeSaves).values(
    [first.id, ...extra.map((e) => e.id)].map((episodeId, i) => ({ profileId: RICH, episodeId, kind: "watchlist", createdAt: ago(i + 1) })),
  );

  // Two paid boosts (the earliest paid one dates the step) and one unpaid.
  await db.insert(nominationBoosts).values([
    { podcastId: IDS.podcastJre, nomineeProfileId: IDS.profCarmack, xHandle: "@id_aa_carmack", profileId: RICH, amountCents: 500, status: "paid", paidAt: "2026-10-10T10:00:00Z", createdAt: "2026-10-10T09:59:00Z" },
    { podcastId: IDS.podcastJre, nomineeProfileId: IDS.profCarmack, xHandle: "@id_aa_carmack", profileId: RICH, amountCents: 1500, status: "paid", paidAt: "2026-10-12T10:00:00Z", createdAt: "2026-10-12T09:59:00Z" },
    { podcastId: IDS.podcastHubermanLab, nomineeProfileId: IDS.profPeterson, xHandle: "@jordanbpeterson", profileId: RICH, amountCents: 900, status: "pending" },
  ]);

  // A pledge of the fan's own on the pair whose pledges count publicly: a copy of a showcase pledge.
  const [model] = await db.select({ id: podcastPledges.id }).from(podcastPledges).where(eq(podcastPledges.podcastId, IDS.podcastLexFridman)).limit(1);
  if (!model) throw new Error("the demo fixtures have the pledge showcase");
  await db.execute(sql`
    insert into podcast_pledges
    select (jsonb_populate_record(null::podcast_pledges, to_jsonb(p) || jsonb_build_object(
      'id', gen_random_uuid(), 'backer_id', ${RICH}::uuid, 'customer_name', 'Rhea Fanning', 'is_public', true,
      'total_amount_cents', 12000, 'send_later_amount_cents', 12000, 'fee_cents', 600, 'earmark_cents', 11400, 'created_at', now(), 'updated_at', now()))).*
    from podcast_pledges p where p.id = ${model.id}`);

  return {
    maya: { profileId: IDS.voterMaya, email: maya.email },
    rich: { profileId: RICH, email: RICH_EMAIL },
    empty: { profileId: EMPTY, email: EMPTY_EMAIL },
  };
}
