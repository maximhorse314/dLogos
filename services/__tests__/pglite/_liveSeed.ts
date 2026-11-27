// The live-tier parity seed (nominationLiveParity.pglite.ts): what the demo fixtures lack for the nomination page's every shape and page (featured
// supporters, invite codes, share templates, sponsors, updates, videos, rallies, enough voices for
// three pages, boosts, a favourite, pledging switched on where pledges exist, a rich page config).
// Deterministic: fixed ids, fixed dates (never now()), so a failure reproduces.
import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";

export interface SeedPair {
  podcastId: string;
  nomineeProfileId: string;
  podcastSlug: string;
  nomineeSlug: string;
  /** `podcast-slug~nominee-slug`, used in golden names. */
  label: string;
}

/** A signed-in viewer case (server-verified profile id and email). */
export interface SeedViewer {
  label: string;
  profileId: string | null;
  email: string | null;
}

export interface SeedPairs {
  /** Every pair with a signature, by (podcast id, nominee id). Includes the hidden pair. */
  all: SeedPair[];
  /** The pair with the most signatures (the catalyst showcase): every list has several pages. */
  rich: SeedPair;
  /** The pair with a metadata row in the fixtures (stats + deep dive on). */
  meta: SeedPair;
  /** The pair whose page_config says hidden. */
  hidden: SeedPair;
  /** A podcast slug with an unknown nominee slug. */
  unknown: { podcastSlug: string; nomineeSlug: string; label: string };
  /** Viewer cases on `rich` and `meta`. */
  viewers: { pair: SeedPair; viewer: SeedViewer }[];
  /** Signature ids / invite codes / emails on `rich`, for the recovery and inviter reads. */
  hints: { publicSignatureId: string; privateSignatureId: string; publicInvite: string; privateInvite: string; emailOnly: string };
}

/** A fixed uuid in the golden seed's own range. */
const gid = (n: number) => `f0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const T = (day: number, hh = 10) => `2026-10-${String(day).padStart(2, "0")} ${String(hh).padStart(2, "0")}:00:00.123456+00`;

type Rows<T> = { rows: T[] };
async function rows<T>(db: Db, q: ReturnType<typeof sql>): Promise<T[]> {
  return ((await db.execute(q)) as unknown as Rows<T>).rows;
}

export async function seedLiveDb(db: Db): Promise<SeedPairs> {
  const run = (q: ReturnType<typeof sql>) => db.execute(q);

  const all = (
    await rows<{ podcast_id: string; nominee_profile_id: string; podcast_slug: string; nominee_slug: string; n: number }>(
      db,
      sql`select s.podcast_id, s.nominee_profile_id, p.slug as podcast_slug, n.slug as nominee_slug, count(*)::int as n
          from nomination_signatures s join podcasts p on p.id = s.podcast_id join profiles n on n.id = s.nominee_profile_id
          where n.slug is not null group by 1, 2, 3, 4 order by 1, 2`,
    )
  ).map((r) => ({
    podcastId: r.podcast_id,
    nomineeProfileId: r.nominee_profile_id,
    podcastSlug: r.podcast_slug,
    nomineeSlug: r.nominee_slug,
    label: `${r.podcast_slug}~${r.nominee_slug}`,
    n: r.n,
  }));
  const byCount = [...all].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
  const rich = byCount[0];
  const [metaRow] = await rows<{ podcast_id: string; nominee_profile_id: string }>(
    db,
    sql`select podcast_id, nominee_profile_id from podcast_nomination_metadata where not (page_config @> '{"hidden": true}'::jsonb) order by id limit 1`,
  );
  const meta = all.find((p) => p.podcastId === metaRow.podcast_id && p.nomineeProfileId === metaRow.nominee_profile_id)!;
  const [hiddenRow] = await rows<{ podcast_id: string; nominee_profile_id: string }>(
    db,
    sql`select podcast_id, nominee_profile_id from podcast_nomination_metadata where page_config @> '{"hidden": true}'::jsonb order by id limit 1`,
  );
  const hidden = all.find((p) => p.podcastId === hiddenRow.podcast_id && p.nomineeProfileId === hiddenRow.nominee_profile_id)!;
  if (!rich || !meta || !hidden || rich === meta) throw new Error("[live seed] the demo pairs changed; re-check the seed");

  const sigsOf = (p: SeedPair) =>
    rows<{ id: string; signer_id: string | null; is_public: boolean | null; email: string | null; invite_code: string | null; comment: string | null }>(
      db,
      sql`select id, signer_id, is_public, email, invite_code, comment from nomination_signatures
          where podcast_id = ${p.podcastId} and nominee_profile_id = ${p.nomineeProfileId} order by created_at desc, id`,
    );
  const richSigs = await sigsOf(rich);
  const metaSigs = await sigsOf(meta);

  // Featured supporters: every third of the rich pair's (public and private), two of the meta pair's.
  const richFeatured = richSigs.filter((_, i) => i % 3 === 1).map((s) => s.id);
  const metaPublic = metaSigs.find((s) => s.is_public === true && s.signer_id)!;
  const metaPrivate = metaSigs.find((s) => s.is_public !== true) ?? metaSigs[metaSigs.length - 1];
  await run(sql`update nomination_signatures set is_featured = true where id in (${sql.join([...richFeatured, metaPublic.id, metaPrivate.id].map((id) => sql`${id}`), sql`, `)})`);

  // Invite codes on a public and a private signature (the inviter and recovery reads), where none is set.
  const richPublic = richSigs.find((s) => s.is_public === true && s.signer_id && s.email)!;
  const richPrivate = richSigs.find((s) => s.is_public !== true)!;
  const publicInvite = richPublic.invite_code ?? "goldpub1";
  const privateInvite = richPrivate.invite_code ?? "goldpriv1";
  await run(sql`update nomination_signatures set invite_code = ${publicInvite} where id = ${richPublic.id} and invite_code is null`);
  await run(sql`update nomination_signatures set invite_code = ${privateInvite} where id = ${richPrivate.id} and invite_code is null`);
  const emailOnly = richSigs.find((s) => !s.signer_id && s.email && s.id !== richPrivate.id)!;

  // Share templates and sponsors (core).
  await run(sql`insert into custom_share_templates (id, entity_type, podcast_id, profile_id, slot, image_url, width, height, carousel_position, created_at, updated_at) values
    (${gid(1)}, 'nomination', ${meta.podcastId}, ${meta.nomineeProfileId}, 2, 'https://img.test/b.png', 1200, 630, null, ${T(1)}, ${T(1)}),
    (${gid(2)}, 'nomination', ${meta.podcastId}, ${meta.nomineeProfileId}, 1, 'https://img.test/a.png', 1080, 1080, 1, ${T(1)}, ${T(1)}),
    (${gid(3)}, 'nomination', ${rich.podcastId}, ${rich.nomineeProfileId}, 1, 'https://img.test/r.png', 1080, 1350, 2, ${T(2)}, ${T(2)})`);
  await run(sql`insert into nomination_sponsors (id, podcast_id, x_handle, name, nominee_profile_id, sort_order, metadata, logo_url, created_at, updated_at) values
    (${gid(11)}, ${meta.podcastId}, '@s', 'Second', ${meta.nomineeProfileId}, 2, '{"tier":"gold","n":1.5}', null, ${T(1)}, ${T(1)}),
    (${gid(12)}, ${meta.podcastId}, '@s', 'First', ${meta.nomineeProfileId}, 1, '{}', 'https://img.test/l.png', ${T(1)}, ${T(1)}),
    (${gid(13)}, ${rich.podcastId}, '@r', 'Rich Sponsor', ${rich.nomineeProfileId}, 0, '{"tier":"silver"}', 'https://img.test/rs.png', ${T(2)}, ${T(2)})`);

  // Updates: nine on the rich pair (three "Show more" pages), two on the meta pair; one shares a timestamp.
  const updates = Array.from({ length: 9 }, (_, i) => sql`(${gid(100 + i)}, ${rich.podcastId}, ${rich.nomineeProfileId}, ${i % 3 === 0 ? null : `Update ${i}`}, ${`Rich update body ${i}`}, ${T(1 + Math.min(i, 7))}, ${T(1 + Math.min(i, 7))})`);
  await run(sql`insert into nomination_updates (id, podcast_id, nominee_profile_id, title, content, created_at, updated_at) values ${sql.join(updates, sql`, `)},
    (${gid(120)}, ${meta.podcastId}, ${meta.nomineeProfileId}, null, 'An update', ${T(3)}, ${T(3)}),
    (${gid(121)}, ${meta.podcastId}, ${meta.nomineeProfileId}, 'Titled', 'Another', ${T(1)}, ${T(1)})`);

  // Videos: a featured one by a public signer, an audio one by a private signer, one still processing.
  await run(sql`insert into nomination_videos (id, podcast_id, x_handle, nominee_profile_id, signature_id, media_type, status, moderation_status, is_featured, mux_playback_id, duration_seconds, created_at, updated_at) values
    (${gid(200)}, ${meta.podcastId}, '@n', ${meta.nomineeProfileId}, ${metaPublic.id}, 'video', 'ready', 'approved', true, 'play1', 31, ${T(4)}, ${T(4)}),
    (${gid(201)}, ${meta.podcastId}, '@n', ${meta.nomineeProfileId}, ${metaPrivate.id}, 'audio', 'ready', 'approved', false, 'play2', 12, ${T(5)}, ${T(5)}),
    (${gid(202)}, ${meta.podcastId}, '@n', ${meta.nomineeProfileId}, null, 'video', 'processing', 'approved', false, null, null, ${T(6)}, ${T(6)}),
    (${gid(203)}, ${rich.podcastId}, '@r', ${rich.nomineeProfileId}, ${richPublic.id}, 'video', 'ready', 'approved', false, 'play3', 45, ${T(6)}, ${T(6)}),
    (${gid(204)}, ${rich.podcastId}, '@r', ${rich.nomineeProfileId}, null, 'video', 'ready', 'rejected', true, 'play4', 9, ${T(7)}, ${T(7)})`);

  // Rallies: 0..3 per catalyst, by id order.
  await run(sql`insert into nomination_catalyst_rallies (id, catalyst_id, dedupe_key, created_at)
    select md5(c.id::text || '-' || k)::uuid, c.id, md5(c.id::text || k), ${T(8)}::timestamptz
    from (select id, (row_number() over (order by id)) % 4 as r from nomination_catalysts) c, generate_series(1, 3) k where k <= c.r`);

  // Voices: on the rich pair, nine media and eight links shown on the nomination (three pages of six),
  // with order ties, plus a pending link, a rejected media and one not shown on the nomination.
  const signers = richSigs.filter((s) => s.signer_id && s.is_public === true).map((s) => s.signer_id!);
  const voices = [];
  for (let i = 0; i < 9; i++) voices.push(sql`(${gid(300 + i)}, ${rich.podcastId}, ${rich.nomineeProfileId}, ${`https://x.com/v${i}/status/${1000 + i}`}, 'media', 'approved', true, ${i % 2 === 0}, ${i % 3}, ${i % 4 === 3 ? null : signers[i % signers.length]}, ${T(1 + (i % 5), 9 + i)}, ${T(1 + (i % 5), 9 + i)})`);
  for (let i = 0; i < 8; i++) voices.push(sql`(${gid(320 + i)}, ${rich.podcastId}, ${rich.nomineeProfileId}, ${`https://example.com/read-${i}`}, 'link', 'approved', true, false, ${i % 2}, ${signers[(i + 1) % signers.length]}, ${T(2 + (i % 4), 8 + i)}, ${T(2 + (i % 4), 8 + i)})`);
  voices.push(sql`(${gid(340)}, ${rich.podcastId}, ${rich.nomineeProfileId}, 'https://example.com/pending', 'link', 'pending', true, false, 1, null, ${T(9)}, ${T(9)})`);
  voices.push(sql`(${gid(341)}, ${rich.podcastId}, ${rich.nomineeProfileId}, 'https://x.com/rejected/status/1', 'media', 'rejected', true, false, 0, null, ${T(9)}, ${T(9)})`);
  voices.push(sql`(${gid(342)}, ${rich.podcastId}, ${rich.nomineeProfileId}, 'https://x.com/podcast-only/status/2', 'media', 'approved', false, true, 0, null, ${T(9)}, ${T(9)})`);
  await run(sql`insert into podcast_embedded_media (id, podcast_id, nominee_profile_id, asset_url, asset_type, status, show_on_nomination, show_on_podcast, "order", creator_id, created_at, updated_at) values ${sql.join(voices, sql`, `)}`);

  // A topic with categories and tags.
  await run(sql`update topics set categories = array['ai', '', 'energy'], tags = array['x'] where id = (select id from topics where podcast_id = ${rich.podcastId} order by id limit 1)`);

  // Topics on the rich pair for two Shape pages per tab: nine statements and four questions (one
  // featured, created-at ties), with 0..3 upvotes each (ties) from its signers, one by the first voter.
  const [firstVoter] = await rows<{ voter_id: string }>(db, sql`select voter_id from topic_votes order by voter_id limit 1`);
  const topicRows = [];
  for (let i = 0; i < 13; i++) {
    const type = i < 9 ? "statement" : "question";
    topicRows.push(sql`(${gid(700 + i)}, ${type}, ${`Golden ${type} ${i}`}, ${i % 4 === 0 ? null : `Why ${i}`}, ${rich.podcastId}, ${rich.nomineeProfileId}, ${signers[i % signers.length]}, ${T(1 + (i % 6), 12)}, ${T(1 + (i % 6), 12)}, ${i === 2}, ${i % 5 === 0 ? "ai" : "user"})`);
  }
  await run(sql`insert into topics (id, type, title, description, podcast_id, speaker_profile_id, creator_id, created_at, updated_at, is_featured, source) values ${sql.join(topicRows, sql`, `)}`);
  const votes = [];
  for (let i = 0; i < 13; i++) {
    for (let k = 0; k < i % 4; k++) votes.push(sql`(${gid(800 + i * 10 + k)}, ${gid(700 + i)}, ${signers[(i + k) % signers.length]}, ${T(2, 14)}, ${T(2, 14)})`);
  }
  if (firstVoter) votes.push(sql`(${gid(899)}, ${gid(701)}, ${firstVoter.voter_id}, ${T(3, 14)}, ${T(3, 14)})`);
  await run(sql`insert into topic_votes (id, topic_id, voter_id, created_at, updated_at) values ${sql.join(votes, sql`, `)} on conflict do nothing`);

  // Boosts on the rich pair: two signers (one twice), a profile that never signed, a pending one.
  const nonSigner = (
    await rows<{ id: string }>(
      db,
      sql`select id from profiles where profile_type = 'user' and id not in (select signer_id from nomination_signatures where signer_id is not null and podcast_id = ${rich.podcastId} and nominee_profile_id = ${rich.nomineeProfileId}) order by id limit 1`,
    )
  )[0];
  await run(sql`insert into nomination_boosts (id, podcast_id, nominee_profile_id, profile_id, amount_cents, status, created_at, updated_at, paid_at) values
    (${gid(400)}, ${rich.podcastId}, ${rich.nomineeProfileId}, ${signers[0]}, 500, 'paid', ${T(3)}, ${T(3)}, ${T(3)}),
    (${gid(401)}, ${rich.podcastId}, ${rich.nomineeProfileId}, ${signers[0]}, 250, 'paid', ${T(4)}, ${T(4)}, ${T(4)}),
    (${gid(402)}, ${rich.podcastId}, ${rich.nomineeProfileId}, ${signers[1]}, 1000, 'paid', ${T(5)}, ${T(5)}, ${T(5)}),
    (${gid(403)}, ${rich.podcastId}, ${rich.nomineeProfileId}, ${nonSigner?.id ?? signers[2]}, 300, 'paid', ${T(6)}, ${T(6)}, ${T(6)}),
    (${gid(404)}, ${rich.podcastId}, ${rich.nomineeProfileId}, ${signers[2]}, 700, 'pending', ${T(7)}, ${T(7)}, null)`);

  // A favourite (the section nav's star) for the rich pair's first public signer.
  await run(sql`insert into nomination_favorites (id, profile_id, podcast_id, nominee_profile_id, created_at, updated_at) values (${gid(500)}, ${richPublic.signer_id}, ${rich.podcastId}, ${rich.nomineeProfileId}, ${T(5)}, ${T(5)})
    on conflict do nothing`);

  // Pledging on for every pair with a pledge; the rich pair gets a rich page config.
  await run(sql`update podcast_nomination_metadata set pledge_enabled = true where (podcast_id, nominee_profile_id) in (select podcast_id, nominee_profile_id from podcast_pledges)`);
  await run(sql`insert into podcast_nomination_metadata (id, podcast_id, nominee_profile_id, pledge_enabled, page_config, created_at, updated_at)
    select ${gid(600)}::uuid, ${rich.podcastId}::uuid, ${rich.nomineeProfileId}::uuid, true,
      '{"sections":[{"id":"stats","visible":true},{"id":"deep_dive","visible":true},{"id":"sponsor","visible":true},{"id":"share","visible":true},{"id":"hero_speaker_overlay","visible":true},{"id":"topics_carousel","visible":true}]}'::jsonb, ${T(1)}::timestamptz, ${T(1)}::timestamptz
    on conflict (podcast_id, nominee_profile_id) do update set page_config = excluded.page_config`);
  await run(sql`insert into podcast_nomination_metadata (id, podcast_id, nominee_profile_id, pledge_enabled, page_config, created_at, updated_at)
    select ${gid(601)}::uuid, pp.podcast_id, pp.nominee_profile_id, true, '{"sections":[{"id":"stats","visible":true}]}'::jsonb, ${T(1)}::timestamptz, ${T(1)}::timestamptz
    from (select distinct podcast_id, nominee_profile_id from podcast_pledges where nominee_profile_id is not null) pp
    where not exists (select 1 from podcast_nomination_metadata m where m.podcast_id = pp.podcast_id and m.nominee_profile_id = pp.nominee_profile_id)
    limit 1`);

  const metaSigner = metaSigs.find((s) => s.signer_id && s.email) ?? metaPublic;
  const viewers: SeedPairs["viewers"] = [
    { pair: rich, viewer: { label: "public-signer", profileId: richPublic.signer_id, email: richPublic.email } },
    { pair: rich, viewer: { label: "email-only-signer", profileId: nonSigner?.id ?? null, email: emailOnly.email } },
    { pair: rich, viewer: { label: "email-only-no-profile", profileId: null, email: (emailOnly.email ?? "").toUpperCase() } },
    { pair: rich, viewer: { label: "private-signer", profileId: richPrivate.signer_id, email: richPrivate.email } },
    { pair: rich, viewer: { label: "non-signer", profileId: nonSigner?.id ?? null, email: "nobody@example.com" } },
    { pair: rich, viewer: { label: "booster-signer", profileId: signers[1], email: null } },
    { pair: rich, viewer: { label: "signed-out", profileId: null, email: null } },
    { pair: meta, viewer: { label: "public-signer", profileId: metaSigner.signer_id, email: metaSigner.email } },
  ];

  const strip = ({ n: _n, ...p }: SeedPair & { n: number }): SeedPair => p;
  return {
    all: all.map(strip),
    rich: strip(rich),
    meta: strip(meta),
    hidden: strip(hidden),
    unknown: { podcastSlug: rich.podcastSlug, nomineeSlug: "nobody-000000", label: `${rich.podcastSlug}~nobody-000000` },
    viewers: viewers.map((v) => ({ ...v, pair: strip(v.pair as SeedPair & { n: number }) })),
    hints: { publicSignatureId: richPublic.id, privateSignatureId: richPrivate.id, publicInvite, privateInvite, emailOnly: emailOnly.email ?? "" },
  };
}
