import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import { appConfigs, nominationBeneficiaries as nb, podcastNominationMetadata as meta, podcasts, verifiedOrganizations as vo } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields, jsonObject, jsonRows, runBundle, type IdRef } from "@/db/bundle";
import type { ResolvedBeneficiary, VerifiedOrganization } from "@/interfaces/pledge";
import { deriveChosenBy } from "@/lib/pledging/beneficiary";
import { pledgeRequestErrors } from "@/lib/pledging/errors";
import { PLEDGE_DEFAULT_ORGANIZATION_KEY, resolvePledgeDefaultOrganizationId } from "@/services/appConfig/pledgeDefaultBeneficiary";
import { pledgeGatingQuery, resolvePledgeGating } from "@/services/appConfig/pledgeGating";
import { nominationPledgeEnabled, PLEDGE_DEFAULT_ON, sqlNamedColumns } from "@/services/nominations/pageShared";
import { nominationKeys } from "@/services/nominations/pairKeys";
import type { NominationKeys } from "@/services/nominations/types";

/**
 * WHO A NOMINATION'S PLEDGES GO TO, on Drizzle: ONE implementation of the tier rules for both entry
 * points (by ids for the pledge write and the beneficiary read; by slugs for the pages). It replaces
 * the plpgsql copy `get_nomination_page_beneficiary` the slug path used to call (pledging tech debt
 * "beneficiary resolution exists twice").
 *
 * Tiers, first that has rows wins: the nomination's own assignments (1-3, by position), else the
 * show's default set (null nominee), else the configured global default
 * (`app_configs.pledge_default_organization_id`). Every organization must be active and
 * 501(c)(3)-verified at read time (S21); an ineligible one is dropped, and a tier whose every
 * organization is ineligible refuses (it never falls through: the assignment stands).
 */

/** An organization row with `to_jsonb(row)`'s snake_case keys, as `VerifiedOrganization` is typed. */
const ORG_COLUMNS = sqlNamedColumns(vo);

const eligible = and(eq(vo.isActive, true), eq(vo.is501C3Verified, true));

/** An organization as JSON when it is eligible now, else null (the read drops it). */
const eligibleOrganization = sql<VerifiedOrganization | null>`case when ${vo.id} is null then null else ${jsonObject(ORG_COLUMNS)} end`;

/** One tier's assignments, each with its organization when eligible (`nominee` null: the show's default set). */
function tierQuery(db: Db, podcastId: IdRef, nominee: IdRef | null) {
  return db
    .select(
      jsonFields({
        id: nb.id,
        nominee_profile_id: nb.nomineeProfileId,
        organization_name_snapshot: nb.organizationNameSnapshot,
        organization_ein_snapshot: nb.organizationEinSnapshot,
        set_by_role: nb.setByRole,
        position: nb.position,
        chosen_by: nb.chosenBy,
        organization: eligibleOrganization,
      }),
    )
    .from(nb)
    .leftJoin(vo, and(eq(vo.id, nb.organizationId), eligible))
    .where(and(eq(nb.podcastId, podcastId), nominee === null ? isNull(nb.nomineeProfileId) : eq(nb.nomineeProfileId, nominee)));
}

/** The configured default's id as a uuid (trimmed, as `resolvePledgeDefaultOrganizationId` reads it), or null: the candidate the TS rule then confirms. */
const configuredOrganizationId = (configRow: SQL | undefined) =>
  sql`(select case when c.v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then c.v::uuid end from (select regexp_replace(${appConfigs.value}, '^\\s+|\\s+$', '', 'g') as v from ${appConfigs} where ${configRow}) c)`;

interface TierRow {
  id: string;
  nominee_profile_id: string | null;
  organization_name_snapshot: string | null;
  organization_ein_snapshot: string | null;
  set_by_role: string;
  position: number | null;
  chosen_by: string | null;
  organization: VerifiedOrganization | null;
}

export interface BeneficiaryRaw {
  podcast_id: string | null;
  nominee_profile_id: string | null;
  pledge_override: unknown;
  podcast_config: unknown;
  pledge_default_on: unknown;
  own: TierRow[];
  show_default: TierRow[];
  default_config: Array<{ key: string; value: unknown }>;
  default_organizations: VerifiedOrganization[];
}

/**
 * EVERYTHING THE TIERS DECIDE FROM, as bundle columns (`db/bundle.ts`): the pair (by ids, or by the
 * route's slugs resolved in the statement), the nomination's pledging switch inputs, both assignment
 * tiers with their organizations' eligibility, and the global default's config row with its candidate
 * organization. The tier rules stay in TypeScript (`resolveTiers`). Read alone (`readBeneficiaryInputs`)
 * or beside a page's other first pages (the nomination page's section pages).
 */
export function beneficiaryColumns(db: Db, keys: NominationKeys) {
  const pair = and(eq(meta.podcastId, keys.podcastId), eq(meta.nomineeProfileId, keys.nomineeProfileId));
  return {
    podcast_id: sql`(select ${podcasts.id} from ${podcasts} where ${eq(podcasts.id, keys.podcastId)})`.as("podcast_id"),
    nominee_profile_id: sql`${keys.nomineeProfileId}::uuid`.as("nominee_profile_id"),
    pledge_override: sql`(select ${meta.pledgeEnabled} from ${meta} where ${pair} limit 1)`.as("pledge_override"),
    podcast_config: sql`(select ${podcasts.pageConfig} from ${podcasts} where ${eq(podcasts.id, keys.podcastId)})`.as("podcast_config"),
    own: jsonRows<TierRow>(tierQuery(db, keys.podcastId, keys.nomineeProfileId), sql`s.position`).as("own"),
    show_default: jsonRows<TierRow>(tierQuery(db, keys.podcastId, null), sql`s.position`).as("show_default"),
    ...beneficiarySharedColumns(db),
  };
}

/** `beneficiaryColumns`' parts no pair keys: the global default's switch, its config row and its candidate organization. */
function beneficiarySharedColumns(db: Db) {
  const configRow = eq(appConfigs.key, PLEDGE_DEFAULT_ORGANIZATION_KEY);
  return {
    pledge_default_on: PLEDGE_DEFAULT_ON.as("pledge_default_on"),
    default_config: jsonRows(db.select(jsonFields({ key: appConfigs.key, value: appConfigs.value })).from(appConfigs).where(configRow)).as("default_config"),
    default_organizations: jsonRows<VerifiedOrganization>(
      db
        .select(jsonFields(ORG_COLUMNS))
        .from(vo)
        .where(and(eligible, eq(vo.id, configuredOrganizationId(configRow)))),
    ).as("default_organizations"),
  };
}

/** The tiers' inputs in ONE statement (`beneficiaryColumns`). */
async function readBeneficiaryInputs(db: Db, keys: NominationKeys): Promise<BeneficiaryRaw> {
  return (await runBundle(db, beneficiaryColumns(db, keys))) as unknown as BeneficiaryRaw;
}

/** The tiers over one read: the nomination's own set, else the show's, else the global default; null when none yields an eligible organization. */
function resolveTiers(raw: BeneficiaryRaw): ResolvedBeneficiary[] | null {
  const nomineeProfileId = raw.nominee_profile_id ?? null;
  const rows = raw.own.length > 0 ? raw.own : raw.show_default;

  if (rows.length === 0) {
    const id = resolvePledgeDefaultOrganizationId(raw.default_config);
    const organization = id ? (raw.default_organizations.find((o) => String(o.id) === id) ?? null) : null;
    if (!organization) return null;
    return [
      {
        assignment_id: null,
        set_by_role: "admin",
        position: 1,
        chosen_by: "dlogos",
        is_podcast_default: false,
        source: "global_default",
        organization,
        organization_name_snapshot: organization.name,
        organization_ein_snapshot: organization.ein ?? null,
      },
    ];
  }

  const resolved: ResolvedBeneficiary[] = [];
  for (const row of rows) {
    const organization = row.organization;
    if (!organization) continue;
    resolved.push({
      assignment_id: row.id,
      source: (row.nominee_profile_id ?? null) === nomineeProfileId ? "nomination" : "podcast_default",
      set_by_role: row.set_by_role === "podcaster" ? "podcaster" : "admin",
      position: row.position ?? 1,
      chosen_by: deriveChosenBy({ chosen_by: row.chosen_by, set_by_role: row.set_by_role }),
      is_podcast_default: row.nominee_profile_id === null,
      organization,
      organization_name_snapshot: row.organization_name_snapshot ?? organization.name,
      organization_ein_snapshot: row.organization_ein_snapshot ?? organization.ein ?? null,
    });
  }
  return resolved.length > 0 ? resolved : null;
}

/**
 * The nomination's beneficiaries, primary first, in one statement. Throws
 * `pledgeRequestErrors.noBeneficiary` when no tier yields an eligible organization.
 */
export async function resolveBeneficiaries(db: Db, podcastId: string, nomineeProfileId: string | null): Promise<ResolvedBeneficiary[]> {
  const raw = await readBeneficiaryInputs(db, { podcastId, nomineeProfileId: nomineeProfileId ?? sql`null` });
  const resolved = resolveTiers(raw);
  if (resolved) return resolved;
  throw pledgeRequestErrors.noBeneficiary(
    raw.own.length + raw.show_default.length === 0
      ? `No beneficiary assignment for podcast ${podcastId} / nominee ${nomineeProfileId ?? "general"}, and no eligible global default is configured`
      : `Every beneficiary assignment for podcast ${podcastId} / nominee ${nomineeProfileId ?? "general"} points at an organization that is not active and 501c3-verified`,
  );
}

/**
 * By slugs (the nomination page, the nominate flow, the Admin Hub): the same tiers, behind the
 * nomination's pledging switch, in ONE statement that resolves the pair itself (so the page starts it
 * in its first wave). `null` (an outcome, not an error) for an unknown show, a nomination that takes
 * no pledges, or no eligible organization. An unknown nominee slug resolves the show's tiers, as the
 * SQL function did.
 */
export async function findBeneficiariesBySlug(
  db: Db,
  { podcastSlug, nomineeSlug }: { podcastSlug: string; nomineeSlug: string },
): Promise<ResolvedBeneficiary[] | null> {
  return toBeneficiariesBySlug(await readBeneficiaryInputs(db, nominationKeys({ podcastSlug, nomineeSlug })));
}

/** `findBeneficiariesBySlug`'s answer from its inputs (`beneficiaryColumns` over the route's slugs). */
export function toBeneficiariesBySlug(raw: BeneficiaryRaw): ResolvedBeneficiary[] | null {
  if (!raw.podcast_id) return null;
  if (!nominationPledgeEnabled(raw.pledge_override, raw.podcast_config, raw.pledge_default_on)) return null;
  return resolveTiers(raw);
}

/** `beneficiaryColumns` that differ per pair; the rest (the global default's switch, config and organization) is read once. */
const PAIR_COLUMNS = ["podcast_id", "nominee_profile_id", "pledge_override", "podcast_config", "own", "show_default"] as const;
const SHARED_COLUMNS = ["pledge_default_on", "default_config", "default_organizations"] as const;

/**
 * THE PLEDGE OFFER'S FACTS INSIDE A PAGE'S OWN STATEMENT (docs/playbooks/services.md §4, rule 2a): a
 * list's Vote links name the step the flow opens, so the offer rides in the statement that reads the
 * list, never in a read after it (one more wave). Mapped by `toPledgeOfferInput`:
 *
 * - `pledgeOfferPairColumn(db, keys)`: one pair's inputs as a JSON object, correlated on `keys` (a list
 *   row's own ids, a statement's lead pair, or slugs through `nominationKeys`);
 * - `pledgeOfferSharedColumn(db)`: what every pair shares, once per statement (the global default and
 *   the pledging switches, `pledgeGatingQuery`);
 * - `pledgeOffersColumn(db, pairs)`: the pairs a statement already selects (a ranking's CTE), each with
 *   its inputs.
 *
 * The same inputs and rules as `findBeneficiariesBySlug` and `isNominationPledgeEnabledBySlug`
 * (`findPledgeOfferFactsBySlugs` reads through the same columns).
 */
export function pledgeOfferPairColumn(db: Db, keys: NominationKeys): SQL {
  const all = beneficiaryColumns(db, keys);
  return jsonObject(Object.fromEntries(PAIR_COLUMNS.map((name) => [name, all[name].sql])));
}

/** What every pair's offer shares, once per statement (`pledgeOfferPairColumn`). */
export function pledgeOfferSharedColumn(db: Db): SQL {
  const shared = beneficiarySharedColumns(db);
  return jsonObject({ ...Object.fromEntries(SHARED_COLUMNS.map((name) => [name, shared[name].sql])), gating: jsonRows(pledgeGatingQuery(db)) });
}

/**
 * The offers of the pairs a statement already selects (`pairs`: a select of two uuid columns, the show
 * then the nominee, e.g. over a ranking's CTE), as rows `{ podcastId, nomineeProfileId, offer }`, for
 * `toPledgeOffersByPair`.
 */
export function pledgeOffersColumn(db: Db, pairs: SQL): SQL {
  const offer = pledgeOfferPairColumn(db, { podcastId: sql`offer_p.podcast_id`, nomineeProfileId: sql`offer_p.nominee_profile_id` });
  return sql`(select coalesce(json_agg(json_build_object('podcastId', offer_p.podcast_id, 'nomineeProfileId', offer_p.nominee_profile_id, 'offer', ${offer})), '[]'::json) from (${pairs}) as offer_p(podcast_id, nominee_profile_id))`;
}

/** What the journey's pledge offer reads from the database for one pair (`lib/nominate/journeyPledge.ts` adds the host and the saving switch). */
export interface PledgeOfferFacts {
  /** The nomination takes pledges (its own switch, else the show's, else the global default); false for a slug that resolves no one. */
  pledgeEnabled: boolean;
  /** The pair resolves an eligible beneficiary (`findBeneficiariesBySlug`'s tiers). */
  hasBeneficiary: boolean;
}

/** A pair's facts with the saving switch: everything `journeyOffersPledge` reads but the host. */
export interface PledgeOfferInput extends PledgeOfferFacts {
  savingEnabled: boolean;
}

type SharedRaw = Pick<BeneficiaryRaw, (typeof SHARED_COLUMNS)[number]> & { gating?: Array<{ key: string; value: unknown }> };
type PairRaw = Pick<BeneficiaryRaw, (typeof PAIR_COLUMNS)[number]>;

/** One pair's facts from its inputs (both slugs must resolve: `isNominationPledgeEnabledBySlug`'s rule). */
function toPledgeOfferFacts(shared: SharedRaw, pair: PairRaw): PledgeOfferFacts {
  const one: BeneficiaryRaw = { ...pair, pledge_default_on: shared.pledge_default_on, default_config: shared.default_config, default_organizations: shared.default_organizations };
  const resolves = Boolean(one.podcast_id && one.nominee_profile_id);
  return {
    pledgeEnabled: resolves && nominationPledgeEnabled(one.pledge_override, one.podcast_config, one.pledge_default_on),
    hasBeneficiary: (toBeneficiariesBySlug(one)?.length ?? 0) > 0,
  };
}

/** A pair's offer input from the two columns (`pledgeOfferSharedColumn`, `pledgeOfferPairColumn`); null when either is missing. */
export function toPledgeOfferInput(shared: unknown, pair: unknown): PledgeOfferInput | null {
  if (!shared || !pair) return null;
  const s = shared as SharedRaw;
  return { ...toPledgeOfferFacts(s, pair as PairRaw), savingEnabled: resolvePledgeGating(s.gating).savingEnabled };
}

/** `pledgeOffersColumn`'s rows by `${podcastId}:${nomineeProfileId}`. */
export function toPledgeOffersByPair(shared: unknown, rows: unknown): Record<string, PledgeOfferInput> {
  const out: Record<string, PledgeOfferInput> = {};
  for (const row of (rows as Array<{ podcastId: string; nomineeProfileId: string; offer: unknown }> | null) ?? []) {
    const input = toPledgeOfferInput(shared, row.offer);
    if (input) out[`${row.podcastId}:${row.nomineeProfileId}`] = input;
  }
  return out;
}

/**
 * The pledge offer's facts for many pairs by their slugs, in ONE statement (a list's cards, the
 * flow's one pair): each pair's inputs (`pledgeOfferPairColumn`), the shared ones once
 * (`pledgeOfferSharedColumn`). The same inputs and rules as `isNominationPledgeEnabledBySlug` (both
 * slugs must resolve) and `findBeneficiariesBySlug` (`nominationPledgeEnabled`, `toBeneficiariesBySlug`).
 * In the order asked.
 */
export async function findPledgeOfferFactsBySlugs(db: Db, pairs: { podcastSlug: string; nomineeSlug: string }[]): Promise<PledgeOfferFacts[]> {
  if (pairs.length === 0) return [];
  const columns: Record<string, SQL.Aliased> = { shared: pledgeOfferSharedColumn(db).as("shared") };
  pairs.forEach((pair, i) => {
    columns[`p${i}`] = pledgeOfferPairColumn(db, nominationKeys(pair)).as(`p${i}`);
  });
  const raw = (await runBundle(db, columns)) as Record<string, unknown>;
  return pairs.map((_, i) => toPledgeOfferFacts(raw.shared as SharedRaw, raw[`p${i}`] as PairRaw));
}
