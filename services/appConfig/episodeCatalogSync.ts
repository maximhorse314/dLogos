import type { Db } from "@/db/client";
import { reportError } from "@/lib/errors";
import { readConfigValues } from "./config";

/**
 * The read-path episode catalog sync's switch (`app_configs.episode_catalog_sync_mode`), read by
 * `refreshEpisodeCatalog` before its claim. Seeded `off` by
 * `20261030100000_episode_catalog_sync_mode_off.sql`, which holds the why and the SQL to turn it on.
 *   on   a page visit refreshes a due catalog (a missing row too: PGlite and any database the
 *        migration has not reached; every migrated environment, local and previews included, starts off)
 *   off  a page visit writes nothing
 * Parsed like the search sync's switch (`scripts/search-sync/switch.mjs`): an unknown value is `off`.
 * A read error is `off` too (and reported): the switch exists to shed load, so a database that
 * cannot answer is not asked to sync.
 */

export const EPISODE_CATALOG_SYNC_MODE_KEY = "episode_catalog_sync_mode";

export type EpisodeCatalogSyncMode = "on" | "off";

/** The mode for a stored value (`undefined` or `null` when the row is missing). */
export function parseEpisodeCatalogSyncMode(value: string | null | undefined): EpisodeCatalogSyncMode {
  if (value === null || value === undefined) return "on";
  return value.trim().toLowerCase() === "on" ? "on" : "off";
}

export async function getEpisodeCatalogSyncMode(db: Db): Promise<EpisodeCatalogSyncMode> {
  try {
    const values = await readConfigValues(db, [EPISODE_CATALOG_SYNC_MODE_KEY]);
    return parseEpisodeCatalogSyncMode(values[EPISODE_CATALOG_SYNC_MODE_KEY]);
  } catch (error) {
    reportError(error, { where: "episode catalog sync switch read" });
    return "off";
  }
}
