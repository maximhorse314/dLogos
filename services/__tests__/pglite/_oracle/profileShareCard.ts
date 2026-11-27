// FROZEN ORACLE (2026-10-21): the speaker share card's page as develop resolved it (c5fd003dc:
// `services/shareCards/resolve.ts` `resolvePage` for `{ page: "speaker" }`, with
// `services/shareLinks/aliases.ts` `findSharedAlias`, `services/appConfig/shareCardCta.ts`
// `getShareCardCta` over `config.ts` `readConfig`, `lib/profile/viewOverride.ts`
// `resolveProfileViewKind`, `lib/share-templates/readOverrides.ts`, `lib/urlAliases/shareLink.ts`
// `shareLinkLabel`, and the zod schemas `schemas/admin-ops/shareOverrides.ts` +
// `schemas/shareCardCta.ts`). Kept only so the parity test proves the refactor returns the same bytes.
// Never import it from app code. See profileOracles.pglite.ts.
import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { appConfigs, profiles, urlAliases } from "@/db/schema";
import type { Db } from "@/db/client";
import { NODE_TYPE_FAN, NODE_TYPE_KOL, NODE_TYPE_THRESHOLD } from "./profileShared";

// ─── schemas/admin-ops/shareOverrides.ts ────────────────────────────────────

const httpUrl = z
  .string()
  .max(2000)
  .refine((v) => v.trim() === "" || /^https?:\/\//i.test(v.trim()), { message: "must be an http(s) URL" });

const CTA_STYLES = ["primary", "gold", "goldOutline", "secondary", "none"] as const;
const CTA_LABEL_MAX = 40;
const ctaLabel = z
  .string()
  .max(200)
  .refine((v) => v.trim().length <= CTA_LABEL_MAX, {
    message: `must be ${CTA_LABEL_MAX} characters or fewer`,
  });
const ctaStyle = z.union([z.enum(CTA_STYLES), z.literal("")]);
const CTA_ALIGNS = ["left", "center"] as const;
const ctaAlign = z.union([z.enum(CTA_ALIGNS), z.literal("")]);
const seoDefaultVariant = z
  .string()
  .max(12)
  .refine((v) => v.trim() === "" || /^[a-z][a-z0-9]{0,11}$/i.test(v.trim()), {
    message: "not a valid variant code",
  });

const ShareOverridesSchema = z
  .object({
    speakerImageUrl: httpUrl.optional(),
    podcastImageUrl: httpUrl.optional(),
    backgroundUrl: httpUrl.optional(),
    sponsorLogoUrl: httpUrl.optional(),
    ctaLabel: ctaLabel.optional(),
    ctaStyle: ctaStyle.optional(),
    ctaAlign: ctaAlign.optional(),
    seoDefaultVariant: seoDefaultVariant.optional(),
  })
  .strict();

// ─── schemas/shareCardCta.ts ────────────────────────────────────────────────

const SHARE_CTA_LABEL_MAX = 40;
const SHARE_CTA_URL_MAX = 200;
const visibleStyles = CTA_STYLES.filter((s) => s !== "none") as [Exclude<(typeof CTA_STYLES)[number], "none">, ...Array<Exclude<(typeof CTA_STYLES)[number], "none">>];

const ShareCtaSettingsSchema = z
  .object({
    enabled: z.boolean().optional(),
    label: z.string().trim().min(1).max(SHARE_CTA_LABEL_MAX).optional(),
    style: z.enum(visibleStyles).optional(),
    align: z.enum(CTA_ALIGNS).optional(),
    url: z
      .string()
      .trim()
      .max(SHARE_CTA_URL_MAX)
      .refine((v) => /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(v), { message: "must be an http(s) URL" })
      .optional(),
  })
  .strict();

const ShareCardCtaConfigSchema = z
  .object({
    defaults: ShareCtaSettingsSchema.default({}),
    templates: z.record(z.string().max(64), ShareCtaSettingsSchema).default({}),
  })
  .strict();

type ShareCardCtaConfig = z.infer<typeof ShareCardCtaConfigSchema>;
const EMPTY_SHARE_CARD_CTA: ShareCardCtaConfig = { defaults: {}, templates: {} };

// ─── services/appConfig/config.ts + shareCardCta.ts (getShareCardCta) ───────

const SHARE_CARD_CTA_KEY = "share_card_cta";

async function readConfigValues(db: Db, keys: readonly string[]): Promise<Record<string, string>> {
  if (keys.length === 0) return {};
  const rows = await db.select({ key: appConfigs.key, value: appConfigs.value }).from(appConfigs).where(inArray(appConfigs.key, [...keys]));
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

function configJson(raw: unknown): unknown {
  if (typeof raw !== "string") return raw ?? null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function readConfig<S extends z.ZodTypeAny>(db: Db, key: string, schema: S, fallback: z.infer<S>): Promise<z.infer<S>> {
  const values = await readConfigValues(db, [key]);
  if (!(key in values)) return fallback;
  const parsed = schema.safeParse(configJson(values[key]));
  return parsed.success ? parsed.data : fallback;
}

const getShareCardCta = (db: Db): Promise<ShareCardCtaConfig> => readConfig(db, SHARE_CARD_CTA_KEY, ShareCardCtaConfigSchema, EMPTY_SHARE_CARD_CTA);

// ─── services/shareLinks/aliases.ts (findSharedAlias) ───────────────────────

interface AliasEntity {
  kind: "nomination" | "podcast" | "speaker";
  podcastId: string | null;
  profileId: string | null;
}

function entityWhere(entity: AliasEntity): SQL {
  return and(
    eq(urlAliases.entityType, entity.kind),
    entity.podcastId ? eq(urlAliases.podcastId, entity.podcastId) : isNull(urlAliases.podcastId),
    entity.profileId ? eq(urlAliases.profileId, entity.profileId) : isNull(urlAliases.profileId),
  )!;
}

const SHARED_ORDER = [desc(sql`${urlAliases.source} = 'admin'`), desc(urlAliases.createdAt), asc(urlAliases.alias)] as const;

async function findSharedAlias(db: Db, entity: AliasEntity): Promise<string | null> {
  const [row] = await db
    .select({ alias: urlAliases.alias })
    .from(urlAliases)
    .where(and(entityWhere(entity), eq(urlAliases.disabled, false)))
    .orderBy(...SHARED_ORDER)
    .limit(1);
  return row?.alias ?? null;
}

// ─── lib/* pure helpers ─────────────────────────────────────────────────────

const SITE_LABEL = "dlogos.xyz";
const shareLinkLabel = (alias: string): string => `${SITE_LABEL}/d/${alias}`;

function overridesFromPageConfig(config: unknown): Record<string, unknown> | null {
  if (!config || typeof config !== "object") return null;
  const value = (config as { share_overrides?: unknown }).share_overrides;
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function resolveProfileViewKind(profile: { page_config?: { view_override?: unknown } | null; node_type?: string | null }): string {
  const override = profile.page_config?.view_override;
  if (override === "speaker") return NODE_TYPE_KOL;
  if (override === "fan") return NODE_TYPE_FAN;
  return profile.node_type === NODE_TYPE_KOL ? NODE_TYPE_KOL : NODE_TYPE_FAN;
}

// ─── services/shareCards/resolve.ts (resolvePage, speaker) ──────────────────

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

async function findPerson(db: Db, slug: string) {
  const [row] = await db.select(PERSON_COLS).from(profiles).where(eq(profiles.slug, slugOf(slug))).limit(1);
  return row?.slug ? row : null;
}

function overridesOf(pageConfig: unknown) {
  const raw = overridesFromPageConfig(pageConfig);
  if (!raw) return null;
  const parsed = ShareOverridesSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

const strip = <T extends { pageConfig: unknown }>(row: T): Omit<T, "pageConfig"> => {
  const { pageConfig: _pageConfig, ...rest } = row;
  return rest;
};

type SpeakerRef = { page: "speaker"; ids: { person: string } };

const empty = (ref: SpeakerRef) => ({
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

/** A speaker's share-card page by their slug; null when there is none or the profile renders as a fan. */
export async function resolveSpeakerPage(db: Db, ref: SpeakerRef) {
  const person = await findPerson(db, ref.ids.person);
  if (!person) return null;
  const [kind] = await db
    .select({ nodeType: profiles.nodeType, followers: profiles.xFollowerCount })
    .from(profiles)
    .where(eq(profiles.id, person.id))
    .limit(1);
  const nodeType = (kind?.nodeType as "kol" | "fan" | null) ?? ((kind?.followers ?? 0) >= NODE_TYPE_THRESHOLD ? NODE_TYPE_KOL : NODE_TYPE_FAN);
  if (resolveProfileViewKind({ page_config: person.pageConfig as never, node_type: nodeType }) !== NODE_TYPE_KOL) return null;
  const [alias, ctaConfig] = await Promise.all([findSharedAlias(db, { kind: "speaker", podcastId: null, profileId: person.id }), getShareCardCta(db)]);
  return {
    ...empty({ page: "speaker", ids: { person: person.slug as string } }),
    person: strip(person),
    overrides: overridesOf(person.pageConfig),
    siteLabel: alias ? shareLinkLabel(alias) : null,
    ctaConfig,
  };
}
