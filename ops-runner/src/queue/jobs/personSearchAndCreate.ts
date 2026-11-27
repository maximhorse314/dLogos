import { isAppError } from "@/lib/errors";
import { callService } from "@/lib/services/callService";
import type { PersonRow } from "@/services/profiles";
import { mintPersonByName } from "@/services/webPeopleSearch";
import { defineBackgroundJob } from "../defineBackgroundJob";
import { indexMadePerson } from "../../services/catalysts";
import { log } from "../../log";

export const PERSON_SEARCH_AND_CREATE_TYPE = "person-search-and-create";

export interface PersonSearchAndCreateBody {
  /** A person's name (e.g. an Airtable guest name) — NOT an X handle. Use the cheaper
   *  X-account path (campaigns/vote) when the handle is already known. */
  query: string;
  force?: boolean;
}

interface PersonSearchAndCreatePayload extends PersonSearchAndCreateBody {
  jobId: string;
}

export interface PersonSearchAndCreateResult {
  created: boolean;
  profile: PersonRow | null;
  existing_candidates?: PersonRow[];
  matched_person_name: string | null;
}

/**
 * Search the web for a person by name and mint their page: the app's `webPeopleSearch.mintPersonByName`
 * (the same search, cache, budget and creation the app's "From the web" uses), taking the top-ranked
 * result since no human is in the loop. Pinned to anthropic: Google's AI Studio refused the droplet's
 * IP (docs/features/ops-runner/tech-debt.md). A person made is indexed for search (the effect).
 *
 * Exported directly (not just via the job) so campaignActivate.ts can call it in-process.
 */
export async function runPersonSearchAndCreate(
  query: string,
  opts: { force?: boolean } = {}
): Promise<PersonSearchAndCreateResult> {
  let minted;
  try {
    ({ data: minted } = await callService(
      mintPersonByName,
      { name: query, force: opts.force, provider: "anthropic", surface: "campaign_ops" },
      (r) => {
        if (r.ok && r.data.create.created && r.data.create.profile) indexMadePerson(r.data.create.profile);
        return {};
      },
    ));
  } catch (error) {
    if (isAppError(error) && error.code === "no_web_results") throw new Error(`person-search-and-create: no web-search match for "${query}"`);
    throw error;
  }
  const created = minted.create;
  if (created.existing_candidates?.length) {
    log.warn("person-search-and-create: name-matched existing candidates, not created", {
      query, candidateCount: created.existing_candidates.length,
    });
  }
  return { ...created, matched_person_name: minted.person.name };
}

export const personSearchAndCreateJob = defineBackgroundJob<PersonSearchAndCreateBody, PersonSearchAndCreatePayload>({
  type: PERSON_SEARCH_AND_CREATE_TYPE,
  concurrency: 3,
  work: async ({ query, force }) => {
    if (!query) return { error: "query is required" };
    try {
      const result = await runPersonSearchAndCreate(query, { force });
      return { result };
    } catch (err) {
      if (isAppError(err) && err.code === "web_people_search_not_configured") {
        return { error: `web search not configured: ${String(err.details?.key ?? "provider key")}` };
      }
      throw err;
    }
  },
});
