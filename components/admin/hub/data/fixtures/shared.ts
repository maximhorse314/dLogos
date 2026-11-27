// components/admin/hub/data/fixtures/shared.ts
// Types + shared lists the three fixture files import. Kept apart from
// index.ts so jre.ts/saylor.ts never import the module that imports them
// (a circular import would evaluate a shared constant as undefined).
import type { HubCardGallery, HubEntity, HubNote, HubOverview, HubPost, HubSeedingStatus } from "../../types";
import type { MilestoneRuleKey } from "@/constants/milestone_registry";

export const FIXTURE_SNAPSHOT_DATE = "2026-08-17";

/**
 * `firedNote` is the poster's reason for closing the event behind the highest
 * fired rung (an unresolved earlier attempt, a superseded rung). A rung is
 * recorded whether or not a post went out, so the prototype carries one to show
 * what that reads like.
 */
export interface HubMetric { current: number | null; fired: number[]; firedOn?: string; firedNote?: string }

export interface HubFixture {
  entity: HubEntity;
  overviewStats: HubOverview["stats"];
  seeding: HubSeedingStatus;
  gallery: HubCardGallery;
  metrics: Partial<Record<MilestoneRuleKey, HubMetric>>;
  history: HubPost[];
  notes: HubNote[];
  /** podcast fixtures: the newest nominee, for event-shaped previews */
  latestGuestName?: string;
  /** Stored share images by token ("gd", "gdd"): a URL, or null for "nothing to draw". Unnamed tokens get a stand-in URL. */
  storedImages?: Record<string, string | null>;
}
