// Shared seeding for the pledge engine's behaviour suites (charging, revocation, lifecycle): a
// nomination ready to take pledges, a pledge with its current consent, the switches, a recording
// Stripe fake, and FAULT HOOKS (per-pledge triggers that fail a write or run a concurrent writer's
// statement at an exact point) so a "nothing below may fail the call" or a lost race is proven
// against real rows instead of a scripted mock.
import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import { isAppError, type AppError } from "@/lib/errors";
import { PLEDGE_CONSENT_VERSION } from "@/lib/pledging/shared";
import { daysFromNow, pledgeRow, type PledgeTestDb } from "./_pledgeDb";

export async function setConfig(t: PledgeTestDb, key: string, value: string | null) {
  await t.pg.query("delete from app_configs where key = $1", [key]);
  if (value !== null) await t.pg.query("insert into app_configs (key, value) values ($1, $2)", [key, value]);
}

/** The pledging switches (fail-closed rows); omitted means on for saving and charging, off for receipts. */
export async function switches(
  t: PledgeTestDb,
  { saving = true, charging = true, communications = false, maxAttempts = 3 }: { saving?: boolean; charging?: boolean; communications?: boolean; maxAttempts?: number } = {},
) {
  await setConfig(t, "pledge_saving_enabled", saving ? "true" : "false");
  await setConfig(t, "pledge_charging_enabled", charging ? "true" : "false");
  await setConfig(t, "pledge_communications_enabled", communications ? "true" : "false");
  await setConfig(t, "pledge_charge_settings", JSON.stringify({ maxAttempts }));
}

/** A show, a nominee, a backer (with an address and a Supabase user), a cause and its assignment, the episode confirmed unless told otherwise. */
export async function nomination(t: PledgeTestDb, { confirmed = true, nominee = true }: { confirmed?: boolean; nominee?: boolean } = {}) {
  const tag = randomUUID().slice(0, 8);
  const podcastId = await t.insert("podcasts", { name: `Show ${tag}`, slug: `show-${tag}` });
  const nomineeId = nominee ? await t.insert("profiles", { email: `${randomUUID()}@x.test`, slug: `guest-${tag}`, first_name: "Guest", profile_type: "reserved" }) : null;
  const backerAuthId = randomUUID();
  const backerEmail = `fan-${tag}@x.test`;
  // A real auth user: an in-app notification row references it (`notifications.to` -> `auth.users`).
  await t.pg.query("insert into auth.users (id, email) values ($1, $2)", [backerAuthId, backerEmail]);
  const backerId = await t.insert("profiles", { email: backerEmail, slug: `fan-${tag}`, first_name: "Ada", last_name: "Lovelace", profile_type: "user", supabase_user_id: backerAuthId });
  const orgId = await t.insert("verified_organizations", { name: `Cause ${tag}`, website_url: "https://example.org", display_description: "d", ein: tag, is_501c3_verified: true });
  const assignmentId = await t.insert("nomination_beneficiaries", {
    podcast_id: podcastId,
    nominee_profile_id: nomineeId,
    organization_id: orgId,
    organization_name_snapshot: `Cause ${tag}`,
    organization_ein_snapshot: tag,
  });
  if (confirmed) await t.insert("nomination_episode_confirmations", { podcast_id: podcastId, nominee_profile_id: nomineeId, episode_url: "https://example.org/ep" });
  return { podcastId, nomineeId, backerId, backerAuthId, backerEmail, orgId, assignmentId, tag };
}

export type Nomination = Awaited<ReturnType<typeof nomination>>;

/** Another backer, for "someone else's pledge". */
export const stranger = (t: PledgeTestDb) => t.insert("profiles", { email: `${randomUUID()}@x.test`, slug: `s-${randomUUID()}`, profile_type: "user" });

/**
 * A confirmed, chargeable pledge with its current consent (the snapshot matches the row, so the
 * claim accepts it and the consent text can be rebuilt from it). `consent: false` seeds no consent;
 * `confirmedAt` dates the consent (the renewal anchor).
 */
export async function pledge(
  t: PledgeTestDb,
  n: Nomination,
  over: Record<string, unknown> = {},
  { consent = true, confirmedAt = daysFromNow(-10) }: { consent?: boolean; confirmedAt?: string } = {},
) {
  const base = pledgeRow(n.podcastId, {
    nominee_profile_id: n.nomineeId,
    backer_id: n.backerId,
    customer_email: n.backerEmail,
    recipient_organization_id: n.orgId,
    recipient_organization_name_snapshot: `Cause ${n.tag}`,
    recipient_organization_ein_snapshot: n.tag,
    beneficiary_assignment_id: n.assignmentId,
    podcast_name_snapshot: `Show ${n.tag}`,
    podcast_slug_snapshot: `show-${n.tag}`,
    guest_name_snapshot: "Guest",
    stripe_customer_id: `cus_${n.tag}`,
    stripe_payment_method_id: `pm_${n.tag}`,
    ...over,
  });
  const snapshot = {
    total_amount_cents: base.total_amount_cents,
    earmark_cents: base.earmark_cents,
    fee_cents: base.fee_cents,
    send_later_amount_cents: base.send_later_amount_cents,
    beneficiary_assignment_id: n.assignmentId,
    recipient_organization_name: `Cause ${n.tag}`,
    beneficiary_ein: n.tag,
  };
  const pledgeId = await t.insert("podcast_pledges", { ...base, consent_render_snapshot: snapshot });
  let consentId: string | null = null;
  if (consent) {
    consentId = await t.insert("podcast_pledge_consents", {
      pledge_id: pledgeId,
      consent_text_version: PLEDGE_CONSENT_VERSION,
      consent_text: "terms",
      consent_text_hash: "h",
      consent_render_snapshot: snapshot,
      confirmed_at: confirmedAt,
    });
    await t.pg.query("update podcast_pledges set current_consent_id = $1, consent_confirmed_at = $2 where id = $3", [consentId, confirmedAt, pledgeId]);
  }
  return { pledgeId, consentId };
}

/** One column set of a pledge, as the database holds it now. */
export async function pledgeNow(t: PledgeTestDb, pledgeId: string) {
  const [row] = await t.rows<Record<string, unknown>>("select * from podcast_pledges where id = $1", [pledgeId]);
  return row;
}

export const countRows = async (t: PledgeTestDb, table: string, pledgeId: string) =>
  Number((await t.rows<{ n: string | number }>(`select count(*) as n from "${table}" where pledge_id = $1`, [pledgeId]))[0].n);

export const notificationsFor = (t: PledgeTestDb, pledgeId: string) =>
  t.rows<{ type: string; to: string; metadata: Record<string, unknown> }>("select type, \"to\", metadata from notifications where metadata->>'pledge_id' = $1", [pledgeId]);

/**
 * FAULT HOOKS. A `test_hooks` row arms one trigger point for ONE pledge: with no statement the
 * write raises (a failed write, as a dropped connection or a constraint would fail it); with a
 * statement it runs that statement once, at that exact point (a concurrent writer winning a race).
 *
 *   consent_inserted     after a consent row is inserted
 *   pointer_moved        after the pledge's current_consent_id moves
 *   pledge_write         before any OTHER update of the pledge (the lifecycle write, the revocation)
 *   event_insert         before a timeline event is inserted
 *   comm_insert / comm_update   before an outbox row is written / changed
 *   notification_insert  before an in-app notification for the pledge is inserted
 *   attempt_insert       before a charge-attempt reservation is inserted
 *   transaction_insert   before a ledger row is inserted
 */
export type HookPoint =
  | "consent_inserted"
  | "pointer_moved"
  | "pledge_write"
  | "event_insert"
  | "comm_insert"
  | "comm_update"
  | "notification_insert"
  | "attempt_insert"
  | "transaction_insert";

export async function installFaultHooks(t: PledgeTestDb) {
  await t.pg.exec(`
    create table test_hooks (id serial primary key, pledge_id uuid not null, hook text not null, statement text);
    create or replace function test_hook() returns trigger language plpgsql as $fn$
    declare
      h record;
      r record;
      pid uuid;
    begin
      if TG_OP = 'DELETE' then r := OLD; else r := NEW; end if;
      if TG_TABLE_NAME = 'notifications' then
        pid := nullif(NEW.metadata->>'pledge_id', '')::uuid;
      elsif TG_TABLE_NAME = 'podcast_pledges' then
        pid := NEW.id;
        if TG_ARGV[0] = 'pointer_moved' and NEW.current_consent_id is not distinct from OLD.current_consent_id then return r; end if;
        if TG_ARGV[0] = 'pledge_write' and NEW.current_consent_id is distinct from OLD.current_consent_id then return r; end if;
      else
        pid := NEW.pledge_id;
      end if;
      for h in select * from test_hooks where pledge_id = pid and hook = TG_ARGV[0] order by id loop
        if h.statement is null then
          raise exception 'test fault: % on pledge %', TG_ARGV[0], pid;
        end if;
        delete from test_hooks where id = h.id;
        execute h.statement;
      end loop;
      return r;
    end
    $fn$;
    create trigger test_consent_inserted after insert on podcast_pledge_consents for each row execute function test_hook('consent_inserted');
    create trigger test_pointer_moved after update on podcast_pledges for each row execute function test_hook('pointer_moved');
    create trigger test_pledge_write before update on podcast_pledges for each row execute function test_hook('pledge_write');
    create trigger test_event_insert before insert on podcast_pledge_events for each row execute function test_hook('event_insert');
    create trigger test_comm_insert before insert on podcast_pledge_communications for each row execute function test_hook('comm_insert');
    create trigger test_comm_update before update on podcast_pledge_communications for each row execute function test_hook('comm_update');
    create trigger test_attempt_insert before insert on podcast_pledge_charge_attempts for each row execute function test_hook('attempt_insert');
    create trigger test_transaction_insert before insert on podcast_pledge_transactions for each row execute function test_hook('transaction_insert');
  `);
  const [notifications] = await t.rows<{ ok: boolean }>("select to_regclass('public.notifications') is not null as ok");
  if (notifications?.ok) {
    await t.pg.exec("create trigger test_notification_insert before insert on notifications for each row execute function test_hook('notification_insert')");
  }
}

/** Arm a hook for one pledge: a failure (no statement) or a concurrent writer's statement, run once. */
export async function hook(t: PledgeTestDb, pledgeId: string, point: HookPoint, statement: string | null = null) {
  await t.pg.query("insert into test_hooks (pledge_id, hook, statement) values ($1, $2, $3)", [pledgeId, point, statement]);
}

export interface StripeCall {
  method: string;
  params: Record<string, unknown>;
  options?: Record<string, unknown>;
}

/**
 * A Stripe double with only what the pledge paths call, recording every call (never a real client).
 * `onCreate` runs inside `paymentIntents.create` (to read the database at the moment Stripe is
 * called, or to throw what Stripe would).
 */
export function fakeStripe(
  config: {
    paymentIntent?: Record<string, unknown>;
    setupIntent?: Record<string, unknown>;
    onCreate?: (params: Record<string, unknown>) => Promise<void> | void;
    retrieveThrows?: Error;
  } = {},
) {
  const calls: StripeCall[] = [];
  const record = (method: string, params: Record<string, unknown>, options?: Record<string, unknown>) => calls.push({ method, params, options });
  const stripe = {
    paymentIntents: {
      create: async (params: Record<string, unknown>, options?: Record<string, unknown>) => {
        record("paymentIntents.create", params, options);
        if (config.onCreate) await config.onCreate(params);
        return { id: `pi_${randomUUID().slice(0, 8)}`, client_secret: "secret_payment", status: "requires_confirmation" };
      },
      retrieve: async (id: string) => {
        record("paymentIntents.retrieve", { id });
        if (config.retrieveThrows) throw config.retrieveThrows;
        return { id, amount: 500, status: "succeeded", payment_method: "pm_from_intent", ...config.paymentIntent };
      },
    },
    setupIntents: {
      create: async (params: Record<string, unknown>, options?: Record<string, unknown>) => {
        record("setupIntents.create", params, options);
        return { id: `seti_${randomUUID().slice(0, 8)}`, client_secret: "secret_setup" };
      },
      retrieve: async (id: string) => {
        record("setupIntents.retrieve", { id });
        if (config.retrieveThrows) throw config.retrieveThrows;
        return { id, status: "succeeded", payment_method: "pm_from_setup", ...config.setupIntent };
      },
    },
  };
  return { stripe: stripe as unknown as Stripe, calls, called: (method: string) => calls.filter((c) => c.method === method) };
}

/**
 * Run `fn` with `console.error` captured (the intentional faults log by design): returns what `fn`
 * returned and the first argument of every logged line, so a test can assert the failure was logged.
 */
export async function withLoggedErrors<T>(fn: () => Promise<T>): Promise<{ result: T; logged: string[] }> {
  const original = console.error;
  const logged: string[] = [];
  console.error = (...args: unknown[]) => {
    logged.push(String(args[0]));
  };
  try {
    return { result: await fn(), logged };
  } finally {
    console.error = original;
  }
}

/** The refusal a call threw (an `AppError`), or a failure if it resolved or threw something else. */
export async function refusalOf(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    if (isAppError(error)) return error;
    throw error;
  }
  throw new Error("expected a refusal, and the call resolved");
}
