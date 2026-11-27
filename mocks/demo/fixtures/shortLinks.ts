// Short links (/d/<alias>) for two demo nominations, so the share buttons, the
// printed card label and the /d/ redirect can be walked locally. Altman on JRE
// is left WITHOUT one on purpose: it is the long-URL fallback.
//
// In the real DB the vote trigger mints these (`ensure_nomination_alias`) and
// the view `share_link_aliases` picks one per entity. The demo has neither, so
// the view's answer is seeded beside the table rows it would read.
import { IDS, seqId } from "./ids";
import type { Row } from "../store";

const CREATED = "2026-09-29T00:00:00.000Z";

const AUTO_LINKS = [
  // Names as the naming helper builds them: speaker first name, then the show
  // with its leading article dropped (pgTAP case "joe-rogan-experience").
  { n: 1, alias: "john-on-joe-rogan-experience", podcastId: IDS.podcastJre, profileId: IDS.profCarmack },
  { n: 2, alias: "jensen-on-acquired", podcastId: IDS.podcastAcquired, profileId: IDS.profJensen },
];

export const urlAliases: Row[] = AUTO_LINKS.map((l) => ({
  id: seqId(900, l.n),
  alias: l.alias,
  entity_type: "nomination",
  podcast_id: l.podcastId,
  profile_id: l.profileId,
  disabled: false,
  source: "auto",
  created_by: null,
  created_at: CREATED,
  updated_at: CREATED,
}));

export const shareLinkAliases: Row[] = AUTO_LINKS.map((l) => ({
  entity_type: "nomination",
  podcast_id: l.podcastId,
  profile_id: l.profileId,
  alias: l.alias,
  source: "auto",
}));
