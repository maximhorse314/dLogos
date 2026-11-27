import {
  findList,
  createList,
  createAttribute,
  createStatus,
  toApiSlug,
} from "../../services/attio";
import type { AttioDeps, CreatedList, CreateListInput } from "../../services/attio/types";
import { log } from "../../log";
import type { CampaignVars } from "../types";

export interface BuiltAttioCampaignLists {
  peopleList: CreatedList;
  orgsList: CreatedList;
}

// The sales-pipeline stages used by both the Orgs "Stage" attribute and the
// People "Status" attribute, taken from the real Saylor x JRE reference lists
// (fetched live via GET /v2/lists/{list}/attributes/{attribute}/statuses,
// 2026-07-29) — unified into one canonical set for every future campaign: the
// two reference lists had actually drifted from each other (Orgs had 9 stages
// incl. "Not Started", People had 8 and misspelled "Negotiation" as
// "Negoiation") — corrected and shared here so that never happens again.
const PIPELINE_STAGES = [
  "Prospecting",
  "Qualification",
  "Meeting",
  "Proposal",
  "Negotiation",
  "Paused",
  "Won",
  "Lost",
  "Not Started",
] as const;

async function addPipelineStages(deps: AttioDeps, listId: string, attributeSlug: string): Promise<void> {
  for (const stage of PIPELINE_STAGES) {
    await createStatus(deps, { listId, attributeSlug, title: stage });
  }
}

/** Sets up the People list's one entry attribute: "Status" (the pipeline stages
 *  above), matching the reference list's "Status" column. */
async function setUpPeopleListSchema(deps: AttioDeps, listId: string): Promise<void> {
  const status = await createAttribute(deps, { listId, title: "Status", type: "status" });
  await addPipelineStages(deps, listId, status.apiSlug);
}

/** Sets up the Orgs list's entry attributes, matching the reference list's
 *  view columns: Stage, Estimated contract value, Projected close date, Close
 *  confidence, Owner. (The reference list also has "Main point of contact",
 *  "Priority", "Close-lost reason", "Notes" — not in the shared view config,
 *  so not replicated here; see docs/tech-debt.md.) */
async function setUpOrgsListSchema(deps: AttioDeps, listId: string): Promise<void> {
  const stage = await createAttribute(deps, { listId, title: "Stage", type: "status" });
  await addPipelineStages(deps, listId, stage.apiSlug);
  await createAttribute(deps, {
    listId,
    title: "Estimated contract value",
    type: "currency",
    config: { currency: { default_currency_code: "USD", display_type: "narrowSymbol" } },
  });
  await createAttribute(deps, { listId, title: "Projected close date", type: "date" });
  await createAttribute(deps, { listId, title: "Close confidence", type: "rating" });
  await createAttribute(deps, { listId, title: "Owner", type: "actor-reference" });
}

/**
 * Find-or-create a list, running `setUpSchema` only on the branch that actually
 * creates it — an already-existing list (found by slug) is assumed already set
 * up, since attribute api_slugs are unique per list and re-running the setup
 * would 409. Deliberately not services/attio's generic `ensureList`: that one
 * has no way to tell its caller whether it created or found the list, which is
 * exactly the distinction this needs.
 */
async function ensureListWithSchema(
  deps: AttioDeps,
  input: CreateListInput,
  setUpSchema: (deps: AttioDeps, listId: string) => Promise<void>
): Promise<CreatedList> {
  const apiSlug = input.apiSlug ?? toApiSlug(input.name);
  const existing = await findList(deps, apiSlug);
  if (existing) return existing;
  const created = await createList(deps, { ...input, apiSlug });
  await setUpSchema(deps, created.id);
  return created;
}

/**
 * The campaign's Attio lists are identified by the STABLE podcast+guest slugs
 * (profiles.slug / podcasts.slug), not the human-editable campaignName string —
 * so a future caller that only has the two slugs (e.g. a standalone "reseed
 * catalysts" flow, not a full campaign activation) can independently find the
 * same lists via findCampaignAttioLists below, without redoing full campaign
 * hydration. Guest first, matching the "Guest x Podcast" display convention.
 */
export function campaignListApiSlug(podcastSlug: string, guestSlug: string, kind: "people" | "orgs"): string {
  return toApiSlug(`${guestSlug}_${podcastSlug}_${kind}`);
}

/**
 * Find the campaign's two Attio lists by podcast+guest slug alone, without any
 * campaign vars/hydration. Returns null if either list doesn't exist yet (i.e.
 * the campaign has never been activated) — callers needing them to exist
 * should call buildAttioCampaignLists (via a full activation) first.
 */
export async function findCampaignAttioLists(
  deps: AttioDeps,
  podcastSlug: string,
  guestSlug: string
): Promise<BuiltAttioCampaignLists | null> {
  const [peopleList, orgsList] = await Promise.all([
    findList(deps, campaignListApiSlug(podcastSlug, guestSlug, "people")),
    findList(deps, campaignListApiSlug(podcastSlug, guestSlug, "orgs")),
  ]);
  if (!peopleList || !orgsList) return null;
  return { peopleList, orgsList };
}

/**
 * Create (or find, idempotently) the campaign's two Attio lists — "{campaignName}
 * - People" and "{campaignName} - Orgs" — mirroring buildDriveCampaignFolders's
 * shape. Schema (Stage/Status + the Orgs pipeline fields) is set up once, only
 * when the list is newly created — see ensureListWithSchema. Requires
 * vars.podcastSlug/guestSlug (set by campaigns/vote's resolveCampaignVote,
 * which always runs before this in campaignActivate.ts).
 *
 * Not currently called from anywhere in the automatic pipeline (kept for
 * potential future/manual use — see docs/tech-debt.md).
 */
export async function buildAttioCampaignLists(
  deps: AttioDeps,
  vars: CampaignVars
): Promise<BuiltAttioCampaignLists> {
  if (!vars.podcastSlug || !vars.guestSlug) {
    throw new Error("buildAttioCampaignLists: vars.podcastSlug/guestSlug must be resolved first (call after resolveCampaignVote)");
  }
  const { podcastSlug, guestSlug } = vars;

  const [peopleList, orgsList] = await Promise.all([
    ensureListWithSchema(
      deps,
      { name: `${vars.campaignName} - People`, apiSlug: campaignListApiSlug(podcastSlug, guestSlug, "people"), parentObject: "people" },
      setUpPeopleListSchema
    ),
    ensureListWithSchema(
      deps,
      { name: `${vars.campaignName} - Orgs`, apiSlug: campaignListApiSlug(podcastSlug, guestSlug, "orgs"), parentObject: "companies" },
      setUpOrgsListSchema
    ),
  ]);

  log.info("attio campaign lists built", {
    campaignName: vars.campaignName,
    peopleListId: peopleList.id,
    orgsListId: orgsList.id,
  });

  return { peopleList, orgsList };
}
