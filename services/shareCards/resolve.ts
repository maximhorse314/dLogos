/**
 * Requests → resolved images, with no drawing: the page's rows and canonical
 * slugs, its static facts, each image's one storage key and URL.
 *
 * Cheap (a few indexed reads, no canvas), so the actions and the og:image
 * resolver run it on the request path; the draw route runs it again before it
 * draws. Pages are named by SLUGS only (podcast, guest/profile, episode within its
 * podcast, poll) and a fan by their profile slug: never an X handle, an id or an
 * email. Every address is deterministic (`shareImagePath`), so a redraw overwrites it.
 */
import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  appConfigs,
  episodes,
  nominationBoosts,
  nominationSignatures,
  podcastNominationMetadata,
  podcastPledges,
  podcasts,
  profiles,
  verifiedOrganizations,
} from "@/db/schema";
import {
  SHARE_PAGES,
  cleanShareSubject,
  publicShareImageUrl,
  shareImageEntry,
  shareImagePath,
  shareLinkToken,
  type ShareImageRef,
  type ShareImageRequest,
} from "@/lib/share-templates/registry";
import type { ProbeStat } from "@/lib/share-templates/probe";
import { overridesFromPageConfig } from "@/lib/share-templates/readOverrides";
import type { ShareOverrides } from "@/lib/share-templates/effectiveImages";
import { ShareOverridesSchema } from "@/schemas/admin-ops/shareOverrides";
import { shareLinkLabel } from "@/lib/urlAliases/shareLink";
import { sharedAliasQuery } from "@/services/shareLinks";
import { jsonFields, jsonOne, runBundle } from "@/db/bundle";
import type { PgColumn } from "drizzle-orm/pg-core";
import { SITE_LABEL } from "@/lib/share-templates/shared/copy";
import { organizationLogoUrl } from "@/lib/pledging/organizationLogo";
import { parseShareCardCta, SHARE_CARD_CTA_KEY } from "@/services/appConfig/shareCardCta";
import { getPublicPollWith } from "@/services/polls";
import { resolveNodeType, resolveProfileViewKind } from "@/lib/profile/viewOverride";
import { hasPublicAppearance } from "@/services/podcastIndex/appearances";
import { NODE_TYPE_KOL } from "@/constants";
import { bareHandle, personName as fullName } from "@/services/profiles/identity";
import { logEvent } from "@/lib/errors";
import type { FanRow, PersonRow, PodcastRow, ResolvedPage, ResolvedShareImage } from "./types";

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

type WithConfig<T> = T & { pageConfig: unknown };

async function podcastWhere(db: Db, where: ReturnType<typeof eq>): Promise<WithConfig<PodcastRow> | null> {
  const [row] = await db.select(PODCAST_COLS).from(podcasts).where(where).limit(1);
  return row?.slug ? { ...row, name: row.name ?? row.slug } : null;
}

/** The stored overrides, re-validated the way the public read does: a blob that drifted is ignored, not drawn. */
function overridesOf(pageConfig: unknown): ShareOverrides | null {
  const raw = overridesFromPageConfig(pageConfig);
  if (!raw) return null;
  const parsed = ShareOverridesSchema.safeParse(raw);
  return parsed.success ? (parsed.data as ShareOverrides) : null;
}

/**
 * The site-wide CTA config every card layers under its own, as a bundle column beside the page's entity
 * read (the raw stored value; map it with `services/appConfig` `parseShareCardCta`, the config reader's parse).
 */
const ctaColumn = (key: string) => sql<string | null>`(select ${appConfigs.value} from ${appConfigs} where ${eq(appConfigs.key, SHARE_CARD_CTA_KEY)})`.as(key);

/** The name a card prints: first and last, else the username, else the X handle, else the slug. */
export function personName(p: Pick<PersonRow, "firstName" | "lastName" | "username" | "xHandle" | "slug">): string {
  return fullName(p.firstName, p.lastName) || p.username || bareHandle(p.xHandle) || p.slug;
}

const strip = <T extends { pageConfig: unknown }>(row: T): Omit<T, "pageConfig"> => {
  const { pageConfig: _pageConfig, ...rest } = row;
  return rest;
};

const empty = (ref: ShareImageRef): ResolvedPage => ({
  ref,
  podcast: null,
  person: null,
  overrides: null,
  siteLabel: null,
  customTitle: null,
  ctaConfig: null,
  episode: null,
  poll: null,
});

/** What `nominationFactsColumns` reads, as a bundle row carries it. */
export interface NominationFactsRaw {
  podcast: WithConfig<PodcastRow> | null;
  person: WithConfig<PersonRow> | null;
  meta: { customTitle: string | null; pageConfig: unknown } | null;
  /** Whether the pair has a signature (`exists`: it stops at the first, where a count read them all). */
  signed: boolean | null;
  alias: string | null;
  cta: string | null;
}

/**
 * A nomination's card facts by its slugs, as bundle columns (`db/bundle.ts`): the show and person rows,
 * the pair's page row and whether it has a signature, its share link alias and the site-wide CTA config. The
 * pair's ids are resolved inside the statement, so a page reads these in its first wave: alone
 * (`resolvePage`) or beside its own entity read (the nomination page's core, `getNominationPageEntity`;
 * the catalyst page's head, `getCatalystPageHead`, whose slugs are an expression over its own rows).
 * Map the row with `toNominationPage`.
 */
export function nominationFactsColumns(db: Db, podcastSlugIn: string | SQL, personSlugIn: string | SQL) {
  // A slug the statement resolves itself (the catalyst page's lead nomination) is canonical already.
  const podcastSlug = typeof podcastSlugIn === "string" ? slugOf(podcastSlugIn) : podcastSlugIn;
  const personSlug = typeof personSlugIn === "string" ? slugOf(personSlugIn) : personSlugIn;
  const podcastId = sql`(select ${podcasts.id} from ${podcasts} where ${eq(podcasts.slug, podcastSlug)})`;
  const personId = sql`(select ${profiles.id} from ${profiles} where ${eq(profiles.slug, personSlug)})`;
  const pair = (podcastCol: PgColumn, personCol: PgColumn) => and(eq(podcastCol, podcastId), eq(personCol, personId));
  return {
    podcast: jsonOne<WithConfig<PodcastRow>>(db.select(jsonFields(PODCAST_COLS)).from(podcasts).where(eq(podcasts.slug, podcastSlug)).limit(1)).as("podcast"),
    person: jsonOne<WithConfig<PersonRow>>(db.select(jsonFields(PERSON_COLS)).from(profiles).where(eq(profiles.slug, personSlug)).limit(1)).as("person"),
    meta: jsonOne<{ customTitle: string | null; pageConfig: unknown }>(
      db
        .select(jsonFields({ customTitle: podcastNominationMetadata.customTitle, pageConfig: podcastNominationMetadata.pageConfig }))
        .from(podcastNominationMetadata)
        .where(pair(podcastNominationMetadata.podcastId, podcastNominationMetadata.nomineeProfileId))
        .limit(1),
    ).as("meta"),
    signed: sql<boolean>`exists (select 1 from ${nominationSignatures} where ${pair(nominationSignatures.podcastId, nominationSignatures.nomineeProfileId)})`.as("signed"),
    alias: sql<string | null>`(${sharedAliasQuery(db, { kind: "nomination", podcastId, profileId: personId })})`.as("alias"),
    cta: ctaColumn("cta"),
  };
}

/**
 * A nomination's page from its facts (`nominationFactsColumns`). Null when the show or the person does
 * not exist, the two are not a pair (no signature and no page), or the page is hidden.
 */
export function toNominationPage(row: NominationFactsRaw): ResolvedPage | null {
  const podcast = row.podcast?.slug ? { ...row.podcast, name: row.podcast.name ?? row.podcast.slug } : null;
  const person = row.person?.slug ? row.person : null;
  if (!podcast || !person) return null;
  const meta = row.meta;
  // A show and a person that both exist are not a pair without a signature or a page.
  if (!meta && !row.signed) return null;
  if ((meta?.pageConfig as { hidden?: boolean } | null)?.hidden === true) return null;
  return {
    ...empty({ page: "nomination", ids: { podcast: podcast.slug, person: person.slug } }),
    podcast: strip(podcast),
    person: strip(person),
    overrides: overridesOf(meta?.pageConfig),
    siteLabel: row.alias ? shareLinkLabel(row.alias) : null,
    customTitle: meta?.customTitle ?? null,
    ctaConfig: parseShareCardCta(row.cta),
  };
}

/** What `podcastFactsColumns` reads, as a bundle row carries it. */
export interface PodcastFactsRaw {
  podcast: WithConfig<PodcastRow> | null;
  cta: string | null;
}

/**
 * A podcast page's og facts (builder: bundle columns `podcast`, `cta`): the show's row by its slug and
 * the site-wide CTA config, so a page reads them beside its own entity read (the podcast page's entity
 * statement). Map with `toPodcastPage`.
 */
export function podcastFactsColumns(db: Db, podcastSlugIn: string) {
  return {
    podcast: jsonOne<WithConfig<PodcastRow>>(db.select(jsonFields(PODCAST_COLS)).from(podcasts).where(eq(podcasts.slug, slugOf(podcastSlugIn))).limit(1)).as("podcast"),
    cta: ctaColumn("cta"),
  };
}

export function toPodcastPage(row: PodcastFactsRaw): ResolvedPage | null {
  const podcast = row.podcast?.slug ? { ...row.podcast, name: row.podcast.name ?? row.podcast.slug } : null;
  if (!podcast) return null;
  return {
    ...empty({ page: "podcast", ids: { podcast: podcast.slug } }),
    podcast: strip(podcast),
    overrides: overridesOf(podcast.pageConfig),
    // The show's cards print the show's own page, not its /d/ alias.
    siteLabel: `${SITE_LABEL}/podcasts/${podcast.slug}`,
    ctaConfig: parseShareCardCta(row.cta),
  };
}

/** What `speakerFactsColumns` reads, as a bundle row carries it. */
export interface SpeakerFactsRaw {
  og_person: (WithConfig<PersonRow> & { nodeType: string | null; followers: number | null; appeared: boolean | null }) | null;
  og_alias: string | null;
  og_cta: string | null;
}

/**
 * A speaker's card facts by their profile slug, as bundle columns (`db/bundle.ts`): the person row with
 * what their view is decided from, their share link alias and the site-wide CTA config, in the
 * statement's first wave (the id resolved inside it): alone (`resolvePage`) or beside the profile page's
 * own entity read (`getProfilePageEntity`). Map the row with `toSpeakerPage`.
 */
export function speakerFactsColumns(db: Db, personSlugIn: string) {
  const personSlug = slugOf(personSlugIn);
  const personId = sql`(select ${profiles.id} from ${profiles} where ${eq(profiles.slug, personSlug)})`;
  return {
    og_person: jsonOne(
      db
        .select(jsonFields({ ...PERSON_COLS, nodeType: profiles.nodeType, followers: profiles.xFollowerCount, appeared: hasPublicAppearance(personId) }))
        .from(profiles)
        .where(eq(profiles.slug, personSlug))
        .limit(1),
    ).as("og_person"),
    og_alias: sql<string | null>`(${sharedAliasQuery(db, { kind: "speaker", podcastId: null, profileId: personId })})`.as("og_alias"),
    og_cta: ctaColumn("og_cta"),
  };
}

/**
 * A speaker's page from their facts (`speakerFactsColumns`). Null when nobody has the slug, or the
 * profile renders as a fan (a fan's profile has no speaker card: the page shows a fan their photo; the
 * same rule the profile page decides its view with, so no caller can mint one for a non-speaker).
 */
export function toSpeakerPage(row: SpeakerFactsRaw): ResolvedPage | null {
  const found = row.og_person?.slug ? row.og_person : null;
  if (!found) return null;
  const { nodeType: stored, followers, appeared, ...person } = found;
  const nodeType = resolveNodeType({ nodeType: stored, followers, appeared });
  if (resolveProfileViewKind({ page_config: person.pageConfig as never, node_type: nodeType }) !== NODE_TYPE_KOL) return null;
  return {
    ...empty({ page: "speaker", ids: { person: person.slug } }),
    person: strip(person),
    overrides: overridesOf(person.pageConfig),
    siteLabel: row.og_alias ? shareLinkLabel(row.og_alias) : null,
    ctaConfig: parseShareCardCta(row.og_cta),
  };
}

/** What `episodeFactsColumns` reads, as a bundle row carries it. */
export interface EpisodeFactsRaw {
  podcast: WithConfig<PodcastRow> | null;
  episode: { id: string; slug: string; title: string; imageUrl: string | null } | null;
  cta: string | null;
}

/**
 * An episode's card facts by its show's slug and its own (unique within the show), as bundle columns:
 * the show's row, the episode's (the show's id resolved inside the statement) and the site-wide CTA
 * config, in one statement. Map the row with `toEpisodePage`.
 */
export function episodeFactsColumns(db: Db, podcastSlugIn: string, episodeSlugIn: string) {
  const podcastSlug = slugOf(podcastSlugIn);
  const podcastId = sql`(select ${podcasts.id} from ${podcasts} where ${eq(podcasts.slug, podcastSlug)})`;
  return {
    podcast: jsonOne<WithConfig<PodcastRow>>(db.select(jsonFields(PODCAST_COLS)).from(podcasts).where(eq(podcasts.slug, podcastSlug)).limit(1)).as("podcast"),
    episode: jsonOne(
      db
        .select(jsonFields({ id: episodes.id, slug: episodes.slug, title: episodes.title, imageUrl: episodes.imageUrl }))
        .from(episodes)
        .where(and(eq(episodes.podcastId, podcastId), eq(episodes.slug, slugOf(episodeSlugIn))))
        .limit(1),
    ).as("episode"),
    cta: ctaColumn("cta"),
  };
}

/** An episode's page from its facts (`episodeFactsColumns`). Null when the show or the episode does not exist. */
export function toEpisodePage(row: EpisodeFactsRaw): ResolvedPage | null {
  const podcast = row.podcast?.slug ? { ...row.podcast, name: row.podcast.name ?? row.podcast.slug } : null;
  if (!podcast || !row.episode?.slug) return null;
  const { id, slug, title, imageUrl } = row.episode;
  return {
    ...empty({ page: "episode", ids: { podcast: podcast.slug, episode: slug } }),
    podcast: strip(podcast),
    episode: { id, title, imageUrl },
    ctaConfig: parseShareCardCta(row.cta),
  };
}

/**
 * The page a request names, by its slugs, resolved to its rows and canonical
 * slugs. Null when it does not exist (or is a hidden nomination, or a fan's
 * profile asked for as a speaker): nothing is drawn for it.
 */
export async function resolvePage(db: Db, ref: ShareImageRef): Promise<ResolvedPage | null> {
  switch (ref.page) {
    case "nomination":
      return toNominationPage((await runBundle(db, nominationFactsColumns(db, ref.ids.podcast, ref.ids.person))) as unknown as NominationFactsRaw);
    case "podcast":
      return toPodcastPage((await runBundle(db, podcastFactsColumns(db, ref.ids.podcast))) as unknown as PodcastFactsRaw);
    case "speaker":
      return toSpeakerPage((await runBundle(db, speakerFactsColumns(db, ref.ids.person))) as unknown as SpeakerFactsRaw);
    case "episode":
      return toEpisodePage((await runBundle(db, episodeFactsColumns(db, ref.ids.podcast, ref.ids.episode))) as unknown as EpisodeFactsRaw);
    case "poll": {
      // One statement: the poll's bundle with the CTA config beside it.
      const { poll, extra } = await getPublicPollWith(db, slugOf(ref.ids.poll), { cta: ctaColumn("cta") });
      const ctaConfig = parseShareCardCta(extra.cta);
      if (!poll) return null;
      const subject = poll.subject;
      return {
        ...empty({ page: "poll", ids: { poll: poll.slug } }),
        poll: {
          slug: poll.slug,
          question: poll.question,
          subject: subject?.name ?? null,
          room: subject?.type === "nomination" ? (subject.podcastName ?? null) : null,
          options: poll.options.slice(0, 3).map((o) => o.label),
        },
        ctaConfig,
      };
    }
  }
}

/** "Jane Doe" → "Jane D.": how the cards list a backer or a voter by name. */
function publicName(full: string | null | undefined): string | null {
  const [first, ...rest] = (full ?? "").trim().split(/\s+/);
  if (!first) return null;
  const initial = rest.join(" ").charAt(0);
  return initial ? `${first} ${initial}.` : first;
}

/**
 * One fan of a nomination, by their profile slug (the signer's `profiles.slug`): their own
 * public facts, their pledge and their boosts on the pair. Null when that profile has not
 * signed the pair.
 */
export async function resolveFan(db: Db, page: ResolvedPage, fanSlug: string): Promise<FanRow | null> {
  if (page.ref.page !== "nomination" || !page.podcast || !page.person) return null;
  const slug = cleanShareSubject(fanSlug);
  if (!slug) return null;
  const [sig] = await db
    .select({
      email: nominationSignatures.email,
      firstName: nominationSignatures.firstName,
      lastName: nominationSignatures.lastName,
      displayName: nominationSignatures.displayName,
      isPublic: nominationSignatures.isPublic,
      comment: nominationSignatures.comment,
      signatureNumber: nominationSignatures.signatureNumber,
      signerImage: profiles.imageUrl,
    })
    .from(nominationSignatures)
    .innerJoin(profiles, eq(profiles.id, nominationSignatures.signerId))
    .where(
      and(
        eq(profiles.slug, slug),
        eq(nominationSignatures.podcastId, page.podcast.id),
        eq(nominationSignatures.nomineeProfileId, page.person.id),
      ),
    )
    .orderBy(desc(nominationSignatures.createdAt))
    .limit(1);
  if (!sig) return null;
  const email = sig.email.trim().toLowerCase();
  // Best-effort, like every count a card states: a money read that fails is not a fact, so the
  // pledge and boost cards are withheld rather than drawn from a guess.
  const quiet = <T>(q: Promise<T[]>): Promise<T[]> =>
    q.catch((error: unknown) => {
      logEvent("warn", "share cards: a fan's money read failed", { error: (error as Error)?.message ?? String(error) });
      return [];
    });
  const [[pledge], [boost]] = await Promise.all([
    quiet(
      db
        .select({
          amountCents: podcastPledges.totalAmountCents,
          organizationName: podcastPledges.recipientOrganizationNameSnapshot,
          logo: verifiedOrganizations.imageUrl,
        })
        .from(podcastPledges)
        .leftJoin(verifiedOrganizations, eq(verifiedOrganizations.id, podcastPledges.recipientOrganizationId))
        .where(
          and(
            eq(podcastPledges.podcastId, page.podcast.id),
            eq(podcastPledges.nomineeProfileId, page.person.id),
            eq(podcastPledges.status, "confirmed"),
            sql`lower(${podcastPledges.customerEmail}) = ${email}`,
          ),
        )
        .orderBy(desc(podcastPledges.createdAt))
        .limit(1),
    ),
    quiet(
      db
        .select({ cents: sql<number | null>`sum(${nominationBoosts.amountCents})::int` })
        .from(nominationBoosts)
        .where(
          and(
            eq(nominationBoosts.podcastId, page.podcast.id),
            eq(nominationBoosts.nomineeProfileId, page.person.id),
            eq(nominationBoosts.status, "paid"),
            sql`lower(${nominationBoosts.email}) = ${email}`,
          ),
        ),
    ),
  ]);
  const named = sig.isPublic !== false ? publicName(sig.displayName || `${sig.firstName} ${sig.lastName}`) : null;
  return {
    slug,
    email,
    publicName: named,
    imageUrl: named ? (sig.signerImage ?? null) : null,
    comment: sig.isPublic !== false ? (sig.comment?.trim() || null) : null,
    signatureNumber: sig.signatureNumber ?? null,
    pledge: pledge
      ? { amountCents: pledge.amountCents, organizationName: pledge.organizationName ?? null, organizationLogoUrl: organizationLogoUrl(pledge.logo) }
      : null,
    boostCents: boost?.cents ? Number(boost.cents) : null,
  };
}

/**
 * Should the image be drawn: it is missing, or it states live counts (`refresh: { maxAgeSeconds }`)
 * and the stored object is older than that. An unknown answer (storage down) draws nothing.
 */
export function isDue(request: ShareImageRequest, stat: ProbeStat, now: number): boolean {
  if (stat.state === "missing") return true;
  if (stat.state !== "exists") return false;
  const refresh = shareImageEntry(request.image).refresh;
  return refresh !== "never" && stat.modifiedAt !== null && now - stat.modifiedAt > refresh.maxAgeSeconds * 1000;
}

/** The canonical request for a page (its slugs), keeping the entry, theme and subject. */
export function canonicalRequest(page: ResolvedPage, request: ShareImageRequest): ShareImageRequest {
  return {
    ref: page.ref,
    image: request.image,
    theme: shareImageEntry(request.image).dark ? (request.theme ?? "light") : "light",
    ...(request.fan ? { fan: cleanShareSubject(request.fan) ?? undefined } : null),
    ...(request.param ? { param: cleanShareSubject(request.param) ?? undefined } : null),
  };
}

/**
 * Where an image is: its one key, URL and link token. Null when it cannot be
 * addressed (a preview entry, a missing subject, a fan entry without its fan).
 */
export function locate(page: ResolvedPage, request: ShareImageRequest, fan: FanRow | null): ResolvedShareImage | null {
  const req = canonicalRequest(page, request);
  const entry = shareImageEntry(req.image);
  if (entry.page !== page.ref.page || entry.role === "preview") return null;
  if (entry.scope === "fan" && !fan) return null;
  const path = shareImagePath(req);
  const url = path ? publicShareImageUrl(path) : null;
  if (!path || !url) return null;
  return { request: req, path, url, token: shareLinkToken(req) };
}

/** True when the page reads a `?t=` at all (else a link never carries one). */
export function pageReadsT(ref: ShareImageRef): boolean {
  return SHARE_PAGES[ref.page].readsT;
}

/** A profile's slug by its id (the signed-in viewer's, for the fan-card owner check), or null. */
export async function profileSlugById(db: Db, profileId: string): Promise<string | null> {
  const [row] = await db.select({ slug: profiles.slug }).from(profiles).where(eq(profiles.id, profileId)).limit(1);
  return row?.slug ?? null;
}

/** A page the Admin Hub names by ids, as the registry names it: by its slugs. Null when a row is missing. */
export async function shareImageRefByIds(
  db: Db,
  ids: { kind: "podcast" | "speaker" | "nomination"; podcastId?: string; profileId?: string },
): Promise<ShareImageRef | null> {
  const [podcast, person] = await Promise.all([
    ids.podcastId ? podcastWhere(db, eq(podcasts.id, ids.podcastId)) : null,
    ids.profileId ? profileSlugById(db, ids.profileId) : null,
  ]);
  if (ids.kind === "podcast") return podcast ? { page: "podcast", ids: { podcast: podcast.slug } } : null;
  if (ids.kind === "speaker") return person ? { page: "speaker", ids: { person } } : null;
  return podcast && person ? { page: "nomination", ids: { podcast: podcast.slug, person } } : null;
}
