// The pledge configuration reads on real rows: the kill-switches (`getPledgeGating`), the global
// default beneficiary, the beneficiary-freeze override, and where pledging is on (a show's switch,
// a nomination's override, the /admin list). Ported from the supabase-mock jest suites; the pure
// resolvers stay in jest (services/appConfig/__tests__, lib/pledging/__tests__/pledgeSwitch.test.ts).
//
// Every read on the money path fails CLOSED (gating, default beneficiary) or production-like (the
// freeze): a database anomaly can only narrow behaviour, never arm pledging or re-point a charity.
// The switch reads instead THROW, so no caller mistakes a failed read for "use the show".
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { isAppError } from "@/lib/errors";
import { createPledgeTestDb, type PledgeTestDb } from "./_pledgeDb";
import { getPledgeGating, readPledgeGating } from "@/services/appConfig/pledgeGating";
import { getPledgeDefaultOrganizationId, PLEDGE_DEFAULT_ORGANIZATION_KEY } from "@/services/appConfig/pledgeDefaultBeneficiary";
import { getBeneficiaryFreezeOverride } from "@/services/appConfig/beneficiaryFreeze";
import { PLEDGE_BENEFICIARY_FREEZE_OVERRIDE_KEY } from "@/constants/appConfigGuardrails";
import { listPledgeSwitches, setNominationPledgeOverride } from "@/services/pledges/pledgeSwitches";
import { readNominationPledging, readPledgeOverride } from "@/services/pledges/switchReads";

let t: PledgeTestDb;

before(async () => {
  t = await createPledgeTestDb([]);
});

const GATING_KEYS = ["pledge_saving_enabled", "pledge_charging_enabled", "pledge_communications_enabled", "pledge_enabled_by_default"];

/** Replaces the named app_configs rows with exactly these (a key set to null is deleted). */
async function config(rows: Record<string, string | null>) {
  for (const [key, value] of Object.entries(rows)) {
    await t.pg.query("delete from app_configs where key = $1", [key]);
    if (value !== null) await t.pg.query("insert into app_configs (key, value) values ($1, $2)", [key, value]);
  }
}

const clearGating = () => config(Object.fromEntries(GATING_KEYS.map((k) => [k, null])));

/** A database handle whose every statement throws, as an unreachable database does. */
const unreachable = new Proxy({} as Db, {
  get() {
    return () => {
      throw new Error("database unreachable");
    };
  },
});

/** The real database with one method replaced by a throw. */
function failingAt(method: "select" | "insert" | "update", error: Error = new Error("statement failed")): Db {
  return new Proxy(t.db, {
    get(target, prop, receiver) {
      if (prop === method) {
        return () => {
          throw error;
        };
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}

/** Rejects with an AppError carrying this registry code. */
async function rejectsWith(promise: Promise<unknown>, code: string) {
  await assert.rejects(promise, (error: unknown) => isAppError(error) && error.code === code);
}

const ALL_OFF = { savingEnabled: false, chargingEnabled: false, communicationsEnabled: false, enabledByDefault: false };

describe("getPledgeGating / readPledgeGating", () => {
  test("resolves the switches from the stored rows", async () => {
    await clearGating();
    await config({ pledge_saving_enabled: "true", pledge_charging_enabled: "true" });
    assert.deepEqual(await getPledgeGating(t.db), { ...ALL_OFF, savingEnabled: true, chargingEnabled: true });
    assert.deepEqual(await readPledgeGating(t.db), { ...ALL_OFF, savingEnabled: true, chargingEnabled: true });
  });

  test("reads the communications switch and the global default in the same read, independently", async () => {
    await clearGating();
    await config({ pledge_communications_enabled: "true", pledge_enabled_by_default: "true" });
    assert.deepEqual(await getPledgeGating(t.db), { ...ALL_OFF, communicationsEnabled: true, enabledByDefault: true });
  });

  test("fails CLOSED when the rows are absent (a read that worked, so not a failure)", async () => {
    await clearGating();
    assert.deepEqual(await getPledgeGating(t.db), ALL_OFF);
    assert.deepEqual(await readPledgeGating(t.db), ALL_OFF);
  });

  test("ignores a stored 'true' on the OTHER key when one row is broken", async () => {
    await clearGating();
    await config({ pledge_saving_enabled: "true", pledge_charging_enabled: "TRUE" });
    assert.deepEqual(await getPledgeGating(t.db), { ...ALL_OFF, savingEnabled: true });
  });

  // getPledgeGating fails closed; readPledgeGating says null so a caching caller does not hold a
  // failure as long as a real "off".
  test("fails CLOSED when the database throws, and readPledgeGating tells the failure apart", async () => {
    await clearGating();
    await config({ pledge_saving_enabled: "true", pledge_charging_enabled: "true", pledge_communications_enabled: "true", pledge_enabled_by_default: "true" });
    assert.deepEqual(await getPledgeGating(unreachable), ALL_OFF);
    assert.equal(await readPledgeGating(unreachable), null);
    await clearGating();
  });
});

describe("getPledgeDefaultOrganizationId", () => {
  const ID = "00000000-0000-4000-8000-0000000000c1";

  test("reads the row", async () => {
    await config({ [PLEDGE_DEFAULT_ORGANIZATION_KEY]: ` ${ID}\n` });
    assert.equal(await getPledgeDefaultOrganizationId(t.db), ID);
  });

  test("is null when the row is absent, even with other rows present", async () => {
    await config({ [PLEDGE_DEFAULT_ORGANIZATION_KEY]: null, environment: "testnet" });
    assert.equal(await getPledgeDefaultOrganizationId(t.db), null);
    await config({ environment: null });
  });

  test("is null for a stored value that is not a uuid", async () => {
    await config({ [PLEDGE_DEFAULT_ORGANIZATION_KEY]: "center-for-humane-technology" });
    assert.equal(await getPledgeDefaultOrganizationId(t.db), null);
    await config({ [PLEDGE_DEFAULT_ORGANIZATION_KEY]: null });
  });

  test("returns null when the database throws rather than propagating it", async () => {
    assert.equal(await getPledgeDefaultOrganizationId(unreachable), null);
  });
});

// The whole point of the freeze matrix: only one cell bypasses D9's beneficiary freeze, and every
// way the read can go wrong resolves to "frozen". The SQL twin
// `pledge_beneficiary_freeze_override_active()` must agree cell for cell (pgTAP).
describe("getBeneficiaryFreezeOverride", () => {
  const OVERRIDE = PLEDGE_BENEFICIARY_FREEZE_OVERRIDE_KEY;
  const PRODUCTION_LIKE = { environment: "production", overrideActive: false, overrideAvailable: false };

  test("reports the environment and both flags when the read succeeds", async () => {
    await config({ environment: "testnet", [OVERRIDE]: "true" });
    assert.deepEqual(await getBeneficiaryFreezeOverride(t.db), { environment: "testnet", overrideActive: true, overrideAvailable: true });
  });

  test("says the override is UNAVAILABLE in production, so the UI can explain instead of offering it", async () => {
    await config({ environment: "production", [OVERRIDE]: "true" });
    assert.deepEqual(await getBeneficiaryFreezeOverride(t.db), PRODUCTION_LIKE);
  });

  test("fails SAFE to production-like on an empty read or a throwing database", async () => {
    await config({ environment: null, [OVERRIDE]: null });
    assert.deepEqual(await getBeneficiaryFreezeOverride(t.db), PRODUCTION_LIKE);
    await config({ environment: "testnet", [OVERRIDE]: "true" });
    assert.deepEqual(await getBeneficiaryFreezeOverride(unreachable), PRODUCTION_LIKE);
    await config({ environment: null, [OVERRIDE]: null });
  });
});

/** A show (with this page_config) and a nominee profile; `meta` seeds the pair's metadata row. */
async function nomination(pageConfig: Record<string, unknown> | null, meta?: Record<string, unknown>, names: { show?: string; nominee?: [string, string] } = {}) {
  const tag = randomUUID().slice(0, 8);
  const podcastId = await t.insert("podcasts", { name: names.show ?? `Show ${tag}`, slug: `show-${tag}`, page_config: pageConfig });
  const [first, last] = names.nominee ?? ["Guest", tag];
  const nomineeId = await t.insert("profiles", { slug: `guest-${tag}`, first_name: first, last_name: last, profile_type: "reserved" });
  if (meta) await t.insert("podcast_nomination_metadata", { podcast_id: podcastId, nominee_profile_id: nomineeId, ...meta });
  return { podcastId, nomineeId, tag };
}

const metaOf = (podcastId: string, nomineeId: string) =>
  t.rows<{ pledge_enabled: boolean | null; hook: string | null }>("select pledge_enabled, hook from podcast_nomination_metadata where podcast_id = $1 and nominee_profile_id = $2", [podcastId, nomineeId]);

describe("setNominationPledgeOverride", () => {
  test("creates the pair's metadata row with the override when it has none", async () => {
    const n = await nomination({ pledge_enabled: true });
    assert.deepEqual(await setNominationPledgeOverride(t.db, { podcast_id: n.podcastId, nominee_profile_id: n.nomineeId, pledge_enabled: false }), { pledge_enabled: false });
    assert.deepEqual(await metaOf(n.podcastId, n.nomineeId), [{ pledge_enabled: false, hook: null }]);
  });

  test("writes only pledge_enabled on an existing row, keeping its other columns", async () => {
    const n = await nomination({}, { hook: "Why now", pledge_enabled: false });
    await setNominationPledgeOverride(t.db, { podcast_id: n.podcastId, nominee_profile_id: n.nomineeId, pledge_enabled: true });
    assert.deepEqual(await metaOf(n.podcastId, n.nomineeId), [{ pledge_enabled: true, hook: "Why now" }]);
  });

  test("clears the override back to the show, and a pair with no row gains none", async () => {
    const withRow = await nomination({}, { hook: "Why now", pledge_enabled: false });
    assert.deepEqual(await setNominationPledgeOverride(t.db, { podcast_id: withRow.podcastId, nominee_profile_id: withRow.nomineeId, pledge_enabled: null }), { pledge_enabled: null });
    assert.deepEqual(await metaOf(withRow.podcastId, withRow.nomineeId), [{ pledge_enabled: null, hook: "Why now" }]);

    const withoutRow = await nomination({});
    await setNominationPledgeOverride(t.db, { podcast_id: withoutRow.podcastId, nominee_profile_id: withoutRow.nomineeId, pledge_enabled: null });
    assert.deepEqual(await metaOf(withoutRow.podcastId, withoutRow.nomineeId), []);
  });

  test("refuses a body that names no nominee (the show's switch keeps its one writer) and writes nothing", async () => {
    const n = await nomination({ pledge_enabled: true });
    await rejectsWith(setNominationPledgeOverride(t.db, { podcast_id: n.podcastId, pledge_enabled: false }), "invalid_input");
    await rejectsWith(setNominationPledgeOverride(t.db, { podcast_id: n.podcastId, nominee_profile_id: n.nomineeId, pledge_enabled: false, extra: 1 }), "invalid_input");
    const [show] = await t.rows<{ page_config: unknown }>("select page_config from podcasts where id = $1", [n.podcastId]);
    assert.deepEqual(show.page_config, { pledge_enabled: true });
    assert.deepEqual(await metaOf(n.podcastId, n.nomineeId), []);
  });

  test("refuses a pair whose podcast or nominee does not exist with pledge_nomination_not_found", async () => {
    const n = await nomination({});
    await rejectsWith(setNominationPledgeOverride(t.db, { podcast_id: randomUUID(), nominee_profile_id: n.nomineeId, pledge_enabled: true }), "pledge_nomination_not_found");
    await rejectsWith(setNominationPledgeOverride(t.db, { podcast_id: n.podcastId, nominee_profile_id: randomUUID(), pledge_enabled: true }), "pledge_nomination_not_found");
  });

  // Any other failure is not a refusal: it reaches the caller as the server error it is.
  test("rethrows any other write failure as is", async () => {
    const n = await nomination({});
    const error = new Error("connection reset by peer");
    await assert.rejects(setNominationPledgeOverride(failingAt("insert", error), { podcast_id: n.podcastId, nominee_profile_id: n.nomineeId, pledge_enabled: true }), (e: unknown) => e === error);
  });
});

describe("listPledgeSwitches", () => {
  test("lists shows with the switch on and nominations with an override, named and sorted by show", async () => {
    await clearGating();
    const tag = randomUUID().slice(0, 6);
    const lex = await nomination({ pledge_enabled: true }, { pledge_enabled: false }, { show: `Zz Lex ${tag}`, nominee: ["Sam", "Altman"] });
    const allIn = await nomination({}, { pledge_enabled: true }, { show: `Zz All-In ${tag}` });
    const plain = await nomination({ pledge_enabled: true }, { pledge_enabled: null }, { show: `Zz Plain ${tag}` });

    const data = await listPledgeSwitches(t.db);
    const mine = new Set([lex.podcastId, allIn.podcastId, plain.podcastId]);

    assert.deepEqual(
      data.shows.filter((s) => mine.has(s.podcast_id)).map((s) => s.podcast_id),
      [lex.podcastId, plain.podcastId],
    );
    // A nomination with no override is not listed; the rest are sorted by show name.
    const nominations = data.nominations.filter((row) => mine.has(row.podcast_id));
    assert.deepEqual(
      nominations.map((row) => [row.podcast_id, row.override, row.show_pledge_enabled, row.effective]),
      [
        [allIn.podcastId, true, false, true],
        [lex.podcastId, false, true, false],
      ],
    );
    assert.equal(nominations[1].nominee_name, "Sam Altman");
    assert.equal(nominations[1].nominee_slug, `guest-${lex.tag}`);
    assert.equal(nominations[1].podcast_name, `Zz Lex ${tag}`);
    assert.equal(data.truncated, false);
  });

  test("reads a show with no switch of its own through pledge_enabled_by_default", async () => {
    await clearGating();
    await config({ pledge_enabled_by_default: "true" });
    const n = await nomination({}, { pledge_enabled: false });

    const row = (await listPledgeSwitches(t.db)).nominations.find((r) => r.podcast_id === n.podcastId);
    assert.deepEqual([row?.override, row?.show_pledge_enabled, row?.effective], [false, true, false]);
    await clearGating();
  });

  test("throws when a read fails (the caller answers with its own message)", async () => {
    await assert.rejects(listPledgeSwitches(failingAt("select")), /statement failed/);
  });
});

describe("readPledgeOverride", () => {
  test("reads the pair's own override", async () => {
    const n = await nomination({ pledge_enabled: true }, { pledge_enabled: false });
    assert.equal(await readPledgeOverride(t.db, n.podcastId, n.nomineeId), false);
  });

  test("is no override when the nomination has no metadata row, or a null one", async () => {
    const none = await nomination({});
    assert.equal(await readPledgeOverride(t.db, none.podcastId, none.nomineeId), null);
    const cleared = await nomination({}, { pledge_enabled: null });
    assert.equal(await readPledgeOverride(t.db, cleared.podcastId, cleared.nomineeId), null);
  });

  test("reads nothing for a podcast-level target", async () => {
    // An unreachable database proves no statement ran.
    assert.equal(await readPledgeOverride(unreachable, randomUUID(), null), null);
  });

  test("throws when the read fails, so no caller mistakes a failure for no override", async () => {
    await assert.rejects(readPledgeOverride(unreachable, randomUUID(), randomUUID()));
  });
});

describe("readNominationPledging", () => {
  test("returns the show's switch, the override and the effective answer", async () => {
    await clearGating();
    const n = await nomination({ pledge_enabled: true }, { pledge_enabled: false });
    assert.deepEqual(await readNominationPledging(t.db, n.podcastId, n.nomineeId), { show: true, showIsDefault: false, override: false, effective: false });
  });

  test("gives a show with no switch the global default, and says it is the default", async () => {
    await clearGating();
    await config({ pledge_enabled_by_default: "true" });
    const n = await nomination({});
    assert.deepEqual(await readNominationPledging(t.db, n.podcastId, n.nomineeId), { show: true, showIsDefault: true, override: null, effective: true });
    await clearGating();
  });

  test("keeps a show that switched itself off, off, under a default of on", async () => {
    await clearGating();
    await config({ pledge_enabled_by_default: "true" });
    const n = await nomination({ pledge_enabled: false });
    const answer = await readNominationPledging(t.db, n.podcastId, n.nomineeId);
    assert.deepEqual([answer.show, answer.showIsDefault, answer.effective], [false, false, false]);
    await clearGating();
  });

  test("throws when the show's read fails", async () => {
    await assert.rejects(readNominationPledging(unreachable, randomUUID(), randomUUID()));
  });
});
