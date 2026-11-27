import { getRecord } from "../services/airtable";
import type { AirtableDeps, AirtableRecord } from "../services/airtable";
import { config } from "../config";
import type { CampaignVars } from "./types";

// Tables the Guests/Podcast link fields on NOMINATIONS point at. Table names (not ids)
// so they read the same way as config.airtableCampaignsTable.
const CONTACTS_TABLE = "CONTACTS";
const PODCASTS_TABLE = "PODCASTS";

function asText(value: unknown): string | undefined {
  if (typeof value === "string") return value || undefined;
  if (Array.isArray(value)) {
    const joined = value.filter((v) => typeof v === "string").join(", ");
    return joined || undefined;
  }
  if (typeof value === "number") return String(value);
  return undefined;
}

function firstLinkedRecordId(value: unknown): string | undefined {
  return Array.isArray(value) && typeof value[0] === "string" ? value[0] : undefined;
}

/**
 * Turn a NOMINATIONS row into the CampaignVars every campaign builder (Linear today)
 * substitutes into its template. Guests/Podcast are Airtable link fields (record ids
 * only) so the guest/podcast display names need one extra getRecord each, into CONTACTS
 * ("Contact Name") and PODCASTS ("Podcast Name") respectively — both are their tables'
 * primary field, confirmed via the Airtable meta API.
 */
export async function hydrateCampaignVars(
  deps: { airtable: AirtableDeps },
  record: AirtableRecord
): Promise<CampaignVars> {
  const guestRecordId = firstLinkedRecordId(record.fields["Guests"]);
  const podcastRecordId = firstLinkedRecordId(record.fields["Podcast"]);

  const [guestRecord, podcastRecord] = await Promise.all([
    guestRecordId
      ? getRecord(deps.airtable, { table: CONTACTS_TABLE, recordId: guestRecordId })
      : Promise.resolve(undefined),
    podcastRecordId
      ? getRecord(deps.airtable, { table: PODCASTS_TABLE, recordId: podcastRecordId })
      : Promise.resolve(undefined),
  ]);

  const guestName = asText(guestRecord?.fields["Contact Name"]) ?? "Unknown Guest";
  const hostPodcastName = asText(podcastRecord?.fields["Podcast Name"]) ?? "Unknown Podcast";

  return {
    campaignName: `${guestName} x ${hostPodcastName}`,
    guestName,
    hostPodcastName,
    guestXHandle: asText(guestRecord?.fields["X Handle"]),
    campaignType: asText(record.fields["Campaign Type (Lite Code)"]),
    nominationPageUrl: asText(record.fields["dLogos URL"]) ?? asText(record.fields["Lite URL"]),
    primaryAngle: asText(record.fields["Conversation Angles"]),
    whyNowTrigger: asText(record.fields["[AI] Why Now Hook"]),
    // NOMINATIONS has no "Tags"/niche field of its own — sourced from the linked guest's
    // CONTACTS "Topics of Interest" instead.
    communityNiche: asText(guestRecord?.fields["Topics of Interest"]),
    campaignLaunchDate: new Date().toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    }),
    campaignPriority: asText(record.fields["Priority"]),
    decayRate: asText(record.fields["[AI] Decay Speed"]),
    seedingReadiness: asText(record.fields["Seeding Readiness"]),
    airtableRecordUrl: `https://airtable.com/${config.airtableBaseId}/${config.airtableCampaignsTableId}/${record.id}`,
    guestRecordId,
    podcastRecordId,
  };
}
