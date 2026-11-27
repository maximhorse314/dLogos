import type { CandidateData, CandidateKind, CandidateTheme } from "@/lib/share-templates/shared/types";

export type MomentType = "milestone" | "comment" | "video" | "catalyst" | "generic";
export type MomentStatus = "new" | "drafted" | "shared" | "dismissed";
export type MomentSource = "auto" | "manual";

/** A single shareable moment as returned by GET /api/v2/admin/social-feed. */
export interface SocialMoment {
  momentType: MomentType;
  momentKey: string;          // stable identity, e.g. "milestone:200" | "manual:<uuid>"
  source: MomentSource;
  status: MomentStatus;       // "new" when no overlay row exists yet
  occurredAt: string;         // ISO 8601
  title: string;
  summary: string | null;
  payload: Record<string, unknown>;
  // Overlay fields (null until an admin acts on the moment):
  overlayId: string | null;
  draftText: string | null;
  cardTemplateId: string | null;
  cardProps: Record<string, unknown> | null;
  sharedAt: string | null;
}

export interface CampaignSocialFeedConfig {
  milestoneStart: number;     // default 200
  milestoneInterval: number;  // default 100
}

export interface SocialFeedResponse {
  moments: SocialMoment[];
  config: CampaignSocialFeedConfig;
}

/** Body for POST /api/v2/admin/social-feed/draft. */
export interface DraftRequest {
  podcastSlug: string;
  xHandle: string;
  /** Omitted for freeform "Create card" — returns campaign-context props, no AI copy. */
  moment?: Pick<SocialMoment, "momentType" | "momentKey" | "payload">;
}

export interface DraftResponse {
  text: string;
  hashtags: string[];
  /** The cards this moment can post, the moment's own first (lib/social-feed/momentCards.ts). */
  cards: CandidateData[];
}

/**
 * What a saved draft records about its card, in the overlay's `card_props`
 * column. `card_template_id` (the retired HTML templates) is written null.
 * Rows saved before the switch hold HTML binding props instead; the panel
 * ignores anything without `candidateKind`.
 */
export type SavedMomentCard = {
  candidateKind: CandidateKind;
  theme: CandidateTheme;
};

/** Body for POST /api/v2/admin/social-feed/moments. */
export type CreateMomentRequest =
  | {
      momentType: "catalyst";
      podcastSlug: string;
      xHandle: string;
      name: string;
      catalystXHandle?: string;
      descriptor?: string;
      imageUrl?: string;
      socialUrl?: string;
      alsoAddToCatalysts?: boolean;
    }
  | {
      momentType: "generic";
      podcastSlug: string;
      xHandle: string;
      headline: string;
      body: string;
    };

/** Body for PATCH /api/v2/admin/social-feed/moments/[id]. */
export interface UpdateMomentRequest {
  // identity for upsert when no overlay row exists yet:
  podcastSlug: string;
  xHandle: string;
  momentKey: string;
  momentType: MomentType;
  status?: MomentStatus;
  draftText?: string;
  cardTemplateId?: string | null;
  cardProps?: Record<string, unknown> | null;
}
