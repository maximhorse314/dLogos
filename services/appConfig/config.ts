import { inArray } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "@/db/client";
import { appConfigs } from "@/db/schema";

/**
 * THE ONE `app_configs` READER (service map X7). Every setting is a variant that fixes its key,
 * its parse and its fallback; nothing else reads the table.
 *
 * - `readConfigValues` is the core: the raw text of the asked keys in one query (a missing key is
 *   absent from the result). A driver error throws (`callService` reports it); a variant decides
 *   whether its setting fails safe.
 * - `readConfig` reads one JSON-valued key through its schema: a missing row or a value the
 *   schema refuses is the fallback.
 */

export async function readConfigValues(db: Db, keys: readonly string[]): Promise<Record<string, string>> {
  if (keys.length === 0) return {};
  const rows = await db.select({ key: appConfigs.key, value: appConfigs.value }).from(appConfigs).where(inArray(appConfigs.key, [...keys]));
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

/** A stored text value as JSON (a value that is not JSON is null). */
export function configJson(raw: unknown): unknown {
  if (typeof raw !== "string") return raw ?? null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** One JSON-valued key through `schema`; the fallback when the row is missing or malformed. */
export async function readConfig<S extends z.ZodTypeAny>(db: Db, key: string, schema: S, fallback: z.infer<S>): Promise<z.infer<S>> {
  const values = await readConfigValues(db, [key]);
  if (!(key in values)) return fallback;
  const parsed = schema.safeParse(configJson(values[key]));
  return parsed.success ? parsed.data : fallback;
}

/** Writes one key (JSON-encoded unless already text). The only `app_configs` writer. */
export async function writeConfig(db: Db, key: string, value: unknown): Promise<void> {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  await db
    .insert(appConfigs)
    .values({ key, value: text })
    .onConflictDoUpdate({ target: appConfigs.key, set: { value: text, updatedAt: new Date().toISOString() } });
}
