import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { Resend } from "resend";

/**
 * THE MONEY-EMAIL SENDER (P3, D10).
 *
 * Called by `public.drain_pledge_communications()` via pg_net, once a minute, from
 * `cron.schedule('pledge-communications-drainer', ...)`. Registered in
 * `supabase/config.toml` with `verify_jwt = false`, which is not a preference: no
 * `net.http_post` anywhere in this repo sends an Authorization header, so every one of the
 * scheduled functions is registered the same way.
 *
 * IT RENDERS NOTHING AND IMPORTS NO COPY. Subject, HTML and plaintext are already on the
 * row, composed by `lib/pledging/emails/` in the Next app at enqueue time. That is D10's
 * "stored rendered content" and it is what makes "which exact words did this fan receive"
 * answerable forever. It is also the trap PR #1682 fell into twice: it re-typed the expiry
 * body in PL/pgSQL and the reminder body in Deno, each with its own hand-rolled HTML
 * escaper, each self-documented as needing to stay in sync with the TypeScript renderer it
 * duplicated. Both TypeScript renderers became dead code. If you find yourself writing a
 * sentence in this file, stop: it belongs in `lib/pledging/copy.ts`.
 *
 * ═══ NEVER DELETE OR DROP A ROW ON FAILURE ═══
 * `supabase/functions/email-sender/index.ts:174-181` deletes its queue message when the
 * send fails, with the comment "Try to delete the message to avoid reprocessing". A
 * durability requirement cannot be built on a drainer whose failure path is data loss, and
 * that single line is the reason this outbox exists at all rather than reusing the pgmq
 * queue. Every path below writes an OUTCOME onto the row. There is no delete, and the
 * table REVOKEs DELETE from service_role anyway, so a future edit that tried would fail
 * loudly rather than quietly.
 *
 * ═══ 'accepted' IS NOT 'delivered' ═══ (R3)
 * Resend accepting the API call is the strongest true claim available: there is no bounce
 * or complaint webhook in this repo, so delivery is not knowable. `provider_message_id` is
 * stored so confirmation can land later. Do not rename this to `sent`.
 *
 * Secrets required on the project: `RESEND_API_KEY`, plus the standard `SUPABASE_URL` and
 * `SUPABASE_SERVICE_ROLE_KEY`. Preview branches do NOT inherit secrets.
 */

/**
 * The body `drain_pledge_communications()` posts.
 *
 * ONE FIELD, AND THAT IS THE SECURITY PROPERTY. This function is `verify_jwt = false`
 * because pg_cron cannot mint a JWT, which makes its URL reachable by anyone. So nothing
 * that governs behaviour may arrive in the body.
 *
 * `batchLimit` and `maxAttempts` used to. `maxAttempts` drives the IRREVERSIBLE transition
 * to terminal `failed`, and the SQL side's requeue deliberately never touches a terminal
 * row — so during a Resend outage one unauthenticated `POST {"maxAttempts": 1}` would walk
 * every claimed receipt straight to terminal, and a real backer would silently never learn
 * what they had committed to. Both knobs now come from `pledge_communications_settings`,
 * read by this function with its own service-role client, which is also what the
 * migration's comment already said happened.
 *
 * `requestedBy` survives as a log label only. It changes nothing.
 */
type DrainerPayload = {
  requestedBy?: string;
};

/** `app_configs.pledge_communications_settings`, as the migration seeds it. */
type DrainerSettings = {
  enabled: boolean;
  batchLimit: number;
  maxAttempts: number;
};

/** Only the columns this function reads. The row carries more; it needs none of it. */
type CommunicationRow = {
  id: string;
  kind: string;
  recipient_email: string | null;
  recipient_name: string | null;
  subject: string;
  body_html: string;
  body_text: string;
  attempts: number;
};

/**
 * Sender identity, mirroring `PLEDGE_FROM_ADDRESS` / `PLEDGE_REPLY_TO_EMAIL` in
 * `lib/pledging/copy.ts`, which is the source of truth. Deno cannot import a Next module,
 * so these two literals are the one unavoidable duplication in the money path — and it is
 * GUARDED rather than trusted: `lib/pledging/__tests__/communicationsContract.test.ts` reads
 * this file and fails if either string drifts from the constant.
 *
 * The reply-to is the point (R8). Every other sender in this repo hardcodes a no-reply
 * address and nothing else; a receipt that names a contact address for questions about a
 * charge, while arriving from an address that discards replies, contradicts itself.
 */
const FROM_ADDRESS = "dLogos <no-reply@updates.dlogos.xyz>";
const REPLY_TO_EMAIL = "team@dlogos.xyz";

/** Matches the SQL side's backoff exactly: 2^attempts minutes, capped at 6 hours. */
const BACKOFF_CAP_MINUTES = 360;
const DEFAULT_BATCH_LIMIT = 20;
const DEFAULT_MAX_ATTEMPTS = 6;

/** Keeps a long batch inside the function's wall clock, the share_reminder_sweeper habit. */
const MAX_ROWS_PER_INVOCATION = 50;

/**
 * A ceiling on `maxAttempts` as well as a floor. Not paranoia about the operator: the value
 * is the exponent in a doubling backoff, so 40 attempts is not "more patient", it is a row
 * that outlives everyone who remembers why it exists.
 *
 * THE TWO SIDES CLAMP DIFFERENTLY, AND THAT IS A KNOWN GAP RATHER THAN A HIDDEN ONE. The SQL
 * side reads the same settings row and only FLOORS it —
 * `GREATEST(COALESCE((v_settings->>'maxAttempts')::int, 6), 1)`, with no upper bound, and the
 * same shape for `p_limit`. So a settings row asking for 50 attempts means THIS side retires
 * a row at 20 while the SQL stuck-reaper is still waiting for 50, and a receipt would go
 * terminal earlier than the operator asked for.
 *
 * Deliberately NOT plumbed into SQL: that is a migration behind the review gate, to express a
 * bound that only matters when someone writes an absurd config. Instead the clamp LOGS when
 * it bites (`clampInt`), so the divergence appears in this function's own output rather than
 * as a receipt that died sooner than anyone expected. Cheaper, and it names itself.
 */
const MAX_ATTEMPTS_CEILING = 20;

function backoffMinutes(attempts: number): number {
  // `attempts` has already been incremented by the claim, so the first failure waits
  // 2 minutes rather than 1. The exponent is capped before the power so a hand-edited
  // value cannot overflow. Identical to the SQL side's arithmetic, and pinned against the
  // same golden table in `lib/pledging/__tests__/communicationsContract.test.ts`.
  return Math.min(Math.pow(2, Math.min(attempts, 16)), BACKOFF_CAP_MINUTES);
}

/**
 * Clamp a settings knob, and SAY SO when the clamp actually bites.
 *
 * The log line is the whole point of the `name` parameter. This side has an upper bound the
 * SQL side does not (see `MAX_ATTEMPTS_CEILING`), so a config above the ceiling makes the two
 * halves disagree about when a row is exhausted. Silent clamping would surface that only as a
 * receipt going terminal earlier than the operator asked, with nothing anywhere recording
 * why. A `configured=50 used=20` line makes it a five-second diagnosis instead.
 */
function clampInt(name: string, value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;

  const truncated = Math.trunc(value);
  const clamped = Math.min(Math.max(truncated, min), max);

  if (clamped !== truncated) {
    console.warn(
      `[pledge-communications-drainer] ${name} clamped: configured=${truncated} used=${clamped} (min=${min}, max=${max}). The SQL side floors but does not cap, so the two halves disagree above the cap.`,
    );
  }

  return clamped;
}

/**
 * Read the operator's settings, FAIL-CLOSED.
 *
 * Three things are true at once and only one arrangement satisfies all three:
 *
 *  - `enabled` is a real second gate. `pledge_communications_enabled` gates the app's
 *    ENQUEUE side; this gates the SEND side. Without reading it, "drainer off" was not a
 *    state at all — a direct POST to the public URL would claim and send whatever the app
 *    had enqueued, so disabling was a single gate wearing two names.
 *  - An unreadable or malformed settings row means DISABLED, never "run with defaults".
 *    That is the `generate_polls_batch` rule, and it matters more here: the defaults would
 *    otherwise send real money mail on a project whose configuration nobody could parse.
 *  - The numeric knobs DO fall back to defaults when individually absent or non-numeric,
 *    because a missing `batchLimit` is not a statement about whether to send.
 */
async function readSettings(
  // deno-lint-ignore no-explicit-any
  supabase: any,
): Promise<{ settings: DrainerSettings | null; reason: string }> {
  const { data, error } = await supabase
    .from("app_configs")
    .select("value")
    .eq("key", "pledge_communications_settings")
    .maybeSingle();

  if (error) return { settings: null, reason: "settings_unreadable" };
  if (!data?.value) return { settings: null, reason: "settings_absent" };

  let parsed: Record<string, unknown>;
  try {
    parsed = typeof data.value === "string" ? JSON.parse(data.value) : data.value;
  } catch {
    return { settings: null, reason: "settings_malformed" };
  }

  // Exactly `true`, like every other pledging switch: a value nobody deliberately wrote is
  // not a value somebody turned on.
  if (parsed?.enabled !== true) return { settings: null, reason: "disabled" };

  return {
    settings: {
      enabled: true,
      batchLimit: clampInt("batchLimit", parsed.batchLimit, DEFAULT_BATCH_LIMIT, 1, MAX_ROWS_PER_INVOCATION),
      maxAttempts: clampInt("maxAttempts", parsed.maxAttempts, DEFAULT_MAX_ATTEMPTS, 1, MAX_ATTEMPTS_CEILING),
    },
    reason: "enabled",
  };
}

function json(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return json(405, {
      success: false,
      error: "method_not_allowed",
      message: "POST only.",
      data: null,
    });
  }

  let body: DrainerPayload = {};
  try {
    body = (await req.json()) as DrainerPayload;
  } catch {
    // An empty body is fine, and now inconsequential: nothing in the body governs
    // behaviour, so a manual invoke and a scheduled one take the identical path.
  }

  const resendKey = Deno.env.get("RESEND_API_KEY");
  if (!resendKey) {
    // Loud rather than silent, and BEFORE the claim: claiming rows we cannot send would
    // burn an attempt each and age real receipts toward terminal for a configuration
    // problem. The polls trigger learned this the expensive way.
    console.error("[pledge-communications-drainer] RESEND_API_KEY is not set");
    return json(503, {
      success: false,
      error: "resend_not_configured",
      message: "Pledge email is not configured on this project.",
      data: null,
    });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // THE SEND-SIDE GATE, read before anything is claimed. Both knobs below come from here
  // and never from the request, and a row that cannot be read or parsed means asleep.
  const { settings, reason } = await readSettings(supabase);
  if (!settings) {
    console.log(
      `[pledge-communications-drainer] not running (${reason}), requestedBy=${body.requestedBy ?? "unknown"}`,
    );
    return json(200, {
      success: true,
      error: null,
      message: "Pledge communications draining is off.",
      data: { dispatched: false, reason },
    });
  }

  const { batchLimit, maxAttempts } = settings;

  // FOR UPDATE SKIP LOCKED inside the RPC. Two concurrent drainers step over each other's
  // rows rather than sending the same receipt twice.
  const { data: claimed, error: claimError } = await supabase.rpc(
    "claim_pledge_communications",
    { p_limit: batchLimit },
  );

  if (claimError) {
    console.error("[pledge-communications-drainer] claim failed", claimError);
    return json(500, {
      success: false,
      error: "claim_failed",
      message: "Could not claim pledge communications.",
      data: null,
    });
  }

  const rows = (claimed ?? []) as CommunicationRow[];
  if (rows.length === 0) {
    // The normal idle case, not a problem: the job runs every minute whether or not a
    // fan pledged in the last one.
    return json(200, {
      success: true,
      error: null,
      message: "Nothing to send.",
      data: { claimed: 0, accepted: 0, retried: 0, failed: 0, suppressed: 0 },
    });
  }

  const resend = new Resend(resendKey);
  const counts = { accepted: 0, retried: 0, failed: 0, suppressed: 0 };

  for (const row of rows) {
    // Per-row isolation, the send_share_reminder_batch habit: one row that throws must not
    // abort the batch and strand the rest in 'sending' until the stuck-reaper picks them up
    // a quarter of an hour later.
    try {
      if (!row.recipient_email) {
        // Unreachable through the claim (only 'pending' rows are claimed, and the
        // deliverability CHECK forbids a pending row with no address), so this is a
        // belt-and-braces branch. It records the reason rather than retrying an address
        // that does not exist.
        await supabase
          .from("podcast_pledge_communications")
          .update({
            status: "suppressed",
            suppression_reason: "no_recipient_email",
            updated_at: new Date().toISOString(),
          })
          .eq("id", row.id);
        counts.suppressed += 1;
        continue;
      }

      /**
       * A BARE ADDRESS, never `Name <addr>`. Every other sender in this repo does the same,
       * and here it is a correctness requirement rather than a convention.
       *
       * `recipient_name` is a raw `first_name last_name` join off `profiles`. A comma
       * ("Doe, Jane"), a suffix ("Ada Lovelace, Jr."), or a stray angle bracket makes the
       * header parse as MULTIPLE addresses, Resend answers 422, and the row then burns all
       * six attempts and goes terminal — so a real backer with a comma in their name would
       * silently never receive their money receipt, and nothing would look broken.
       *
       * Nothing is lost: the body already greets them by name, and the name is on the row
       * for the dashboard.
       */
      const { data: sent, error: sendError } = await resend.emails.send(
        {
          from: FROM_ADDRESS,
          to: row.recipient_email,
          replyTo: REPLY_TO_EMAIL,
          subject: row.subject,
          html: row.body_html,
          text: row.body_text,
        },
        /**
         * THE ROW ID IS THE IDEMPOTENCY KEY (P3's M5), and it is the right key for a reason worth
         * stating: it is stable across every retry of this row and unique across rows, which is
         * exactly the pair of properties such a key wants. Attempts 1 and 6 of one receipt carry
         * the same key, so a send that Resend accepted but whose outcome write failed cannot become
         * two emails when the stuck-reaper returns the row to 'pending'.
         *
         * It must NOT be derived from the content hash or the idempotency_key column: two rows can
         * legitimately carry identical content (a reminder re-enqueued after a renewal that landed
         * on the same date), and a shared key would silently drop the second.
         */
        { idempotencyKey: row.id }
      );

      if (sendError) throw new Error(sendError.message ?? "Resend rejected the send");

      await supabase
        .from("podcast_pledge_communications")
        .update({
          status: "accepted",
          accepted_at: new Date().toISOString(),
          provider_message_id: sent?.id ?? null,
          last_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id);

      counts.accepted += 1;
    } catch (error) {
      const detail = error instanceof Error ? error.message : "unknown send failure";
      const exhausted = row.attempts >= maxAttempts;

      // Terminal is still READABLE, never deleted: D10's "readable from the dashboard even
      // if email fails" is satisfied by the row surviving with its reason attached.
      const outcome = exhausted
        ? { status: "failed" as const }
        : {
            status: "pending" as const,
            next_attempt_at: new Date(
              Date.now() + backoffMinutes(row.attempts) * 60_000,
            ).toISOString(),
          };

      const { error: writeError } = await supabase
        .from("podcast_pledge_communications")
        .update({
          ...outcome,
          last_error: detail.slice(0, 500),
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id);

      if (writeError) {
        // The row is now stranded in 'sending'. Not lost: the SQL side's stuck-reaper
        // returns it to 'pending' after stuckMinutes, which is exactly the case that
        // reaper exists for. Logged so the cause is visible rather than inferred.
        //
        // AND IT NO LONGER RISKS A SECOND EMAIL. The reaper's own comment in
        // `20260812100302` still says a duplicate receipt is possible in this window
        // because "the send passes no Resend idempotency key" and names passing the row id
        // as a P4 candidate. P4 passes it (see the send above), so a requeued row that had
        // already been accepted now collides on the same key instead of arriving twice.
        // That migration is applied history and cannot be edited; this is the corrected
        // end of the same statement.
        console.error(
          `[pledge-communications-drainer] outcome write failed for ${row.id}`,
          writeError,
        );
      }

      if (exhausted) counts.failed += 1;
      else counts.retried += 1;

      console.error(
        `[pledge-communications-drainer] ${row.kind} ${row.id} attempt ${row.attempts} failed: ${detail}`,
      );
    }
  }

  return json(200, {
    success: true,
    error: null,
    message: `Processed ${rows.length} pledge communication(s).`,
    data: { claimed: rows.length, ...counts },
  });
});
