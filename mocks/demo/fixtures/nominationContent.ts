import type { Row } from "../store";
import { IDS, seqId } from "./ids";

// Editorial content + engagement counters for the rich nomination.

export const podcastNominationMetadata: Row[] = [
  {
    id: seqId(601, 1),
    podcast_id: IDS.podcastJre,
    nominee_profile_id: IDS.profCarmack,
    x_handle: "@id_aa_carmack",
    hook: "The programmer who built Doom, flew rockets on weekends, and now bets he can crack AGI with a six-person team.",
    why_this_matters:
      "John Carmack has spent thirty years making the impossible look routine. He wrote the engines that invented the modern first-person shooter, spent a decade building rockets at Armadillo Aerospace, led the technical side of the VR revival at Oculus, and then walked away from Meta to chase artificial general intelligence with a deliberately tiny team.\n\nA long-form conversation with Joe is the only format that fits him. His interviews are famous for five-hour technical monologues that stay riveting because he explains everything from first principles - no hype, no hedging, receipts for every claim.\n\nNobody else sits at the intersection of games, aerospace, VR, and AI with actual shipped work in all four. The AGI segment alone would be the most grounded take on the topic the show has ever aired.",
    custom_title: null,
    sources: null,
    // Free-text display names (text[]); the podcast leaderboard's Tags column shows them.
    tags: ["Game engines", "AGI"],
    // Rich-page overrides: stats + deep-dive are default-hidden platform-wide
    // (BLD-1938); the demo page turns them on so shares/views/links render.
    // Shape: schemas/admin-ops NominationPageSection {id, visible, order}.
    page_config: {
      sections: [
        { id: "stats", visible: true, order: 2 },
        { id: "deep_dive", visible: true, order: 14 },
      ],
    },
    created_at: "2026-07-08T10:00:00Z",
    updated_at: "2026-07-25T10:00:00Z",
  },
  {
    // Hidden by an admin: only an admin or the show's manager sees the page (nominationSignatures.ts).
    id: seqId(601, 2),
    podcast_id: IDS.podcastBankless,
    nominee_profile_id: IDS.profVitalik,
    x_handle: "@vitalikbuterin",
    hook: null,
    why_this_matters: null,
    custom_title: null,
    sources: null,
    tags: null,
    page_config: { hidden: true },
    created_at: "2026-10-06T10:00:00Z",
    updated_at: "2026-10-06T10:00:00Z",
  },
];

// Column set mirrors interfaces/podcast.ts PodcastEmbeddedMedia exactly -
// there is no title/thumbnail/platform column, the UI derives platform from
// asset_url (detectPlatform crashes on rows without it, learned the hard way).
function media(
  n: number,
  assetUrl: string,
  assetType: "media" | "link",
  order: number,
  description: string | null,
  createdAt: string,
): Row {
  return {
    id: seqId(602, n),
    podcast_id: IDS.podcastJre,
    nominee_profile_id: IDS.profCarmack,
    x_handle: "@id_aa_carmack",
    asset_url: assetUrl,
    description,
    status: "approved",
    order,
    creator_id: null,
    approver_id: null,
    approved_at: createdAt,
    show_on_podcast: false,
    show_on_speaker: false,
    show_on_nomination: true,
    asset_type: assetType,
    created_at: createdAt,
    updated_at: createdAt,
  };
}

export const podcastEmbeddedMedia: Row[] = [
  media(
    1,
    "https://www.youtube.com/watch?v=I845O57ZSy4",
    "media",
    1,
    "John Carmack on Doom, Quake, VR and AGI - the five-hour conversation that shows exactly why he belongs on JRE.",
    "2026-07-10T10:00:00Z",
  ),
  media(
    2,
    "https://www.youtube.com/watch?v=xFhc9BB0YrM",
    "media",
    2,
    "Keen Technologies: the AGI bet, explained by Carmack himself.",
    "2026-07-12T10:00:00Z",
  ),
  media(
    3,
    "https://en.wikipedia.org/wiki/Armadillo_Aerospace",
    "link",
    1,
    "Armadillo Aerospace - background reading on the least-known chapter.",
    "2026-07-14T10:00:00Z",
  ),
];

// Engagement counters modeled as one lightweight row per event, so count-style
// rpc handlers just count rows and phase-4 POST writes append naturally.
// Exact prod column sets get reconciled in phase 4 when the write routes run.
export const nominationPageViews: Row[] = Array.from({ length: 38 }, (_, i) => ({
  id: seqId(603, i + 1),
  podcast_id: IDS.podcastJre,
  nominee_profile_id: IDS.profCarmack,
  x_handle: "@id_aa_carmack",
  created_at: `2026-07-${String(8 + (i % 24)).padStart(2, "0")}T12:00:00Z`,
}));

export const nominationShares: Row[] = Array.from({ length: 9 }, (_, i) => ({
  id: seqId(604, i + 1),
  podcast_id: IDS.podcastJre,
  nominee_profile_id: IDS.profCarmack,
  x_handle: "@id_aa_carmack",
  platform: ["x", "copy_link", "whatsapp"][i % 3],
  sharer_id: null,
  // Anonymous sharers; the identity_present check needs one of sharer_id / sharer_email / anon_id.
  anon_id: `demo-anon-${i + 1}`,
  created_at: `2026-07-${String(10 + (i % 20)).padStart(2, "0")}T15:00:00Z`,
}));

// Two paid boosts so the boost summary section renders non-empty before the
// user boosts (phase 6 makes new ones appear here via the fake Stripe).
export const nominationBoosts: Row[] = [
  {
    id: seqId(605, 1),
    podcast_id: IDS.podcastJre,
    nominee_profile_id: IDS.profCarmack,
    x_handle: "@id_aa_carmack",
    profile_id: IDS.voterMaya,
    display_name: "Maya Chen",
    amount_cents: 2500,
    status: "paid",
    paid_at: "2026-07-18T16:00:00Z",
    created_at: "2026-07-18T15:58:00Z",
  },
  {
    id: seqId(605, 2),
    podcast_id: IDS.podcastJre,
    nominee_profile_id: IDS.profCarmack,
    x_handle: "@id_aa_carmack",
    profile_id: null,
    display_name: "Anonymous supporter",
    amount_cents: 10000,
    status: "paid",
    paid_at: "2026-07-27T11:30:00Z",
    created_at: "2026-07-27T11:28:00Z",
  },
];

// Maya's starred nominations — the two she voted for — so the signed-in fan
// dashboard (`/`) renders a real board in demo mode instead of its
// onboarding state (a vote auto-favorites in prod; fixtures don't run routes).
export const nominationFavorites: Row[] = [
  [IDS.profCarmack, "2026-07-08T14:12:00Z"],
  [IDS.profAltman, "2026-07-19T16:50:00Z"],
].map(([nominee, at], i) => ({
  id: seqId(606, i + 1),
  profile_id: IDS.voterMaya,
  podcast_id: IDS.podcastJre,
  nominee_profile_id: nominee,
  created_at: at,
  updated_at: at,
}));
