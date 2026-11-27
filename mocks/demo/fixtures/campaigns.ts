import type { Row } from "../store";
import { IDS, seqId } from "./ids";

// One demo campaign. Slug deliberately avoids the frontend's hardcoded
// special cases (justice-for-renee, ICE campaign, etc - see gotcha g12).
export const CAMPAIGN_ID = seqId(701, 1);

export const campaigns: Row[] = [
  {
    id: CAMPAIGN_ID,
    slug: "ai-safety-debate",
    title: "Put a real AI safety debate on the record",
    hook: "The loudest voices in AI never share a stage. One long-form, adversarial, good-faith debate would do more than a hundred op-eds.",
    description:
      "Every week brings another wave of AI predictions - utopian, apocalyptic, dismissive - and none of the people making them ever have to defend their view in the same room.\n\nWe want a moderated long-form debate between a leading AI safety researcher and a leading skeptic, recorded and published in full. No edits, no soundbites, real cross-examination.\n\nSign to show the demand is real. Every signature is a public, on-the-record request.",
    gofundme_url: null,
    gofundme_amount_raised: null,
    gofundme_donor_count: null,
    // Without media the page falls back to the hardcoded justice-for-renee
    // DEFAULT_MEDIA (gotcha g12) - give the demo campaign its own hero.
    // Unsplash is the team's established mock-image source (storybook SOP).
    hero_image_url:
      "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=1600&q=80",
    hero_video_url: null,
    status: "active",
    metadata: {},
    media: [],
    sources: [],
    topics: ["AI", "Debate", "Safety"],
    signature_goal: 100,
    video_goal: 10,
    seo_image_url: null,
    spread_headline: null,
    spread_context: null,
    spread_cta: null,
    share_messages: [],
    created_at: "2026-07-05T10:00:00Z",
    updated_at: "2026-07-28T10:00:00Z",
    deleted_at: null,
  },
];

interface CampSig {
  n: number;
  signerId: string | null;
  first: string;
  last: string;
  comment?: string | null;
  isPublic?: boolean;
  createdAt: string;
}

export const campaignSignatures: Row[] = (
  [
    { n: 1, signerId: IDS.voterMaya, first: "Maya", last: "Chen", comment: "Long overdue. Make them defend the timelines.", createdAt: "2026-07-06T09:00:00Z" },
    { n: 2, signerId: null, first: "Owen", last: "Hart", createdAt: "2026-07-08T14:30:00Z" },
    { n: 3, signerId: IDS.voterDev, first: "Dev", last: "Patel", comment: "I want cross-examination, not parallel monologues.", createdAt: "2026-07-11T11:15:00Z" },
    { n: 4, signerId: IDS.voterNina, first: "Nina", last: "Petrova", isPublic: false, createdAt: "2026-07-14T19:45:00Z" },
    { n: 5, signerId: null, first: "Grace", last: "Lin", comment: "Signed. Publish the whole thing unedited.", createdAt: "2026-07-18T08:20:00Z" },
    { n: 6, signerId: IDS.voterTom, first: "Tom", last: "Becker", createdAt: "2026-07-22T16:00:00Z" },
    { n: 7, signerId: IDS.voterAisha, first: "Aisha", last: "Khan", comment: "The steelman versions of both sides, please.", createdAt: "2026-07-27T12:40:00Z" },
    { n: 8, signerId: null, first: "Paulo", last: "Mendes", createdAt: "2026-08-01T18:05:00Z" },
  ] as CampSig[]
).map((s) => ({
  id: seqId(702, s.n),
  campaign_id: CAMPAIGN_ID,
  signer_id: s.signerId,
  first_name: s.first,
  last_name: s.last,
  email: `${s.first.toLowerCase()}.${s.last.toLowerCase()}@example.com`,
  display_name: null,
  is_public: s.isPublic ?? true,
  is_featured: false,
  comment: s.comment ?? null,
  ip_hash: null,
  invite_code: null,
  referrer_code: null,
  chipped_in: false,
  shared: false,
  share_platform: null,
  created_at: s.createdAt,
  updated_at: s.createdAt,
}));
