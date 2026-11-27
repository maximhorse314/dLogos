import { after } from "next/server";
import { reportError } from "@/lib/errors";
import type { TaxonomySubject } from "@/services/seeding";

/**
 * Fire-and-forget during SSR: a page missing its categories/tags asks ops-runner to seed
 * them, after the response is sent. Decided from the row the page already read, so a page
 * that has its taxonomy sends nothing. What the Pages routes did from the browser
 * (hooks/useAutoSeedMissingInfo), moved to the server so a crawler's visit counts too.
 *
 * The decision and the call both run inside `after()`, their services imported there: the seeding
 * barrel (prompts, schemas) was otherwise evaluated by every page's first render on a cold instance.
 *
 * ops-runner dedupes an ensure already in flight and enforces the app_configs seeding
 * guardrails itself (runScopedSeeding), so repeat visits and non-prod are safe.
 */
export function seedMissingTaxonomy(subject: TaxonomySubject): void {
  after(async () => {
    try {
      const { taxonomySeedRequest } = await import("@/services/seeding");
      const request = taxonomySeedRequest(subject);
      if (!request) return;
      const { submitSeedingEnsure } = await import("@/services/opsRunner");
      await submitSeedingEnsure(request);
    } catch (err) {
      reportError(err, { where: `${subject.scope} taxonomy seed` });
    }
  });
}
