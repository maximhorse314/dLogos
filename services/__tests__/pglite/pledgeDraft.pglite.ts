// THE DRAFT (`services/pledges/draft.ts`) against real rows: the pledge's context, the backer's
// Stripe customer, the beneficiary pinned, and the pending row with its consent snapshot. Moved
// from the supabase-mock suites lib/pledging/__tests__/{serviceDraft,beneficiaryMaterialization,
// ensureStripeCustomer}.test.ts; the episode-confirmation and release-queue cases that lived in
// serviceDraft ride along at the bottom. `npm run test:pglite`.
//
// - The beneficiary arrives from the server-side resolver (D4), never the request body, and the
//   whole assignment travels: the consent names the ASSIGNMENT id, which is what makes an admin
//   repointing a nomination provable instead of silent.
// - THE INTEGRITY RULE (D9's other half): D9's freeze can only freeze a ROW. A nomination
//   inheriting the show-level or global default has none, so the first pledge prepared against it
//   writes the assignment down; otherwise a later change of the DEFAULT re-points the charity its
//   page displays after backers joined under a different name.
// - `profiles.stripe_customer_id` is shared by every environment writing to the database, but a
//   customer exists only in the Stripe account that minted it. A stored id is checked with Stripe;
//   only "missing or deleted" replaces it.
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import { createPledgeTestDb, pledgeRow, type PledgeTestDb } from "./_pledgeDb";
import type { ResolvedBeneficiary, VerifiedOrganization } from "@/interfaces/pledge";
import { isAppError } from "@/lib/errors";
import {
  beneficiaryNeedsMaterialization,
  createOrUpdatePendingPledgeDraft,
  ensureStripeCustomerForProfile,
  fetchPodcastPledgeContext,
  materializeNominationBeneficiary,
  type PreparePledgeDraftInput,
} from "@/services/pledges/draft";
import { resolveBeneficiaries } from "@/services/pledges/beneficiaryReads";
import { confirmEpisodeForNomination } from "@/services/pledges/episodes";
import { fetchReleaseQueue } from "@/services/pledges/disbursement";

let t: PledgeTestDb;

before(async () => {
  t = await createPledgeTestDb(["tg_nomination_beneficiaries_require_verified_org"]);
  // The trigger that raises PLD01 for an ineligible organization (the schema here has no triggers).
  await t.pg.exec(
    "create trigger tg_nomination_beneficiaries_require_verified_org before insert or update of organization_id on nomination_beneficiaries for each row execute function tg_nomination_beneficiaries_require_verified_org();",
  );
});

type Row = Record<string, unknown>;

/** Rejects with an AppError carrying this registry code. */
async function refused(promise: Promise<unknown>, code: string) {
  await assert.rejects(promise, (error: unknown) => isAppError(error) && error.code === code);
}

/** Rejects with something that is not a refusal (a raw failure the boundary answers as a 500). */
async function failsRaw(promise: Promise<unknown>) {
  await assert.rejects(promise, (error: unknown) => !isAppError(error));
}

/** Runs `body` with a table renamed away, so every read of it fails; always puts it back. */
async function withTableGone(table: string, body: () => Promise<void>) {
  await t.pg.exec(`alter table "${table}" rename to "${table}_gone"`);
  try {
    await body();
  } finally {
    await t.pg.exec(`alter table "${table}_gone" rename to "${table}"`);
  }
}

async function setConfig(key: string, value: string | null) {
  await t.pg.query("delete from app_configs where key = $1", [key]);
  if (value !== null) await t.pg.query("insert into app_configs (key, value) values ($1, $2)", [key, value]);
}

async function organization(over: Partial<VerifiedOrganization> = {}): Promise<VerifiedOrganization> {
  const tag = randomUUID().slice(0, 8);
  const org: VerifiedOrganization = {
    id: randomUUID(),
    name: `Cause ${tag}`,
    website_url: "https://example.org",
    display_description: "A cause.",
    ein: `${tag}`,
    is_active: true,
    is_501c3_verified: true,
    total_raised_cents: 0,
    total_backers_count: 0,
    ...over,
  };
  await t.insert("verified_organizations", {
    id: org.id,
    name: org.name,
    website_url: org.website_url,
    display_description: org.display_description,
    ein: org.ein ?? null,
    is_active: org.is_active,
    is_501c3_verified: org.is_501c3_verified,
  });
  return org;
}

/** An inherited beneficiary (the global default unless overridden): no assignment row of its own. */
function inherited(org: VerifiedOrganization, over: Partial<ResolvedBeneficiary> = {}): ResolvedBeneficiary {
  return {
    assignment_id: null,
    set_by_role: "admin",
    is_podcast_default: false,
    source: "global_default",
    organization: org,
    organization_name_snapshot: org.name,
    organization_ein_snapshot: org.ein ?? null,
    ...over,
  };
}

async function show(pageConfig: Row = { pledge_enabled: true }) {
  const tag = randomUUID().slice(0, 8);
  return t.insert("podcasts", { name: `Show ${tag}`, slug: `show-${tag}`, page_config: pageConfig });
}

async function guest(over: Row = {}) {
  const tag = randomUUID().slice(0, 8);
  return t.insert("profiles", { slug: `guest-${tag}`, x_handle: `@guest_${tag}`, first_name: "Guest", last_name: tag, email: `guest-${tag}@x.test`, profile_type: "reserved", ...over });
}

async function fan(over: Row = {}) {
  const tag = randomUUID().slice(0, 8);
  return t.insert("profiles", { slug: `fan-${tag}`, email: `fan-${tag}@x.test`, first_name: "Fan", last_name: "User", profile_type: "user", ...over });
}

/** A show taking pledges, a nominee, a backer, and the nominee's OWN assignment (so the draft materializes nothing). */
async function nomination() {
  const podcastId = await show();
  const nomineeId = await guest();
  const backerId = await fan();
  const org = await organization();
  const assignmentId = await t.insert("nomination_beneficiaries", {
    podcast_id: podcastId,
    nominee_profile_id: nomineeId,
    organization_id: org.id,
    organization_name_snapshot: org.name,
    organization_ein_snapshot: org.ein ?? null,
  });
  const [beneficiary] = await resolveBeneficiaries(t.db, podcastId, nomineeId);
  return { podcastId, nomineeId, backerId, org, assignmentId, beneficiary };
}

type Nomination = Awaited<ReturnType<typeof nomination>>;

function draftInput(n: Nomination, over: Partial<PreparePledgeDraftInput> = {}): PreparePledgeDraftInput {
  return {
    podcastId: n.podcastId,
    podcastName: "My Podcast",
    podcastSlug: "my-podcast",
    nomineeProfileId: n.nomineeId,
    guestXHandle: "@lexfridman",
    guestName: "Lex Fridman",
    profileId: n.backerId,
    totalAmountCents: 2500,
    splitNowPercent: 0,
    splitLaterPercent: 100,
    beneficiary: n.beneficiary,
    stripeCustomerId: "cus_1",
    customerEmail: "fan@example.com",
    customerName: "Fan User",
    isPublic: true,
    ...over,
  };
}

async function pledgesOf(podcastId: string, status?: string): Promise<Row[]> {
  return status
    ? t.rows<Row>("select * from podcast_pledges where podcast_id = $1 and status = $2 order by created_at, ctid", [podcastId, status])
    : t.rows<Row>("select * from podcast_pledges where podcast_id = $1 order by created_at, ctid", [podcastId]);
}

async function pledgeById(id: string): Promise<Row> {
  const [row] = await t.rows<Row>("select * from podcast_pledges where id = $1", [id]);
  return row;
}

async function assignmentsOf(podcastId: string): Promise<Row[]> {
  return t.rows<Row>("select * from nomination_beneficiaries where podcast_id = $1 order by position", [podcastId]);
}

describe("createOrUpdatePendingPledgeDraft", () => {
  test("writes a pending row keyed on nominee_profile_id, and its creation event", async () => {
    const n = await nomination();
    const draft = await createOrUpdatePendingPledgeDraft(t.db, draftInput(n));

    const row = await pledgeById(draft.id as string);
    assert.equal(row.status, "pending");
    assert.equal(row.conditional_status, "none");
    assert.equal(row.nominee_profile_id, n.nomineeId);
    assert.equal(row.backer_id, n.backerId);
    assert.equal(row.total_amount_cents, 2500);
    const events = await t.rows<Row>("select event_type from podcast_pledge_events where pledge_id = $1", [draft.id]);
    assert.deepEqual(events.map((e) => e.event_type), ["pledge_created"]);
  });

  test("writes no intent columns, because the draft precedes the intent", async () => {
    const n = await nomination();
    const draft = await createOrUpdatePendingPledgeDraft(t.db, draftInput(n));

    const row = await pledgeById(draft.id as string);
    assert.equal(row.stripe_setup_intent_id, null);
    assert.equal(row.stripe_payment_intent_id, null);
    assert.equal(row.immediate_payment_intent_id, null);
  });

  test("writes the earmark and the beneficiary assignment, as a column matching the consent snapshot (D3, D4, C5)", async () => {
    const n = await nomination();
    const draft = await createOrUpdatePendingPledgeDraft(t.db, draftInput(n));

    const row = await pledgeById(draft.id as string);
    // 2500 total, 125 fee => 2375 earmarked. The DB CHECK enforces the same sum.
    assert.equal(row.earmark_cents, 2375);
    assert.equal((row.earmark_cents as number) + (row.fee_cents as number), row.total_amount_cents);
    assert.equal(row.recipient_organization_id, n.org.id);
    assert.equal(row.recipient_organization_ein_snapshot, n.org.ein);
    // The claim's terms guard reads the COLUMN and compares it against the frozen snapshot; a
    // draft writing only the jsonb key would be refused consent_terms_mismatch on every charge.
    assert.equal(row.beneficiary_assignment_id, n.assignmentId);
    assert.equal((row.consent_render_snapshot as { beneficiary_assignment_id?: string }).beneficiary_assignment_id, n.assignmentId);
  });

  /*
   * THE LEGACY SEND-NOW INTENT DIES ON REDRAFT. A pre-D1 draft carries an
   * `immediate_payment_intent_id`, and the reconciler branches on that column FIRST, so a reused
   * legacy draft polled a dead PaymentIntent forever (found live on staging, 2026-08-13).
   */
  test("clears a legacy send-now intent when reusing a draft, and leaves the setup intent alone", async () => {
    const n = await nomination();
    const first = await createOrUpdatePendingPledgeDraft(t.db, draftInput(n));
    await t.pg.query("update podcast_pledges set immediate_payment_intent_id = 'pi_legacy', stripe_setup_intent_id = 'seti_live' where id = $1", [first.id]);

    const again = await createOrUpdatePendingPledgeDraft(t.db, draftInput(n));

    assert.equal(again.id, first.id);
    const row = await pledgeById(first.id as string);
    assert.equal(row.immediate_payment_intent_id, null);
    // The caller binds the setup intent after Stripe; a redraft must not wipe a live one.
    assert.equal(row.stripe_setup_intent_id, "seti_live");
  });

  test("reuses the nominee's pending draft and never another nominee's", async () => {
    const n = await nomination();
    const otherNominee = await guest();
    await t.insert("nomination_beneficiaries", { podcast_id: n.podcastId, nominee_profile_id: otherNominee, organization_id: n.org.id, organization_name_snapshot: n.org.name });
    const [otherBeneficiary] = await resolveBeneficiaries(t.db, n.podcastId, otherNominee);
    const other = await createOrUpdatePendingPledgeDraft(t.db, draftInput(n, { nomineeProfileId: otherNominee, beneficiary: otherBeneficiary }));

    const first = await createOrUpdatePendingPledgeDraft(t.db, draftInput(n));
    const second = await createOrUpdatePendingPledgeDraft(t.db, draftInput(n, { totalAmountCents: 5000 }));

    assert.equal(second.id, first.id);
    assert.notEqual(first.id, other.id);
    assert.equal((await pledgesOf(n.podcastId, "pending")).length, 2);
    assert.equal((await pledgeById(first.id as string)).total_amount_cents, 5000);
  });

  // A NULL nominee matches NULL: the old `.eq(col, null)` matched no SQL NULL, so the podcast-level
  // draft was never found and a new row was inserted every time.
  test("finds and reuses a podcast-level draft (null nominee)", async () => {
    const n = await nomination();
    await t.insert("nomination_beneficiaries", { podcast_id: n.podcastId, nominee_profile_id: null, organization_id: n.org.id, organization_name_snapshot: n.org.name });
    const [showBeneficiary] = await resolveBeneficiaries(t.db, n.podcastId, null);
    const input = draftInput(n, { nomineeProfileId: null, guestXHandle: null, beneficiary: showBeneficiary });

    const first = await createOrUpdatePendingPledgeDraft(t.db, input);
    const second = await createOrUpdatePendingPledgeDraft(t.db, input);

    assert.equal(second.id, first.id);
    const pending = await pledgesOf(n.podcastId, "pending");
    assert.equal(pending.length, 1);
    assert.equal(pending[0].nominee_profile_id, null);
  });

  // Two submits can pass the dedupe read together and both try to insert. The partial unique index
  // lets one win; the loser lands on the winner's row.
  test("two concurrent submits end on one draft", async () => {
    const n = await nomination();
    const [a, b] = await Promise.all([createOrUpdatePendingPledgeDraft(t.db, draftInput(n)), createOrUpdatePendingPledgeDraft(t.db, draftInput(n))]);

    assert.equal(a.id, b.id);
    assert.equal((await pledgesOf(n.podcastId, "pending")).length, 1);
  });

  test("does not swallow a non-conflict insert error", async () => {
    const n = await nomination();
    // A backer id that is no profile: the foreign key refuses the insert (23503, not 23505).
    await failsRaw(createOrUpdatePendingPledgeDraft(t.db, draftInput(n, { profileId: randomUUID() })));
    assert.equal((await pledgesOf(n.podcastId)).length, 0);
  });
});

describe("consent invalidation on redraft (S20)", () => {
  /** A draft whose affirmation is on file: the timestamp and the consent pointer the charge claim reads. */
  async function affirmedDraft(n: Nomination) {
    const draft = await createOrUpdatePendingPledgeDraft(t.db, draftInput(n));
    const consentId = await t.insert("podcast_pledge_consents", {
      pledge_id: draft.id,
      consent_text_version: draft.consent_text_version,
      consent_text: draft.consent_text_snapshot,
      consent_text_hash: draft.consent_text_hash,
      consent_render_snapshot: draft.consent_render_snapshot,
    });
    await t.pg.query("update podcast_pledges set consent_confirmed_at = now(), current_consent_id = $1 where id = $2", [consentId, draft.id]);
    return { pledgeId: draft.id as string, consentId };
  }

  async function affirmation(pledgeId: string) {
    const row = await pledgeById(pledgeId);
    return { confirmedAt: row.consent_confirmed_at, consentId: row.current_consent_id };
  }

  test("clears the affirmation when the amount changes", async () => {
    const n = await nomination();
    const { pledgeId } = await affirmedDraft(n);

    await createOrUpdatePendingPledgeDraft(t.db, draftInput(n, { totalAmountCents: 9900 }));

    assert.deepEqual(await affirmation(pledgeId), { confirmedAt: null, consentId: null });
  });

  test("clears it when the beneficiary changes, though the amount did not", async () => {
    const n = await nomination();
    const { pledgeId } = await affirmedDraft(n);
    const second = await organization();
    await t.insert("nomination_beneficiaries", { podcast_id: n.podcastId, nominee_profile_id: n.nomineeId, organization_id: second.id, organization_name_snapshot: second.name, position: 2 });
    const beneficiaries = await resolveBeneficiaries(t.db, n.podcastId, n.nomineeId);

    await createOrUpdatePendingPledgeDraft(t.db, draftInput(n, { beneficiary: beneficiaries[1], beneficiaries }));

    assert.deepEqual(await affirmation(pledgeId), { confirmedAt: null, consentId: null });
  });

  /**
   * WHY THE COMPARED SET IS EXPLICIT. Under v1 the preimage interpolated only the send-later amount
   * and the expiry, so each drift below left the hash IDENTICAL and comparing the hash alone carried
   * a fan's affirmation onto terms they were never shown. The v2 preimage covers them, but the list
   * stays: it guards rows this writer cannot produce (a hand-written row, a legacy v1 draft, a future
   * narrowed preimage). Each drift is written onto the stored row, leaving its hash as it was.
   * (The fee moves with the earmark that balances it: the earmark CHECK holds the two together.)
   */
  const drifts: Array<[string, string]> = [
    ["the fee", "fee_cents = 1, earmark_cents = total_amount_cents - 1"],
    ["the send-now amount", "send_now_amount_cents = 999"],
    ["the split percentages", "split_now_percent = 20, split_later_percent = 80"],
    ["the recipient's NAME", "recipient_organization_name_snapshot = 'A Different Charity'"],
    ["the recipient's EIN", "recipient_organization_ein_snapshot = '99-9999999'"],
    ["is_public", "is_public = false"],
    ["the earmark", "earmark_cents = null"],
    // The sharpest: an admin can repoint a nomination at the SAME organization under a new
    // assignment row. Name, EIN, amounts and fee all match; only the assignment id tells.
    ["the beneficiary ASSIGNMENT, with the same organization", "consent_render_snapshot = jsonb_set(consent_render_snapshot, '{beneficiary_assignment_id}', to_jsonb(gen_random_uuid()::text))"],
  ];
  for (const [label, drift] of drifts) {
    test(`clears the affirmation when ${label} changes, though the hash still matches`, async () => {
      const n = await nomination();
      const { pledgeId } = await affirmedDraft(n);
      await t.pg.query(`update podcast_pledges set ${drift} where id = $1`, [pledgeId]);

      await createOrUpdatePendingPledgeDraft(t.db, draftInput(n));

      // BOTH halves go: the pointer is what the charge claim reads, so clearing only the timestamp
      // would leave a charge able to proceed against an agreement that no longer describes the pledge.
      assert.deepEqual(await affirmation(pledgeId), { confirmedAt: null, consentId: null });
    });
  }

  test("leaves an affirmation intact when nothing material changed", async () => {
    const n = await nomination();
    const { pledgeId, consentId } = await affirmedDraft(n);
    const before = await affirmation(pledgeId);

    await createOrUpdatePendingPledgeDraft(t.db, draftInput(n));

    const after = await affirmation(pledgeId);
    assert.equal(after.consentId, consentId);
    assert.deepEqual(after, before);
  });
});

/**
 * THE SLOT REFUSAL, IN FRONT OF THE CARD RATHER THAN BEHIND IT. The active-slot index refuses at
 * the write that CONFIRMS, after the fan chose an amount, affirmed and handed Stripe a card; the
 * 23505 came back as a 500 from the status poll and a real card stayed on a draft pending forever.
 */
describe("the draft's active-slot gate", () => {
  test("refuses before writing anything (no draft, no pinned assignment) when the backer holds the slot", async () => {
    const n = await nomination();
    await t.insert("podcast_pledges", pledgeRow(n.podcastId, { nominee_profile_id: n.nomineeId, backer_id: n.backerId }));
    const assignmentsBefore = (await assignmentsOf(n.podcastId)).length;
    const cause = await organization();

    await refused(createOrUpdatePendingPledgeDraft(t.db, draftInput(n, { beneficiary: inherited(cause) })), "active_pledge_exists");

    assert.equal((await pledgesOf(n.podcastId, "pending")).length, 0);
    assert.equal((await assignmentsOf(n.podcastId)).length, assignmentsBefore);
  });

  test("lets a backer with no active pledge through", async () => {
    const n = await nomination();
    const draft = await createOrUpdatePendingPledgeDraft(t.db, draftInput(n));
    assert.ok(draft.id);
  });

  // Scoped to THIS backer, show and nominee: a pledge on another guest is not this guest's slot.
  test("is not tripped by the backer's pledge on another nominee, or another backer's on this one", async () => {
    const n = await nomination();
    await t.insert("podcast_pledges", pledgeRow(n.podcastId, { nominee_profile_id: await guest(), backer_id: n.backerId }));
    await t.insert("podcast_pledges", pledgeRow(n.podcastId, { nominee_profile_id: n.nomineeId, backer_id: await fan() }));

    const draft = await createOrUpdatePendingPledgeDraft(t.db, draftInput(n));
    assert.ok(draft.id);
  });
});

/**
 * I1: THE CLOSURE REFUSAL lives in the draft, not the route: every path that mints a pledge comes
 * through here, and the only other lever (`page_config.pledge_enabled`) is podcast-WIDE.
 */
describe("the draft's closure gate", () => {
  test("refuses when pledging is closed for the nomination, before writing anything", async () => {
    const n = await nomination();
    await t.insert("nomination_pledge_closures", { podcast_id: n.podcastId, nominee_profile_id: n.nomineeId, reason: "done" });

    await refused(createOrUpdatePendingPledgeDraft(t.db, draftInput(n)), "pledging_closed");
    assert.equal((await pledgesOf(n.podcastId)).length, 0);
  });

  test("a show-wide closure covers the nomination too", async () => {
    const n = await nomination();
    await t.insert("nomination_pledge_closures", { podcast_id: n.podcastId, nominee_profile_id: null, reason: "done" });

    await refused(createOrUpdatePendingPledgeDraft(t.db, draftInput(n)), "pledging_closed");
  });

  // The nominee is passed, not dropped: asking with a null nominee would make a NOMINATION-level
  // closure invisible, the case R1 exists for. And a closure on another nominee is not this one's.
  test("asks about THIS nomination: another nominee's closure, or a reopened one, does not refuse", async () => {
    const n = await nomination();
    await t.insert("nomination_pledge_closures", { podcast_id: n.podcastId, nominee_profile_id: await guest(), reason: "other" });
    await t.insert("nomination_pledge_closures", { podcast_id: n.podcastId, nominee_profile_id: n.nomineeId, reason: "was", reopened_at: new Date().toISOString() });

    const draft = await createOrUpdatePendingPledgeDraft(t.db, draftInput(n));
    assert.ok(draft.id);
  });

  // FAILS CLOSED: no card goes on file for a nomination nobody could check.
  test("refuses when the closure cannot be read", async () => {
    const n = await nomination();
    await withTableGone("nomination_pledge_closures", async () => {
      await failsRaw(createOrUpdatePendingPledgeDraft(t.db, draftInput(n)));
    });
    assert.equal((await pledgesOf(n.podcastId)).length, 0);
  });
});

describe("fetchPodcastPledgeContext", () => {
  test("resolves a nominee by profile slug, copying the X handle as display data", async () => {
    const podcastId = await show();
    const tag = randomUUID().slice(0, 8);
    const nomineeId = await guest({ slug: `lex-${tag}`, x_handle: `@lex${tag}`, first_name: "Lex", last_name: "Fridman" });

    const context = await fetchPodcastPledgeContext(t.db, podcastId, `lex-${tag}`);

    assert.equal(context.nomineeProfileId, nomineeId);
    assert.equal(context.guestXHandle, `@lex${tag}`);
    assert.equal(context.guestName, "Lex Fridman");
  });

  test("never resolves a nominee by X handle: a handle is not an identity", async () => {
    const podcastId = await show();
    const tag = randomUUID().slice(0, 8);
    await guest({ slug: `lex-${tag}`, x_handle: `@lex${tag}` });
    await assert.rejects(fetchPodcastPledgeContext(t.db, podcastId, `@lex${tag}`), (e: { code?: string }) => e.code === "nominee_not_found");
  });

  test("resolves an X-less nominee by slug, with a null handle", async () => {
    const podcastId = await show();
    const slug = `jamie-lee-curtis-${randomUUID().slice(0, 6)}`;
    const nomineeId = await guest({ slug, x_handle: null, first_name: "Jamie Lee", last_name: "Curtis" });

    const context = await fetchPodcastPledgeContext(t.db, podcastId, slug);

    assert.equal(context.nomineeProfileId, nomineeId);
    assert.equal(context.guestXHandle, null);
    assert.equal(context.guestName, "Jamie Lee Curtis");
  });

  test("returns a podcast-level context when no nominee is asked for", async () => {
    const context = await fetchPodcastPledgeContext(t.db, await show(), null);
    assert.equal(context.nomineeProfileId, null);
  });

  test("refuses an unknown show", async () => {
    await refused(fetchPodcastPledgeContext(t.db, randomUUID(), null), "podcast_not_found");
  });

  // Falling back to a podcast-level pledge would take money for a conversation the backer never named.
  test("refuses rather than silently dropping a nominee it cannot resolve", async () => {
    await refused(fetchPodcastPledgeContext(t.db, await show(), `ghost-${randomUUID()}`), "nominee_not_found");
  });

  test("refuses when pledging is disabled for the show", async () => {
    await refused(fetchPodcastPledgeContext(t.db, await show({ pledge_enabled: false }), null), "pledge_not_enabled_for_podcast");
  });

  // The per-nomination switch (20261014130000): the nomination's override wins either way.
  async function withOverride(pageConfig: Row, override: boolean | null) {
    const podcastId = await show(pageConfig);
    const slug = `guest-${randomUUID().slice(0, 8)}`;
    const nomineeId = await guest({ slug });
    if (override !== null) await t.insert("podcast_nomination_metadata", { podcast_id: podcastId, nominee_profile_id: nomineeId, pledge_enabled: override });
    return { podcastId, nomineeId, slug };
  }

  test("refuses a nomination switched off on a show that takes pledges", async () => {
    const n = await withOverride({ pledge_enabled: true }, false);
    await refused(fetchPodcastPledgeContext(t.db, n.podcastId, n.slug), "pledge_not_enabled_for_podcast");
  });

  test("takes a nomination switched on, on a show that is off", async () => {
    const n = await withOverride({ pledge_enabled: false }, true);
    assert.equal((await fetchPodcastPledgeContext(t.db, n.podcastId, n.slug)).nomineeProfileId, n.nomineeId);
  });

  test("follows the show when the nomination has no override", async () => {
    const n = await withOverride({ pledge_enabled: true }, null);
    assert.equal((await fetchPodcastPledgeContext(t.db, n.podcastId, n.slug)).nomineeProfileId, n.nomineeId);
  });

  // The global default (pledge_enabled_by_default, 2026-10-12): a show that never set its switch
  // takes pledges when it is on; a show switched off stays off.
  test("refuses a show with no switch of its own while the default is off", async () => {
    await setConfig("pledge_enabled_by_default", null);
    const n = await withOverride({}, null);
    await refused(fetchPodcastPledgeContext(t.db, n.podcastId, n.slug), "pledge_not_enabled_for_podcast");
  });

  test("takes a show with no switch of its own once the default is on", async () => {
    await setConfig("pledge_enabled_by_default", "true");
    try {
      const n = await withOverride({}, null);
      assert.equal((await fetchPodcastPledgeContext(t.db, n.podcastId, n.slug)).nomineeProfileId, n.nomineeId);
    } finally {
      await setConfig("pledge_enabled_by_default", null);
    }
  });

  test("keeps a show switched off, off, when the default is on", async () => {
    await setConfig("pledge_enabled_by_default", "true");
    try {
      const n = await withOverride({ pledge_enabled: false }, null);
      await refused(fetchPodcastPledgeContext(t.db, n.podcastId, n.slug), "pledge_not_enabled_for_podcast");
    } finally {
      await setConfig("pledge_enabled_by_default", null);
    }
  });

  // An admin who turned one nomination off must not see it take a pledge because a read failed.
  test("does not fall back to the show when the override read fails", async () => {
    const n = await withOverride({ pledge_enabled: true }, null);
    await withTableGone("podcast_nomination_metadata", async () => {
      await failsRaw(fetchPodcastPledgeContext(t.db, n.podcastId, n.slug));
    });
  });
});

describe("ensureStripeCustomerForProfile", () => {
  function fakeStripe(retrieve: (id: string) => Promise<unknown>) {
    const calls = { retrieve: [] as string[], create: [] as Array<Record<string, unknown>> };
    const stripe = {
      customers: {
        retrieve: async (id: string) => {
          calls.retrieve.push(id);
          return retrieve(id);
        },
        create: async (params: Record<string, unknown>) => {
          calls.create.push(params);
          return { id: "cus_new" };
        },
      },
    } as unknown as Stripe;
    return { stripe, calls };
  }

  const missing = (id: string) => Object.assign(new Error(`No such customer: '${id}'`), { type: "StripeInvalidRequestError", code: "resource_missing", statusCode: 404 });

  async function storedCustomer(profileId: string) {
    const [row] = await t.rows<{ stripe_customer_id: string | null }>("select stripe_customer_id from profiles where id = $1", [profileId]);
    return row.stripe_customer_id;
  }

  test("reuses a stored customer that exists in this Stripe account", async () => {
    const profileId = await fan({ stripe_customer_id: "cus_live_here" });
    const s = fakeStripe(async () => ({ id: "cus_live_here" }));

    const result = await ensureStripeCustomerForProfile(t.db, s.stripe, profileId);

    assert.equal(result.stripeCustomerId, "cus_live_here");
    assert.equal(s.calls.create.length, 0);
    assert.equal(await storedCustomer(profileId), "cus_live_here");
  });

  test("replaces a stored customer this Stripe account has never heard of", async () => {
    const profileId = await fan({ stripe_customer_id: "cus_other_account" });
    const s = fakeStripe(async (id) => {
      throw missing(id);
    });

    const result = await ensureStripeCustomerForProfile(t.db, s.stripe, profileId);

    assert.equal(result.stripeCustomerId, "cus_new");
    assert.equal(result.profile.stripe_customer_id, "cus_new");
    assert.equal(s.calls.create.length, 1);
    assert.equal(await storedCustomer(profileId), "cus_new");
  });

  test("replaces a stored customer that was deleted in Stripe", async () => {
    const profileId = await fan({ stripe_customer_id: "cus_deleted" });
    const s = fakeStripe(async () => ({ id: "cus_deleted", deleted: true }));

    const result = await ensureStripeCustomerForProfile(t.db, s.stripe, profileId);

    assert.equal(result.stripeCustomerId, "cus_new");
    assert.equal(await storedCustomer(profileId), "cus_new");
  });

  test("keeps the stored customer and fails when Stripe cannot answer, rather than minting a second one", async () => {
    const profileId = await fan({ stripe_customer_id: "cus_live_here" });
    const s = fakeStripe(async () => {
      throw Object.assign(new Error("connection reset"), { type: "StripeConnectionError" });
    });

    await assert.rejects(ensureStripeCustomerForProfile(t.db, s.stripe, profileId), /connection reset/);
    assert.equal(s.calls.create.length, 0);
    assert.equal(await storedCustomer(profileId), "cus_live_here");
  });

  test("creates and stores a customer when the profile has none, named after the profile", async () => {
    const profileId = await fan({ first_name: "Ada", last_name: "Lovelace", email: `ada-${randomUUID()}@x.test` });
    const s = fakeStripe(async () => ({}));

    const result = await ensureStripeCustomerForProfile(t.db, s.stripe, profileId);

    assert.equal(result.stripeCustomerId, "cus_new");
    assert.equal(s.calls.retrieve.length, 0);
    assert.equal(s.calls.create[0].name, "Ada Lovelace");
    assert.deepEqual(s.calls.create[0].metadata, { profile_id: profileId });
    assert.equal(await storedCustomer(profileId), "cus_new");
  });
});

describe("beneficiaryNeedsMaterialization", () => {
  const org: VerifiedOrganization = {
    id: randomUUID(),
    name: "Center For Humane Technology",
    website_url: "https://humanetech.com",
    display_description: "Aligning technology with humanity's best interests.",
    ein: "823492182",
    is_active: true,
    is_501c3_verified: true,
    total_raised_cents: 0,
    total_backers_count: 0,
  };

  test("is false only for a beneficiary already keyed to this nomination", () => {
    assert.equal(beneficiaryNeedsMaterialization(inherited(org, { source: "nomination", assignment_id: "a1" })), false);
  });

  test("is true for both inherited tiers", () => {
    assert.equal(beneficiaryNeedsMaterialization(inherited(org, { source: "podcast_default", assignment_id: "show-default" })), true);
    assert.equal(beneficiaryNeedsMaterialization(inherited(org)), true);
  });

  // Defensive: the resolver cannot produce this shape, but downstream relies on a materialized id being non-null.
  test("is true for a nomination-sourced beneficiary with no id, however impossible", () => {
    assert.equal(beneficiaryNeedsMaterialization(inherited(org, { source: "nomination", assignment_id: null })), true);
  });
});

describe("materializeNominationBeneficiary", () => {
  async function pair() {
    return { podcastId: await show(), nomineeId: await guest() };
  }

  test("writes nothing when the nomination already owns its assignment", async () => {
    const n = await nomination();

    const result = await materializeNominationBeneficiary(t.db, { podcastId: n.podcastId, nomineeProfileId: n.nomineeId, beneficiary: n.beneficiary });

    assert.equal(result.assignment_id, n.assignmentId);
    assert.equal((await assignmentsOf(n.podcastId)).length, 1);
  });

  test("pins the GLOBAL default into a real per-nomination row", async () => {
    const { podcastId, nomineeId } = await pair();
    const org = await organization();

    const result = await materializeNominationBeneficiary(t.db, { podcastId, nomineeProfileId: nomineeId, beneficiary: inherited(org) });

    // It is this nomination's own assignment now, whichever tier supplied the org.
    assert.equal(result.source, "nomination");
    const rows = await assignmentsOf(podcastId);
    assert.equal(rows.length, 1);
    assert.equal(result.assignment_id, rows[0].id);
    assert.equal(rows[0].nominee_profile_id, nomineeId);
    assert.equal(rows[0].organization_id, org.id);
    assert.equal(rows[0].organization_name_snapshot, org.name);
    assert.equal(rows[0].organization_ein_snapshot, org.ein);
    // Nobody's individual decision: the platform's configured default, written down; dLogos chose it.
    assert.equal(rows[0].set_by, null);
    assert.equal(rows[0].set_by_role, "admin");
    assert.equal(rows[0].chosen_by, "dlogos");
  });

  /**
   * A SHOW-LEVEL default is inherited too. The freeze is keyed on the NOMINEE key, so a show default
   * is not frozen by a pledge for a nominee that merely inherited it; the nominee needs its own row.
   */
  test("pins the SHOW-LEVEL default for a nominee that inherited it", async () => {
    const { podcastId, nomineeId } = await pair();
    const org = await organization();
    const showRow = await t.insert("nomination_beneficiaries", { podcast_id: podcastId, nominee_profile_id: null, organization_id: org.id, organization_name_snapshot: org.name });

    const result = await materializeNominationBeneficiary(t.db, {
      podcastId,
      nomineeProfileId: nomineeId,
      beneficiary: inherited(org, { source: "podcast_default", assignment_id: showRow, is_podcast_default: true }),
    });

    assert.notEqual(result.assignment_id, showRow);
    assert.equal(result.is_podcast_default, false);
    const [own] = await t.rows<Row>("select * from nomination_beneficiaries where id = $1", [result.assignment_id]);
    assert.equal(own.nominee_profile_id, nomineeId);
  });

  test("materializes the show-level row itself for a podcast-level pledge", async () => {
    const podcastId = await show();
    const org = await organization();

    const result = await materializeNominationBeneficiary(t.db, { podcastId, nomineeProfileId: null, beneficiary: inherited(org) });

    const [row] = await assignmentsOf(podcastId);
    assert.equal(row.nominee_profile_id, null);
    assert.equal(result.assignment_id, row.id);
    assert.equal(result.is_podcast_default, true);
  });

  test("pins the whole inherited set, so the fan's pick does not hide the other causes", async () => {
    const { podcastId, nomineeId } = await pair();
    const orgA = await organization();
    const orgB = await organization();
    const primary = inherited(orgA, { source: "podcast_default", assignment_id: randomUUID(), position: 1, chosen_by: "show" });
    const second = inherited(orgB, { source: "podcast_default", assignment_id: randomUUID(), position: 2, chosen_by: "fans" });

    const result = await materializeNominationBeneficiary(t.db, { podcastId, nomineeProfileId: nomineeId, beneficiary: second, beneficiaries: [primary, second] });

    const rows = await assignmentsOf(podcastId);
    assert.deepEqual(
      rows.map((row) => [row.organization_id, row.position, row.chosen_by]),
      [
        [orgA.id, 1, "show"],
        [orgB.id, 2, "fans"],
      ],
    );
    // The pledge is pinned to the cause the fan picked, not to the primary.
    assert.equal(result.assignment_id, rows[1].id);
    assert.equal(result.organization.id, orgB.id);
    assert.equal(result.source, "nomination");
  });

  /**
   * IDEMPOTENT. The uniqueness rule is a FUNCTIONAL index over COALESCE(nominee_profile_id::text,
   * 'general'), so this cannot be an upsert. 23505 is success: two concurrent prepares resolved the
   * same default a moment earlier and end up naming the same row.
   */
  test("treats a duplicate-key race as success and adopts the winning row", async () => {
    const { podcastId, nomineeId } = await pair();
    const org = await organization();
    const raced = await t.insert("nomination_beneficiaries", { podcast_id: podcastId, nominee_profile_id: nomineeId, organization_id: org.id, organization_name_snapshot: org.name });

    const result = await materializeNominationBeneficiary(t.db, { podcastId, nomineeProfileId: nomineeId, beneficiary: inherited(org) });

    assert.equal(result.assignment_id, raced);
    assert.equal((await assignmentsOf(podcastId)).length, 1);
  });

  test("reads a raced show-level row back by its NULL nominee", async () => {
    const podcastId = await show();
    const org = await organization();
    const raced = await t.insert("nomination_beneficiaries", { podcast_id: podcastId, nominee_profile_id: null, organization_id: org.id, organization_name_snapshot: org.name });

    const result = await materializeNominationBeneficiary(t.db, { podcastId, nomineeProfileId: null, beneficiary: inherited(org) });

    assert.equal(result.assignment_id, raced);
  });

  // PLD01: the organization became ineligible between the resolve and the write; from the fan's
  // side it is the same fact the resolver would have answered a moment earlier.
  test("reports an ineligible organization as pledge_no_beneficiary, not a 500", async () => {
    const { podcastId, nomineeId } = await pair();
    const org = await organization({ is_active: false });

    await refused(materializeNominationBeneficiary(t.db, { podcastId, nomineeProfileId: nomineeId, beneficiary: inherited(org) }), "pledge_no_beneficiary");
    assert.equal((await assignmentsOf(podcastId)).length, 0);
  });

  // Any other write failure stays a failure: a pledge must not proceed unpinned.
  test("rethrows an unrecognized write error rather than pledging against nothing", async () => {
    const { podcastId, nomineeId } = await pair();
    const org = await organization();
    const bad = inherited(org, { set_by_role: "robot" as ResolvedBeneficiary["set_by_role"] });

    await failsRaw(materializeNominationBeneficiary(t.db, { podcastId, nomineeProfileId: nomineeId, beneficiary: bad }));
  });

  test("refuses to invent success when the raced row cannot be read back", async () => {
    const { podcastId, nomineeId } = await pair();
    const holder = await organization();
    // The nominee's position 1 is taken by ANOTHER organization: the insert collides (23505) on the
    // position key, and there is no row for this organization to adopt.
    await t.insert("nomination_beneficiaries", { podcast_id: podcastId, nominee_profile_id: nomineeId, organization_id: holder.id, organization_name_snapshot: holder.name });
    const org = await organization();

    await failsRaw(materializeNominationBeneficiary(t.db, { podcastId, nomineeProfileId: nomineeId, beneficiary: inherited(org) }));
    assert.equal((await assignmentsOf(podcastId)).length, 1);
  });
});

/**
 * EPISODE CONFIRMATION IS A FACT (P4). What is decided in TypeScript: the ORDER of the two writes
 * (the attestation first; staging is guarded on it, so the reverse order stages nothing) and the
 * NULL-safe nominee match for a podcast-level nomination.
 */
describe("confirmEpisodeForNomination", () => {
  test("writes the attestation, then stages the nomination's active pledges from it", async () => {
    const n = await nomination();
    const pledgeId = await t.insert("podcast_pledges", pledgeRow(n.podcastId, { nominee_profile_id: n.nomineeId, backer_id: n.backerId }));

    const result = await confirmEpisodeForNomination(t.db, { nominationKey: `${n.podcastId}::${n.nomineeId}`, episodeUrl: "https://example.com/ep/1", adminProfileId: null });

    const [confirmation] = await t.rows<Row>("select * from nomination_episode_confirmations where id = $1", [result.confirmationId]);
    assert.equal(confirmation.nominee_profile_id, n.nomineeId);
    assert.equal(result.stagedCount, 1);
    assert.deepEqual(result.pledgeIds, [pledgeId]);
    const row = await pledgeById(pledgeId);
    assert.equal(row.conditional_status, "scheduled_for_charge");
    assert.equal(row.episode_url, "https://example.com/ep/1");
    assert.ok(row.release_verified_at);
    const events = await t.rows<Row>("select event_type from podcast_pledge_events where pledge_id = $1", [pledgeId]);
    assert.deepEqual(events.map((e) => e.event_type), ["release_verified"]);
  });

  // A podcast-level nomination matches the NULL nominee: `.eq(col, null)` once resolved it to zero
  // pledges and reported success.
  test("stages a podcast-level nomination's pledges, and not a nominee's on the same show", async () => {
    const n = await nomination();
    const showLevel = await t.insert("podcast_pledges", pledgeRow(n.podcastId, { nominee_profile_id: null, backer_id: n.backerId }));
    const nomineeLevel = await t.insert("podcast_pledges", pledgeRow(n.podcastId, { nominee_profile_id: n.nomineeId, backer_id: n.backerId }));

    const result = await confirmEpisodeForNomination(t.db, { nominationKey: `${n.podcastId}::general`, episodeUrl: "https://example.com/ep/1", adminProfileId: null });

    assert.deepEqual(result.pledgeIds, [showLevel]);
    assert.equal((await pledgeById(showLevel)).conditional_status, "scheduled_for_charge");
    assert.equal((await pledgeById(nomineeLevel)).conditional_status, "active");
  });

  // A SECOND CONFIRMATION IS A REFUSAL, NOT A FAILURE: one live confirmation per nomination.
  test("refuses a second live confirmation as episode_already_confirmed", async () => {
    const n = await nomination();
    const input = { nominationKey: `${n.podcastId}::${n.nomineeId}`, episodeUrl: "https://example.com/ep/1", adminProfileId: null };
    await confirmEpisodeForNomination(t.db, input);

    await refused(confirmEpisodeForNomination(t.db, input), "episode_already_confirmed");
  });
});

// The queue asks the question the staging function answers: a row it would skip must not be listed forever.
describe("fetchReleaseQueue", () => {
  test("lists only confirmed pledges whose later portion is active or staged", async () => {
    const n = await nomination();
    const base = { nominee_profile_id: n.nomineeId };
    const active = await t.insert("podcast_pledges", pledgeRow(n.podcastId, { ...base, backer_id: await fan() }));
    const staged = await t.insert("podcast_pledges", pledgeRow(n.podcastId, { ...base, backer_id: await fan(), conditional_status: "scheduled_for_charge" }));
    await t.insert("podcast_pledges", pledgeRow(n.podcastId, { ...base, backer_id: await fan(), status: "pending", conditional_status: "none" }));
    await t.insert("podcast_pledges", pledgeRow(n.podcastId, { ...base, backer_id: await fan(), conditional_status: "charged" }));
    await t.insert("podcast_pledges", pledgeRow(n.podcastId, { ...base, backer_id: await fan(), status: "canceled", conditional_status: "canceled" }));

    const queue = (await fetchReleaseQueue(t.db)).filter((item) => item.podcast_id === n.podcastId);

    assert.equal(queue.length, 1);
    assert.deepEqual([...queue[0].pledge_ids].sort(), [active, staged].sort());
  });
});
