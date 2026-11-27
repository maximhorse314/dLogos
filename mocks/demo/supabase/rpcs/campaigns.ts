// Campaign page handlers (pages/petitions/[slug] campaign branch + its API).
import type { RpcHandler } from "./registry";
import { eq } from "./helpers";

/** [{...campaign, signature_count, video_count}] by slug or id. */
export const getCampaignWithCounts: RpcHandler = (store, args) => {
  const campaigns = store.table("campaigns").filter((c) => {
    if (args.p_slug) return eq(c.slug, args.p_slug);
    if (args.p_campaign_id) return eq(c.id, args.p_campaign_id);
    return true;
  });
  const sigs = store.table("campaign_signatures");
  const videos = store.table("campaign_videos");
  return campaigns.map((c) => ({
    ...c,
    signature_count: sigs.filter((s) => eq(s.campaign_id, c.id)).length,
    video_count: videos.filter((v) => eq(v.campaign_id, c.id)).length,
  }));
};

/** Recent activity feed derived live from signatures. */
export const getCampaignRecentActivity: RpcHandler = (store, args) => {
  const limit = Number(args.p_limit) || 30;
  return store
    .table("campaign_signatures")
    .filter((s) => eq(s.campaign_id, args.p_campaign_id))
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, limit)
    .map((s) => ({
      id: s.id,
      campaign_id: s.campaign_id,
      activity_type: "signature",
      first_name: s.is_public ? s.first_name : null,
      last_name: s.is_public ? s.last_name : null,
      display_name: s.is_public ? (s.display_name ?? s.first_name) : "Anonymous",
      is_public: s.is_public,
      created_at: s.created_at,
    }));
};

/** No speaker nominations seeded for the demo campaign - honest empty. */
export const getCampaignSpeakers: RpcHandler = () => [];

/** No podcast nominations seeded for the demo campaign - honest empty. */
export const getCampaignPodcastNominations: RpcHandler = () => [];

/**
 * Links pre-sign anonymous speaker/podcast votes to the fresh signature.
 * Fires right after every campaign sign; the demo has no anon votes to
 * migrate, so this is a successful no-op (route only checks for error).
 */
export const linkAnonymousNominationsToSignature: RpcHandler = () => 0;

/**
 * Create-or-dedup a campaign signature, [{id, invite_code, signature_number,
 * is_new}] like the nomination twin. The route pre-checks already-signed, so
 * the dedup here is belt-and-suspenders for direct API calls.
 */
export const createCampaignSignature: RpcHandler = (store, args) => {
  const sigs = store.table("campaign_signatures");
  const email = String(args.p_email ?? "").toLowerCase();
  const mine = sigs.filter((s) => eq(s.campaign_id, args.p_campaign_id));
  const existing = mine.find(
    (s) =>
      String(s.email ?? "").toLowerCase() === email ||
      (args.p_signer_id && eq(s.signer_id, args.p_signer_id)),
  );
  if (existing) {
    return [
      {
        id: existing.id,
        invite_code: existing.invite_code ?? null,
        signature_number: mine.indexOf(existing) + 1,
        is_new: false,
      },
    ];
  }
  const now = new Date().toISOString();
  const row = {
    id: `d3000000-9998-4000-8000-${String(sigs.length + 1).padStart(12, "0")}`,
    campaign_id: args.p_campaign_id,
    signer_id: args.p_signer_id ?? null,
    first_name: args.p_first_name ?? null,
    last_name: args.p_last_name ?? null,
    email,
    display_name: args.p_display_name ?? null,
    is_public: args.p_is_public !== false,
    is_featured: false,
    comment: args.p_comment ?? null,
    ip_hash: null,
    invite_code: `DEMOC${String(sigs.length + 1).padStart(3, "0")}`,
    referrer_code: args.p_referrer_code ?? null,
    chipped_in: false,
    shared: false,
    share_platform: null,
    created_at: now,
    updated_at: now,
  };
  sigs.push(row);
  return [
    { id: row.id, invite_code: row.invite_code, signature_number: mine.length + 1, is_new: true },
  ];
};
