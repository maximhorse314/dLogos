// FROZEN ORACLE (2026-10-20, base be5e36aca): the pre-refactor nomination case of `resolvePage`
// (services/shareCards/resolve.ts: two waves, six statements), kept only so the parity test
// (shareCards.pglite.ts) proves the one-statement read returns the same page. Never import it from app code.
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { nominationSignatures, podcastNominationMetadata, podcasts, profiles } from "@/db/schema";
import type { ShareImageRef } from "@/lib/share-templates/registry";
import { overridesFromPageConfig } from "@/lib/share-templates/readOverrides";
import type { ShareOverrides } from "@/lib/share-templates/effectiveImages";
import { ShareOverridesSchema } from "@/schemas/admin-ops/shareOverrides";
import { shareLinkLabel } from "@/lib/urlAliases/shareLink";
import { findSharedAlias } from "@/services/shareLinks";
import { getShareCardCta } from "@/services/appConfig/shareCardCta";
import type { ResolvedPage } from "@/services/shareCards/types";

const slugOf = (v: string) => v.trim().toLowerCase();

const PERSON_COLS = {
  id: profiles.id,
  slug: profiles.slug,
  xHandle: profiles.xHandle,
  firstName: profiles.firstName,
  lastName: profiles.lastName,
  username: profiles.username,
  imageUrl: profiles.imageUrl,
  pageConfig: profiles.pageConfig,
};
const PODCAST_COLS = { id: podcasts.id, slug: podcasts.slug, name: podcasts.name, imageUrl: podcasts.imageUrl, pageConfig: podcasts.pageConfig };

async function findPodcast(db: Db, slug: string) {
  const [row] = await db.select(PODCAST_COLS).from(podcasts).where(eq(podcasts.slug, slugOf(slug))).limit(1);
  return row?.slug ? { ...row, name: row.name ?? row.slug } : null;
}

async function findPerson(db: Db, slug: string) {
  const [row] = await db.select(PERSON_COLS).from(profiles).where(eq(profiles.slug, slugOf(slug))).limit(1);
  return row?.slug ? row : null;
}

function overridesOf(pageConfig: unknown): ShareOverrides | null {
  const raw = overridesFromPageConfig(pageConfig);
  if (!raw) return null;
  const parsed = ShareOverridesSchema.safeParse(raw);
  return parsed.success ? (parsed.data as ShareOverrides) : null;
}

const strip = <T extends { pageConfig: unknown }>(row: T): Omit<T, "pageConfig"> => {
  const { pageConfig: _pageConfig, ...rest } = row;
  return rest;
};

export async function resolveNominationPage(db: Db, ref: Extract<ShareImageRef, { page: "nomination" }>): Promise<ResolvedPage | null> {
  const [podcast, person] = await Promise.all([findPodcast(db, ref.ids.podcast), findPerson(db, ref.ids.person)]);
  if (!podcast || !person) return null;
  const [[meta], [count], alias, ctaConfig] = await Promise.all([
    db
      .select({ customTitle: podcastNominationMetadata.customTitle, pageConfig: podcastNominationMetadata.pageConfig })
      .from(podcastNominationMetadata)
      .where(and(eq(podcastNominationMetadata.podcastId, podcast.id), eq(podcastNominationMetadata.nomineeProfileId, person.id)))
      .limit(1),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(nominationSignatures)
      .where(and(eq(nominationSignatures.podcastId, podcast.id), eq(nominationSignatures.nomineeProfileId, person.id))),
    findSharedAlias(db, { kind: "nomination", podcastId: podcast.id, profileId: person.id }),
    getShareCardCta(db),
  ]);
  if (!meta && !Number(count?.n)) return null;
  if ((meta?.pageConfig as { hidden?: boolean } | null)?.hidden === true) return null;
  return {
    ref: { page: "nomination", ids: { podcast: podcast.slug, person: person.slug } },
    podcast: strip(podcast),
    person: strip(person),
    overrides: overridesOf(meta?.pageConfig),
    siteLabel: alias ? shareLinkLabel(alias) : null,
    customTitle: meta?.customTitle ?? null,
    ctaConfig,
    episode: null,
    poll: null,
  };
}
