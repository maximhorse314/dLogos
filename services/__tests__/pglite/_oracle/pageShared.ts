// FROZEN ORACLE (2026-10-20, base 27a535fe0): the pre-refactor implementation, kept only so the parity test
// (nominationLiveParity.pglite.ts) proves the refactored reads return the same bytes. Never import it from app code.
import { and, eq, getTableColumns, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { appConfigs, podcastNominationMetadata as meta, podcasts, profiles } from "@/db/schema";
import { effectivePledgeEnabled, parsePledgeOverride, showPledgeEnabled } from "@/lib/pledging/pledgeSwitch";
import type { Db } from "@/db/client";
import type { NominationPair, SectionVisibility } from "@/services/nominations/types";

/** The pair's ids, the show's and the nomination's `page_config` and pledging switches, or null when either slug is unknown. */
export async function resolvePageIds(db: Db, pair: NominationPair) {
  const rows = await db
    .select({
      podcastId: podcasts.id,
      nomineeId: profiles.id,
      podcastConfig: podcasts.pageConfig,
      pageConfig: meta.pageConfig,
      pledgeOverride: meta.pledgeEnabled,
      pledgeDefaultOn: PLEDGE_DEFAULT_ON,
    })
    .from(podcasts)
    .innerJoin(profiles, eq(profiles.slug, pair.nomineeSlug))
    .leftJoin(meta, and(eq(meta.podcastId, podcasts.id), eq(meta.nomineeProfileId, profiles.id)))
    .where(eq(podcasts.slug, pair.podcastSlug))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Each default's key resolved against `page_config.sections`: the first entry with that id and a
 * boolean `visible` wins, else the default when it is a boolean, else false (the RPCs' rule).
 */
export function resolveSectionVisibility(defaults: Record<string, unknown>, pageConfig: unknown): SectionVisibility {
  const raw = (pageConfig as { sections?: unknown } | null)?.sections;
  const overrides = Array.isArray(raw) ? (raw as { id?: unknown; visible?: unknown }[]) : [];
  const out: SectionVisibility = {};
  for (const [key, value] of Object.entries(defaults ?? {})) {
    const override = overrides.find((s) => s?.id === key && typeof s.visible === "boolean");
    out[key] = override ? (override.visible as boolean) : typeof value === "boolean" ? value : false;
  }
  return out;
}

/** A jsonb value read as Postgres casts `->>'key'` to boolean (null when absent). */
export function jsonFlag(value: unknown): boolean | null {
  if (value == null) return null;
  const s = String(value).trim().toLowerCase();
  if (["t", "true", "y", "yes", "on", "1"].includes(s)) return true;
  if (["f", "false", "n", "no", "off", "0"].includes(s)) return false;
  return null;
}

/** Every column keyed by its SQL name, so a row comes back with `to_jsonb(row)`'s keys. */
export function sqlNamedColumns(table: PgTable): Record<string, PgColumn> {
  return Object.fromEntries(Object.values(getTableColumns(table) as Record<string, PgColumn>).map((c) => [c.name, c]));
}

/** `app_configs.pledge_enabled_by_default` as the SQL twin reads it: on only for the exact text 'true'. */
export const PLEDGE_DEFAULT_ON = sql<boolean>`coalesce((select ${appConfigs.value} = 'true' from ${appConfigs} where ${appConfigs.key} = 'pledge_enabled_by_default'), false)`;

/**
 * Does this nomination take new pledges? `public.nomination_pledge_enabled`'s rule, through its
 * TypeScript twin (lib/pledging/pledgeSwitch.ts): the nomination's own override, else the show's
 * switch when it is a JSON boolean, else the global default.
 */
export function nominationPledgeEnabled(override: unknown, podcastConfig: unknown, defaultOn: unknown): boolean {
  return effectivePledgeEnabled(showPledgeEnabled(podcastConfig, defaultOn === true), parsePledgeOverride(override));
}
