// Mirrors the AI-seeding leg's per-page result back onto Airtable: NOMINATIONS'
// own "Page Seeding Status" (a writable checkbox), PODCASTS' own "Page Seeded"
// checkbox, and CONTACTS' own "Page Seeding Status" checkbox (CONTACTS was renamed
// from "Page Seeded" to "Page Seeding Status" at some point after this was first
// written — 2026-08-31 field-name drift, see docs/tech-debt.md). NOMINATIONS also
// carries "Podcast Page Seeded"/"Speaker Page Seeded" fields, but those are
// READ-ONLY LOOKUPS off PODCASTS/CONTACTS (confirmed via the Airtable meta API) —
// writing the underlying row's own checkbox is what populates them, not writing the
// lookup directly (which 422s). See docs/tech-debt.md "Airtable seeding-status
// writeback" for the field inventory this was designed against.
//
// The guest's dLogos speaker-page URL is NOT written here — see
// writeGuestPageUrlToAirtable below. It used to ride along in the CONTACTS PATCH,
// which made a pure VOTE fact depend on the seeding leg having run.
//
// Best-effort per table: one page's write failing must never block or fail the
// others (same "gated only on what it needs" rule as the rest of campaign-activate).

import { updateRecord } from "../../services/airtable";
import type { AirtableDeps } from "../../services/airtable";
import { config } from "../../config";
import { log } from "../../log";
import { errorMessage } from "../../errorMessage";
import { isPageFullySeeded, type CampaignSeedingReport, type SeedPageResult } from "./runCampaignSeeding";

const CONTACTS_TABLE = "CONTACTS";
const PODCASTS_TABLE = "PODCASTS";

export interface SeedingStatusWriteTargets {
  nominationRecordId: string;
  /** CONTACTS record id for the guest — absent only if NOMINATIONS' Guests link was empty. */
  guestRecordId?: string;
  /** PODCASTS record id — absent only if NOMINATIONS' Podcast link was empty. */
  podcastRecordId?: string;
}

/**
 * Mirrors the guest's real dLogos speaker-page URL onto the CONTACTS row's own
 * "dLogos URL" field — the same value Linear/PostHog/Slack already carry as
 * CampaignVars.guestPageUrl, so there is one canonical source for it, not a lookup.
 *
 * SEPARATE from writeSeedingStatusToAirtable on purpose. This is a VOTE fact: the
 * guest profile now exists and lives at that URL, which is true the moment
 * resolveCampaignVote finishes and has nothing to do with whether any page got
 * seeded. Bundling it into the CONTACTS "Page Seeded" PATCH meant it was skipped
 * entirely in the two cases where the seeding leg doesn't run — a vote-only
 * activation, and any environment with admin-management disabled (that function
 * early-returns on `report.disabled`).
 *
 * Best-effort: a hiccup writing one field must never fail an activation whose vote
 * already succeeded.
 */
export async function writeGuestPageUrlToAirtable(
  airtable: AirtableDeps,
  targets: { guestRecordId?: string; guestPageUrl?: string },
): Promise<void> {
  if (!targets.guestRecordId || !targets.guestPageUrl) return;
  try {
    await updateRecord(airtable, {
      table: CONTACTS_TABLE,
      recordId: targets.guestRecordId,
      fields: { "dLogos URL": targets.guestPageUrl },
    });
    log.info("campaign activate: guest dLogos URL written to airtable", { guestRecordId: targets.guestRecordId });
  } catch (err) {
    log.error("campaign activate: guest dLogos URL airtable write-back failed", {
      guestRecordId: targets.guestRecordId,
      error: errorMessage(err),
    });
  }
}

/**
 * Mirrors the real dLogos NOMINATION page URL (resolveCampaignVote's corrected
 * `vars.nominationPageUrl`) onto the NOMINATIONS row's own "dLogos URL" field, and
 * stamps "Campaign Tier": "Lite" — every campaign starts Lite (Simple is reached only
 * via promotion, a separate future step), so the tier is set the moment the vote
 * resolves rather than left blank.
 *
 * Same VOTE-fact reasoning as writeGuestPageUrlToAirtable: true the instant the vote
 * resolves, so it runs in every mode (including vote-only) rather than riding along
 * with the seeding leg.
 */
export async function writeNominationVoteFactsToAirtable(
  airtable: AirtableDeps,
  targets: { nominationRecordId: string; nominationPageUrl?: string },
): Promise<void> {
  if (!targets.nominationPageUrl) return;
  try {
    await updateRecord(airtable, {
      table: config.airtableCampaignsTable,
      recordId: targets.nominationRecordId,
      fields: { "dLogos URL": targets.nominationPageUrl, "Campaign Tier": "Lite" },
    });
    log.info("campaign activate: nomination dLogos URL + campaign tier written to airtable", {
      nominationRecordId: targets.nominationRecordId,
    });
  } catch (err) {
    log.error("campaign activate: nomination vote-facts airtable write-back failed", {
      nominationRecordId: targets.nominationRecordId,
      error: errorMessage(err),
    });
  }
}

function findPage(report: CampaignSeedingReport, page: SeedPageResult["page"]): SeedPageResult | undefined {
  return report.pages.find((p) => p.page === page);
}

export async function writeSeedingStatusToAirtable(
  airtable: AirtableDeps,
  targets: SeedingStatusWriteTargets,
  report: CampaignSeedingReport,
): Promise<void> {
  // Seeding was never attempted (admin_management_disabled) — there's no status to
  // report, so leave whatever was already on the rows untouched rather than writing
  // a false "not seeded".
  if (report.disabled) return;

  const writes: Array<{ page: string; run: () => Promise<unknown> }> = [];

  const nomination = findPage(report, "nomination");
  if (nomination) {
    writes.push({
      page: "nomination",
      run: () =>
        updateRecord(airtable, {
          table: config.airtableCampaignsTable,
          recordId: targets.nominationRecordId,
          fields: { "Page Seeding Status": isPageFullySeeded(nomination) },
        }),
    });
  }

  const podcast = findPage(report, "podcast");
  if (podcast && targets.podcastRecordId) {
    const podcastRecordId = targets.podcastRecordId;
    writes.push({
      page: "podcast",
      run: () =>
        updateRecord(airtable, {
          table: PODCASTS_TABLE,
          recordId: podcastRecordId,
          fields: { "Page Seeded": isPageFullySeeded(podcast) },
        }),
    });
  }

  const speaker = findPage(report, "speaker");
  if (speaker && targets.guestRecordId) {
    const guestRecordId = targets.guestRecordId;
    writes.push({
      page: "speaker",
      run: () =>
        updateRecord(airtable, {
          table: CONTACTS_TABLE,
          recordId: guestRecordId,
          fields: { "Page Seeding Status": isPageFullySeeded(speaker) },
        }),
    });
  }

  await Promise.all(
    writes.map(async ({ page, run }) => {
      try {
        await run();
        log.info("campaign activate: seeding status written to airtable", { page });
      } catch (err) {
        log.error("campaign activate: seeding status airtable write-back failed", {
          page,
          error: errorMessage(err),
        });
      }
    }),
  );
}
