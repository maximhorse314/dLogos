// Handlers for the nomination read path. The workhorse is
// get_podcast_nomination_votes - three call variants observed in
// pages/podcasts/[slug]/guests/[xHandle]/index.tsx gSSP:
//   (a) one nominee w/ votes+voters (recent supporters in hero)
//   (b) all nominees of a podcast, no votes (other-nominees footer)
//   (c) one guest grouped across podcasts w/ podcast objects (cross-podcast cards)
import type { RpcHandler } from "./registry";
import type { Row } from "../../store";
import { atLower, eq, matchesNominee, toUserIdentity, withinDays } from "./helpers";

export const getPodcastNominationVotes: RpcHandler = (store, args) => {
  // p_days narrows to a rolling window (the "hottest this week" variants).
  const cutoff = args.p_days
    ? new Date(Date.now() - Number(args.p_days) * 86400_000).toISOString()
    : null;
  const sigs = store
    .table("nomination_signatures")
    .filter(
      (s) =>
        (!args.p_podcast_id || eq(s.podcast_id, args.p_podcast_id)) &&
        matchesNominee(s, args) &&
        (!cutoff || String(s.created_at) >= cutoff),
    );

  // Group: per podcast (cross-podcast variant) or per (podcast, nominee).
  const groupByPodcast = args.p_group_by_podcast === true;
  const groups = new Map<string, Row[]>();
  for (const s of sigs) {
    const key = groupByPodcast
      ? String(s.podcast_id)
      : `${s.podcast_id}|${s.nominee_profile_id ?? atLower(s.x_handle)}`;
    const list = groups.get(key) ?? [];
    list.push(s);
    groups.set(key, list);
  }

  const profiles = store.table("profiles");
  const podcasts = store.table("podcasts");

  const rows: Row[] = [];
  groups.forEach((group) => {
    const sorted = [...group].sort((a, b) =>
      String(a.created_at).localeCompare(String(b.created_at)),
    );
    const first = sorted[0];
    const nomineeProfile = profiles.find((p) => eq(p.id, first.nominee_profile_id)) ?? null;

    const out: Row = {
      podcast_id: first.podcast_id,
      x_handle: first.x_handle,
      slug: nomineeProfile?.slug ?? null,
      nominee_profile_id: first.nominee_profile_id ?? null,
      status: "accepted",
      votes_count: group.length,
      votes_count_period: withinDays(group, 7),
      first_vote_at: first.created_at,
    };

    if (args.p_include_nominee !== false && nomineeProfile) {
      out.nominee = toUserIdentity(nomineeProfile);
    }
    if (args.p_include_podcast === true) {
      const pod = podcasts.find((p) => eq(p.id, first.podcast_id));
      if (pod) {
        out.podcast = {
          id: pod.id,
          name: pod.name,
          slug: pod.slug,
          description: pod.description ?? null,
          image_url: pod.image_url ?? null,
          seo_image_url: pod.seo_image_url ?? null,
        };
      }
    }
    if (args.p_include_votes !== false) {
      // Newest-first vote rows; voter identity only for public rows (mirrors
      // the privacy the UI expects for the supporters strip).
      out.votes = [...sorted].reverse().map((s) => {
        const voterProfile = s.signer_id ? profiles.find((p) => eq(p.id, s.signer_id)) : null;
        const vote: Row = {
          id: s.id,
          podcast_id: s.podcast_id,
          x_handle: s.x_handle,
          voter_id: s.signer_id ?? null,
          comment: s.is_public ? (s.comment ?? null) : null,
          created_at: s.created_at,
          updated_at: s.updated_at ?? s.created_at,
          source: s.source ?? "app",
        };
        if (s.is_public) {
          vote.voter = voterProfile
            ? toUserIdentity(voterProfile)
            : { first_name: s.first_name ?? null, last_name: s.last_name ?? null, image_url: null };
        }
        return vote;
      });
    }
    rows.push(out);
  });

  rows.sort((a, b) => Number(b.votes_count) - Number(a.votes_count));
  const perPage = Number(args.p_nominations_per_page) || rows.length;
  return rows.slice(0, perPage);
};

/**
 * DB-side GROUP BY twin: per-nominee counts for a podcast. Shape from
 * app/api/v2/podcasts/[id]/nominations/handler.ts rows destructure.
 */
export const getNominationCountsV2: RpcHandler = (store, args) => {
  const profiles = store.table("profiles");
  const sigs = store
    .table("nomination_signatures")
    .filter((s) => eq(s.podcast_id, args.p_podcast_id) && matchesNominee(s, args));

  const groups = new Map<string, Row[]>();
  for (const s of sigs) {
    const key = String(s.nominee_profile_id ?? atLower(s.x_handle));
    const list = groups.get(key) ?? [];
    list.push(s);
    groups.set(key, list);
  }

  const days = Number(args.p_days) || 0;
  const cutoff = days ? new Date(Date.now() - days * 86400_000).toISOString() : null;
  const rows: Row[] = [];
  groups.forEach((group) => {
    const sorted = [...group].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const profile = profiles.find((p) => eq(p.id, sorted[0].nominee_profile_id)) ?? null;
    rows.push({
      nominee_profile_id: sorted[0].nominee_profile_id ?? null,
      slug: profile?.slug ?? null,
      x_handle: sorted[0].x_handle ?? null,
      total_count: group.length,
      period_count: cutoff ? group.filter((s) => String(s.created_at) >= cutoff).length : group.length,
      first_signed_at: sorted[0].created_at,
      latest_signed_at: sorted[sorted.length - 1].created_at,
      total_nominees: groups.size,
    });
  });

  const desc = args.p_sort_desc !== false;
  rows.sort((a, b) => {
    const cmp =
      String(args.p_sort_by) === "created_at"
        ? String(a.first_signed_at).localeCompare(String(b.first_signed_at))
        : Number(a.total_count) - Number(b.total_count);
    return desc ? -cmp : cmp;
  });

  const offset = Number(args.p_offset) || 0;
  const limit = Number(args.p_limit) || rows.length;
  return rows.slice(offset, offset + limit);
};

/** Scalar count of signatures with optional distinct/day narrowing. */
export const getPodcastNominationVotesCount: RpcHandler = (store, args) => {
  let sigs = store
    .table("nomination_signatures")
    .filter(
      (s) =>
        (!args.p_podcast_id || eq(s.podcast_id, args.p_podcast_id)) &&
        matchesNominee(s, args) &&
        (!args.p_voter_id || eq(s.signer_id, args.p_voter_id)),
    );
  if (args.p_days) {
    const cutoff = new Date(Date.now() - Number(args.p_days) * 86400_000).toISOString();
    sigs = sigs.filter((s) => String(s.created_at) >= cutoff);
  }
  if (args.p_distinct_x_handle === true) {
    return new Set(sigs.map((s) => `${s.podcast_id}|${s.nominee_profile_id ?? atLower(s.x_handle)}`)).size;
  }
  if (args.p_distinct_voter === true) {
    return new Set(sigs.map((s) => s.signer_id ?? s.email)).size;
  }
  if (args.p_distinct_podcast === true) {
    return new Set(sigs.map((s) => String(s.podcast_id))).size;
  }
  return sigs.length;
};

/** Scalar shares count. */
export const getNominationSharesCount: RpcHandler = (store, args) => {
  return store
    .table("nomination_shares")
    .filter(
      (r) =>
        eq(r.podcast_id, args.p_podcast_id) &&
        matchesNominee(r, args) &&
        (!args.p_platform || eq(r.platform, args.p_platform)) &&
        (!args.p_sharer_id || eq(r.sharer_id, args.p_sharer_id)),
    ).length;
};

/** Scalar page-views count. */
export const getNominationPageViews: RpcHandler = (store, args) => {
  return store
    .table("nomination_page_views")
    .filter((r) => eq(r.podcast_id, args.p_podcast_id) && matchesNominee(r, args)).length;
};

/**
 * Signer referral stats. Only reachable for signed-in signers with an invite
 * code (the anon demo never calls it); numbers are demo-plausible zeros.
 */
export const getNominationSignerStats: RpcHandler = (store, args) => {
  const sigs = store
    .table("nomination_signatures")
    .filter(
      (s) =>
        eq(s.podcast_id, args.p_podcast_id) &&
        matchesNominee(s, args) &&
        (!args.p_email || eq(String(s.email ?? "").toLowerCase(), String(args.p_email).toLowerCase())),
    );
  const mine = sigs[0] ?? null;
  return [
    {
      signature_number: mine?.signature_number ?? null,
      invite_code: mine?.invite_code ?? null,
      referrals_count: 0,
      referred_signatures: 0,
    },
  ];
};

