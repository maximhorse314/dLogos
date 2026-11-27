// The one `app_configs` reader (service map X7) and its variants against real SQL (PGlite):
// readConfig, the seeding guardrails, the share-card CTA and the polls settings. `npm run test:pglite`.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { inArray } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import type { Db } from "@/db/client";
import { appConfigs } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import { z } from "zod";
import { getPollsSettings, getSeedingGuardrails, getShareCardCta, readConfig, readConfigValues, saveShareCardCta, SHARE_CARD_CTA_KEY, POLLS_SETTINGS_KEY, DEFAULT_POLLS_SETTINGS } from "@/services/appConfig";

const KEYS = ["environment", "admin_management_disabled", "ops_runner_seeding_debug", SHARE_CARD_CTA_KEY, POLLS_SETTINGS_KEY, "p8_test_json"];
const brokenDb = { select() { throw new Error("db down"); } } as unknown as Db;

async function put(rows: Array<{ key: string; value: string }>) {
  const db = await getDemoDb();
  await db.delete(appConfigs).where(inArray(appConfigs.key, KEYS));
  if (rows.length) await db.insert(appConfigs).values(rows);
  return db;
}

beforeEach(async () => {
  await put([]);
});

test("readConfigValues returns only the asked keys that exist", async () => {
  const db = await put([{ key: "environment", value: "testnet" }]);
  assert.deepEqual(await readConfigValues(db, ["environment", "admin_management_disabled"]), { environment: "testnet" });
  assert.deepEqual(await readConfigValues(db, []), {});
});

test("readConfig: missing and malformed rows are the fallback, a valid row is parsed", async () => {
  const schema = z.object({ n: z.number() });
  let db = await put([]);
  assert.deepEqual(await readConfig(db, "p8_test_json", schema, { n: 0 }), { n: 0 });
  db = await put([{ key: "p8_test_json", value: "not json" }]);
  assert.deepEqual(await readConfig(db, "p8_test_json", schema, { n: 0 }), { n: 0 });
  db = await put([{ key: "p8_test_json", value: JSON.stringify({ n: 7 }) }]);
  assert.deepEqual(await readConfig(db, "p8_test_json", schema, { n: 0 }), { n: 7 });
});

test("guardrails: production ignores every stored flag", async () => {
  const db = await put([
    { key: "environment", value: "production" },
    { key: "admin_management_disabled", value: "true" },
    { key: "ops_runner_seeding_debug", value: "true" },
  ]);
  assert.deepEqual(await getSeedingGuardrails(db), { environment: "production", adminManagementDisabled: false, opsRunnerSeedingDebug: false });
});

test("guardrails: non-prod defaults to debug + admin enabled; stored flags override", async () => {
  let db = await put([{ key: "environment", value: "testnet" }]);
  assert.deepEqual(await getSeedingGuardrails(db), { environment: "testnet", adminManagementDisabled: false, opsRunnerSeedingDebug: true });
  db = await put([
    { key: "environment", value: "testnet" },
    { key: "ops_runner_seeding_debug", value: "FALSE" },
    { key: "admin_management_disabled", value: "true" },
  ]);
  assert.deepEqual(await getSeedingGuardrails(db), { environment: "testnet", adminManagementDisabled: true, opsRunnerSeedingDebug: false });
});

test("guardrails: no environment row is production; a read error fails safe the same way", async () => {
  const db = await put([{ key: "admin_management_disabled", value: "true" }]);
  const prod = { environment: "production", adminManagementDisabled: false, opsRunnerSeedingDebug: false };
  assert.deepEqual(await getSeedingGuardrails(db), prod);
  assert.deepEqual(await getSeedingGuardrails(brokenDb), prod);
});

test("share-card CTA: empty when nothing is stored, malformed reads empty, a driver error throws", async () => {
  let db = await put([]);
  assert.deepEqual(await getShareCardCta(db), { defaults: {}, templates: {} });
  db = await put([{ key: SHARE_CARD_CTA_KEY, value: JSON.stringify({ defaults: { style: "none" } }) }]);
  assert.deepEqual(await getShareCardCta(db), { defaults: {}, templates: {} });
  await assert.rejects(getShareCardCta(brokenDb), /db down/);
});

test("share-card CTA save stores the config, dropping templates with nothing set, and reads back", async () => {
  const db = await put([]);
  const saved = { defaults: { label: "Vote now" }, templates: { "podcast-board": { style: "gold", url: "https://dlogos.xyz/jre" } } };
  const { config } = await saveShareCardCta(db, { ...saved, templates: { ...saved.templates, "podcast-wall": {} } });
  assert.deepEqual(config, saved);
  assert.deepEqual(await getShareCardCta(db), saved);
  // A second save overwrites the row (upsert).
  await saveShareCardCta(db, { defaults: {}, templates: {} });
  assert.deepEqual(await getShareCardCta(db), { defaults: {}, templates: {} });
});

test("share-card CTA save refuses an unknown template and an invalid field, writing nothing", async () => {
  const db = await put([]);
  await assert.rejects(saveShareCardCta(db, { defaults: {}, templates: { "podcast-nope": { label: "x" } } }), (e) => isAppError(e) && e.code === "invalid_input" && e.details?.reason === "unknown_template");
  await assert.rejects(saveShareCardCta(db, { defaults: { url: "not a url" }, templates: {} }), (e) => isAppError(e) && e.code === "invalid_input" && e.details?.reason === "invalid_config");
  assert.deepEqual(await readConfigValues(db, [SHARE_CARD_CTA_KEY]), {});
});

test("polls settings: missing, malformed and unreadable are all asleep; a valid row is read", async () => {
  let db = await put([]);
  assert.equal((await getPollsSettings(db)).enabled, false);
  db = await put([{ key: POLLS_SETTINGS_KEY, value: "{" }]);
  assert.equal((await getPollsSettings(db)).enabled, false);
  assert.equal((await getPollsSettings(brokenDb)).enabled, false);
  db = await put([{ key: POLLS_SETTINGS_KEY, value: JSON.stringify({ ...DEFAULT_POLLS_SETTINGS, enabled: true, maxOpen: 5 }) }]);
  const settings = await getPollsSettings(db);
  assert.equal(settings.enabled, true);
  assert.equal(settings.maxOpen, 5);
});
