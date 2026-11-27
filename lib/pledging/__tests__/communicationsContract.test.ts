import * as fs from "fs";
import * as path from "path";
import { PLEDGE_FROM_ADDRESS, PLEDGE_REPLY_TO_EMAIL } from "@/lib/pledging/copy";
import { computeCommunicationContentHash } from "@/lib/pledging/communications";

/**
 * THE CROSS-BOUNDARY CONTRACTS, ASSERTED RATHER THAN TRUSTED.
 *
 * Three lists in this feature live in two places each, and nothing in the build can see
 * both: TypeScript unions against SQL CHECK constraints, and Next constants against a Deno
 * file that no Next tool compiles. S13 is exactly this lesson — `event_type` was bare TEXT
 * with the union living only in TypeScript, and it went unconstrained in the database for
 * months without anyone noticing.
 *
 * So these tests PARSE THE OTHER SIDE'S SOURCE. That is the same technique
 * `pages/admin/__tests__/adminTabs.test.ts` uses, and it is the only kind of check that can
 * fail when the two drift.
 */

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

// LF-normalized: a Windows checkout (core.autocrlf) has CRLF on disk, which breaks the
// multi-line substrings and fixed-width slices below.
function read(relative: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relative), "utf8").replace(/\r\n/g, "\n");
}

/** Values inside a `CHECK (col IN ( 'a', 'b' ))` block, comments stripped. */
function checkValues(sql: string, constraintFragment: string): string[] {
  const at = sql.indexOf(constraintFragment);
  if (at === -1) throw new Error(`Constraint fragment not found: ${constraintFragment}`);

  const open = sql.indexOf("(", sql.indexOf("IN", at));
  let depth = 0;
  let close = open;
  for (let i = open; i < sql.length; i += 1) {
    if (sql[i] === "(") depth += 1;
    if (sql[i] === ")") {
      depth -= 1;
      if (depth === 0) {
        close = i;
        break;
      }
    }
  }

  return (sql.slice(open, close).match(/'([a-z0-9_]+)'/g) ?? []).map((v) => v.slice(1, -1));
}

/** The union members declared for a TypeScript type alias, comments stripped. */
function unionMembers(source: string, typeName: string): string[] {
  const at = source.indexOf(`export type ${typeName} =`);
  if (at === -1) throw new Error(`Type not found: ${typeName}`);

  const end = source.indexOf(";", at);
  const body = source
    .slice(at, end)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");

  return (body.match(/"([a-z0-9_]+)"/g) ?? []).map((v) => v.slice(1, -1));
}

const COMMUNICATIONS_SQL = "supabase/migrations/20260812100301_pledge_communications.sql";
const EVENTS_SQL = "supabase/migrations/20260812100303_pledge_consent_affirmed_event.sql";
const DRAINER = "supabase/functions/pledge-communications-drainer/index.ts";

describe("kind: the TypeScript union and the database CHECK are one list", () => {
  it("agrees value for value", () => {
    const sqlValues = checkValues(read(COMMUNICATIONS_SQL), "podcast_pledge_communications_kind_check");
    const tsValues = unionMembers(read("interfaces/pledge.ts"), "PledgeCommunicationKind");

    expect(tsValues.sort()).toEqual(sqlValues.sort());
  });

  it("carries the two P3-live kinds and the six declared for P4", () => {
    const sqlValues = checkValues(read(COMMUNICATIONS_SQL), "podcast_pledge_communications_kind_check");

    expect(sqlValues).toContain("pledge_affirmed");
    expect(sqlValues).toContain("pledge_revoked");
    expect(sqlValues).toHaveLength(8);
  });
});

describe("status: the TypeScript union and the database CHECK are one list", () => {
  it("agrees value for value", () => {
    const sqlValues = checkValues(read(COMMUNICATIONS_SQL), "podcast_pledge_communications_status_check");
    const tsValues = unionMembers(read("interfaces/pledge.ts"), "PledgeCommunicationStatus");

    expect(tsValues.sort()).toEqual(sqlValues.sort());
  });

  /**
   * R3, pinned on BOTH sides. `accepted` means Resend accepted the API call; there is no
   * bounce or complaint webhook in this repo, so `sent` or `delivered` would be a claim
   * nothing can support. A rename would have to change the CHECK, this test and the
   * dashboard label together, which is the point.
   */
  it("uses `accepted` and never `sent` or `delivered`", () => {
    const sqlValues = checkValues(read(COMMUNICATIONS_SQL), "podcast_pledge_communications_status_check");

    expect(sqlValues).toContain("accepted");
    expect(sqlValues).not.toContain("sent");
    expect(sqlValues).not.toContain("delivered");
  });
});

describe("the pledge event union (R4)", () => {
  it("gained consent_affirmed on both sides", () => {
    expect(read("interfaces/pledge.ts")).toContain("| \"consent_affirmed\"");
    expect(read(EVENTS_SQL)).toContain("'consent_affirmed'");
  });

  /**
   * The two `communication_*` types were considered and dropped: the communications table
   * IS the record of what was said and whether it left, and mirroring each send into an
   * append-only events table with different mutability rules double-writes one fact into
   * two places that can then disagree.
   */
  it("did not also gain the communication_* types that were deliberately dropped", () => {
    const source = read("interfaces/pledge.ts");
    expect(source).not.toContain("\"communication_enqueued\"");
    expect(source).not.toContain("\"communication_failed\"");
  });
});

/**
 * THE DENO BOUNDARY. `supabase/` is excluded from both `tsconfig.json` and `.eslintignore`,
 * so nothing in the Next toolchain reads the drainer. These parse it as text, which is the
 * only way to catch a drift that no compiler will.
 */
describe("the drainer's sender identity mirrors copy.ts (R8)", () => {
  const source = read(DRAINER);

  it("uses the same from-address constant Next does", () => {
    expect(source).toContain(`const FROM_ADDRESS = ${JSON.stringify(PLEDGE_FROM_ADDRESS)};`);
  });

  it("uses the same reply-to constant Next does, so a receipt can be replied to", () => {
    expect(source).toContain(`const REPLY_TO_EMAIL = ${JSON.stringify(PLEDGE_REPLY_TO_EMAIL)};`);
    expect(source).toMatch(/replyTo:\s*REPLY_TO_EMAIL/);
  });
});

describe("the drainer's failure path", () => {
  const source = read(DRAINER);

  /**
   * `supabase/functions/email-sender/index.ts:174-181` DELETES its queue message when the
   * send fails. A durability requirement cannot be built on a drainer whose failure path is
   * data loss, and that one line is the reason this outbox exists at all. The table also
   * REVOKEs DELETE from service_role, so this is the second of two guards.
   */
  it("never deletes or removes a row", () => {
    expect(source).not.toMatch(/\.delete\s*\(/);
    expect(source).not.toMatch(/\.remove\s*\(/);
  });

  it("writes an outcome on both the success and the failure branch", () => {
    expect(source).toMatch(/status:\s*"accepted"/);
    expect(source).toMatch(/status:\s*"failed" as const/);
    expect(source).toMatch(/status:\s*"pending" as const/);
  });

  it("records `accepted`, never `sent`, on the success branch (R3)", () => {
    expect(source).not.toMatch(/status:\s*"sent"/);
    expect(source).toMatch(/accepted_at:/);
    expect(source).toMatch(/provider_message_id:/);
  });

  /** One bad row must not abort the batch and strand the rest in the `sending` mutex. */
  it("isolates each row in its own try/catch", () => {
    const loopAt = source.indexOf("for (const row of rows)");
    expect(loopAt).toBeGreaterThan(-1);
    expect(source.slice(loopAt)).toMatch(/try\s*\{/);
  });

  it("claims through the RPC rather than selecting rows itself", () => {
    expect(source).toContain("supabase.rpc(\n    \"claim_pledge_communications\"");
  });

  /**
   * It sends what the row holds. A sentence composed here would be a second wording of a
   * stored artifact, which is the trap #1682 fell into twice.
   */
  it("imports no copy and renders nothing", () => {
    expect(source).not.toMatch(/from "@\/lib\//);
    expect(source).not.toMatch(/PLEDGE_RECEIPT_COPY|renderPledge/);
  });
});

/**
 * ═══ THE UNAUTHENTICATED-BODY RULE (C1) ═══
 *
 * This function is `verify_jwt = false` because pg_cron cannot mint a JWT, so its URL is
 * reachable by anyone. `maxAttempts` drives the IRREVERSIBLE transition to terminal `failed`
 * and the SQL side's requeue deliberately never touches a terminal row — so while it was
 * read from the request body, one `POST {"maxAttempts":1}` during a Resend outage would walk
 * every claimed receipt to terminal and a real backer would silently never learn what they
 * had committed to.
 *
 * These assertions are the guard. The file is outside every typechecker, so nothing else can
 * catch a reintroduction.
 */
describe("no behaviour arrives in the request body", () => {
  /**
   * COMMENTS STRIPPED, THEN AN EXACT INVENTORY. Not a pattern search.
   *
   * Two earlier versions of this guard were both evadable by ordinary code, and each looked
   * airtight until a mutation walked past it:
   *
   *   1. `expect(source).not.toMatch(/body\.maxAttempts/)` — beaten by
   *      `(body as { maxAttempts?: number }).maxAttempts`.
   *   2. `/body[^;\n]*\b(maxAttempts|batchLimit)\b/` — beaten by an ALIAS, because the two
   *      tokens then never share a statement:
   *          const payload = body as Record<string, unknown>;
   *          const maxAttempts = payload.maxAttempts ?? settings.maxAttempts;
   *
   * The lesson is that no negative pattern can enumerate the ways to spell an indirection.
   * So this asserts a POSITIVE, CLOSED inventory instead: every line mentioning `body` and
   * every line mentioning either knob must be one of a known set. Any new line touching
   * either — alias, cast, computed key, destructure, spread — is a new set member and fails,
   * without the test having to predict its shape.
   *
   * This suite is the only defence: the file is outside `tsconfig.json` and `.eslintignore`,
   * so nothing else in the repo reads it.
   */
  const code = read(DRAINER)
    // Comments cannot smuggle behaviour, and this file's comments discuss both knobs at
    // length, so they would otherwise dominate the inventory.
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");

  const linesMentioning = (pattern: RegExp) =>
    code
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => pattern.test(line));

  /**
   * THREE, each with a purpose. The payload exists to be logged and for nothing else:
   *   1. the declaration
   *   2. the parse
   *   3. the log label
   * A fourth occurrence means the payload has grown a second job.
   */
  it("mentions `body` exactly three times, all accounted for", () => {
    expect(code.match(/\bbody\b/g)).toHaveLength(3);

    expect(linesMentioning(/\bbody\b/)).toEqual([
      "let body: DrainerPayload = {};",
      "body = (await req.json()) as DrainerPayload;",
      "`[pledge-communications-drainer] not running (${reason}), requestedBy=${body.requestedBy ?? \"unknown\"}`,",
    ]);
  });

  /** One property read on the payload, and it is a log label. */
  it("reads exactly one property off the body, and it is requestedBy", () => {
    expect(code).toContain("body.requestedBy");
    expect(code.match(/\bbody\s*(\.|\[)/g)).toHaveLength(1);
  });

  /**
   * THE CLOSED SET. Six purposes across seven lines: the two type fields, the two clamped
   * reads out of the settings row, the destructure, the claim's limit, and the exhaustion
   * comparison. Nothing here touches a request.
   */
  it("mentions maxAttempts and batchLimit only on known lines", () => {
    expect(linesMentioning(/\b(maxAttempts|batchLimit)\b/)).toEqual([
      // DrainerSettings, the shape of the app_configs row.
      "batchLimit: number;",
      "maxAttempts: number;",
      // Read from that row, clamped, and logged when the clamp bites.
      "batchLimit: clampInt(\"batchLimit\", parsed.batchLimit, DEFAULT_BATCH_LIMIT, 1, MAX_ROWS_PER_INVOCATION),",
      "maxAttempts: clampInt(\"maxAttempts\", parsed.maxAttempts, DEFAULT_MAX_ATTEMPTS, 1, MAX_ATTEMPTS_CEILING),",
      // The only place either value enters the request path.
      "const { batchLimit, maxAttempts } = settings;",
      // Their two uses.
      "{ p_limit: batchLimit },",
      "const exhausted = row.attempts >= maxAttempts;",
    ]);
  });

  it("declares only requestedBy on the payload type", () => {
    const at = code.indexOf("type DrainerPayload = {");
    const block = code.slice(at, code.indexOf("};", at));
    expect(block).toContain("requestedBy");
    expect(block).not.toContain("batchLimit");
    expect(block).not.toContain("maxAttempts");
  });

  it("takes both knobs from the settings row", () => {
    expect(code).toContain("const { batchLimit, maxAttempts } = settings;");
    expect(code).toContain(".eq(\"key\", \"pledge_communications_settings\")");
  });

  /**
   * THE GUARD'S OWN BOUNDARIES, on the three evasions that matter: the two that actually beat
   * earlier versions of this test, and one aimed at this version's weak point — a mutation
   * that rewrites a WHITELISTED line rather than adding a new one. All three must be caught,
   * or the inventory is theatre.
   */
  describe("the inventory catches every known evasion", () => {
    const bodyLines = (src: string) =>
      src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "")
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => /\bbody\b/.test(l));

    const knobLines = (src: string) =>
      src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "")
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => /\b(maxAttempts|batchLimit)\b/.test(l));

    const CURRENT_BODY = bodyLines(read(DRAINER));
    const CURRENT_KNOBS = knobLines(read(DRAINER));

    /** Evasion 1, which beat the `body.maxAttempts` version. */
    it("catches a cast", () => {
      const mutant = read(DRAINER).replace(
        "const { batchLimit, maxAttempts } = settings;",
        "const { batchLimit } = settings;\n  const maxAttempts = (body as { maxAttempts?: number }).maxAttempts ?? settings.maxAttempts;"
      );

      expect(bodyLines(mutant)).not.toEqual(CURRENT_BODY);
      expect(knobLines(mutant)).not.toEqual(CURRENT_KNOBS);
    });

    /** Evasion 2, which beat the same-statement version: the two tokens never meet. */
    it("catches an alias, where body and the knob never share a line", () => {
      const mutant = read(DRAINER).replace(
        "const { batchLimit, maxAttempts } = settings;",
        "const payload = body as Record<string, unknown>;\n" +
          "  const { batchLimit } = settings;\n" +
          "  const maxAttempts = (payload.maxAttempts as number) ?? settings.maxAttempts;"
      );

      // The alias line adds a `body` mention...
      expect(bodyLines(mutant)).not.toEqual(CURRENT_BODY);
      // ...and the read adds a knob line. Either alone would fail.
      expect(knobLines(mutant)).not.toEqual(CURRENT_KNOBS);
    });

    /**
     * Evasion 3, of my own invention, aimed at this guard's weak point: add NO new line, and
     * instead spread the payload over the settings on the existing whitelisted destructure.
     * An inventory compared as a SET of exact strings catches it; a substring or count-only
     * check would not.
     */
    it("catches a rewrite of a whitelisted line that adds no new line", () => {
      const mutant = read(DRAINER).replace(
        "const { batchLimit, maxAttempts } = settings;",
        "const { batchLimit, maxAttempts } = { ...settings, ...body };"
      );

      expect(knobLines(mutant)).not.toEqual(CURRENT_KNOBS);
      expect(bodyLines(mutant)).not.toEqual(CURRENT_BODY);
      // The line count is UNCHANGED, which is exactly why the set has to be compared.
      expect(knobLines(mutant)).toHaveLength(CURRENT_KNOBS.length);
    });
  });
});

/**
 * ═══ THE SEND-SIDE GATE (C3) ═══
 *
 * `pledge_communications_enabled` gates the app's ENQUEUE side; `pledge_communications_
 * settings.enabled` gates the SEND side. Until the function read the second one, "drainer
 * off" was not a state at all: with enqueue armed, a direct POST to the public URL would
 * claim and send whatever had been enqueued, so the two switches were one gate wearing two
 * names.
 */
describe("the drainer honours its own enabled flag", () => {
  const source = read(DRAINER);

  it("reads settings BEFORE claiming anything", () => {
    const settingsAt = source.indexOf("await readSettings(supabase)");
    const claimAt = source.indexOf("\"claim_pledge_communications\"");
    expect(settingsAt).toBeGreaterThan(-1);
    expect(claimAt).toBeGreaterThan(-1);
    expect(settingsAt).toBeLessThan(claimAt);
  });

  it("exits with a machine-readable reason when it is off", () => {
    expect(source).toContain("if (!settings) {");
    expect(source).toMatch(/data:\s*\{\s*dispatched:\s*false,\s*reason\s*\}/);
  });

  /** Exactly `true`, like every other pledging switch. */
  it("requires enabled === true rather than a truthy value", () => {
    expect(source).toContain("if (parsed?.enabled !== true) return { settings: null, reason: \"disabled\" };");
  });

  /** Fail-closed: an unreadable or malformed row is asleep, never "run with defaults". */
  it("treats an unreadable or malformed settings row as off", () => {
    expect(source).toContain("return { settings: null, reason: \"settings_unreadable\" };");
    expect(source).toContain("return { settings: null, reason: \"settings_absent\" };");
    expect(source).toContain("return { settings: null, reason: \"settings_malformed\" };");
  });
});

/**
 * ═══ THE ADDRESS HEADER (C4) ═══
 *
 * `recipient_name` is a raw `first_name last_name` join off `profiles`. A comma
 * ("Doe, Jane"), a suffix ("Ada Lovelace, Jr.") or a stray angle bracket makes a
 * `Name <addr>` header parse as MULTIPLE addresses; Resend answers 422, the row burns all
 * six attempts and goes terminal, and a real backer silently never gets their money
 * receipt while nothing looks broken. Every other sender in this repo passes a bare address.
 */
describe("the recipient header is a bare address", () => {
  const source = read(DRAINER);

  it("passes recipient_email alone", () => {
    expect(source).toContain("to: row.recipient_email,");
  });

  it("never composes a display-name header", () => {
    expect(source).not.toMatch(/<\$\{row\.recipient_email\}>/);
    expect(source).not.toMatch(/recipient_name\}\s*</);
  });

  /**
   * DOCUMENTATION, NOT A GUARD, and labelled so nobody mistakes it for one.
   *
   * The two assertions above are what actually protect the behaviour: they read the drainer's
   * source. This case reads nothing — it asserts properties of its own literals, so it would
   * still pass with the display-name composition fully restored. It exists to record WHY the
   * bare address is required, on the specific names that break, in the file a future editor
   * will open before changing it. Track A uses the same device for its distinctness guard
   * ("the two vectors are distinct, so neither is passing by coincidence").
   */
  it.each(["Doe, Jane", "Ada Lovelace, Jr.", "Weird <name>", "Quote \"Name\""])(
    "documents that a name like %p carries a header-breaking character",
    (name) => {
      // A comma or an angle bracket outside the address is what makes an address list parse
      // as MORE THAN ONE address: Resend answers 422, the row burns every attempt, and the
      // backer silently never receives their receipt.
      expect(/[,<>"]/.test(name)).toBe(true);
    }
  );
});

describe("the drainer is registered for deploy", () => {
  const config = read("supabase/config.toml");

  /**
   * NOT BOOKKEEPING: a function missing from `config.toml` deploys with the platform default
   * (`verify_jwt = true`), and its pg_net caller 401s.
   */
  it("is declared in config.toml", () => {
    expect(config).toContain("[functions.pledge-communications-drainer]");
  });

  it("is enabled with verify_jwt off, because pg_cron cannot mint a JWT", () => {
    const at = config.indexOf("[functions.pledge-communications-drainer]");
    const section = config.slice(at, at + 600);
    expect(section).toMatch(/enabled\s*=\s*true/);
    expect(section).toMatch(/verify_jwt\s*=\s*false/);
    expect(section).toContain("./functions/pledge-communications-drainer/index.ts");
  });

  it("has its own import map, which is how Deno resolves the Resend client", () => {
    const denoJson = JSON.parse(read("supabase/functions/pledge-communications-drainer/deno.json"));
    expect(denoJson.imports.resend).toMatch(/^npm:resend@/);
  });
});

/**
 * ═══ Q1: TRACK A'S GOLDEN VECTORS, ASSERTED FROM THIS SIDE ═══
 *
 * `content_hash` is computed twice in this codebase — once in SQL, once in TypeScript — and
 * nothing structural forces the two to agree. A golden vector is the only thing that does,
 * and it has to be asserted from BOTH sides or it only proves one of them is self-consistent.
 * Track A's `supabase/tests/database/pledging/pledge_communications_hash.test.sql` holds the
 * SQL half; these are the same two vectors and the same two digests.
 *
 * THE LITERALS ARE COPIED, NOT DERIVED. No row is read, nothing is re-serialized, and the
 * expected hex is typed out. A test that rebuilt the preimage from a stored row would be
 * testing whatever the database happened to produce; the literal is the contract.
 */
describe("content_hash agrees with Track A's SQL golden vectors (Q1)", () => {
  /** Vector 1 — fully populated. Note `body_text` precedes `body_html` in the preimage. */
  it("vector 1 (fully populated) matches the SQL digest", () => {
    expect(
      computeCommunicationContentHash({
        kind: "pledge_affirmed",
        templateKey: "pledge_affirmed",
        templateVersion: "v1",
        recipientEmail: "alice@test.dlogos",
        subject: "Your pledge is recorded",
        bodyText: "Fixture body.",
        bodyHtml: "<p>Fixture body.</p>",
        // Authored out of sorted order on purpose: the SORTED serialization is what is
        // hashed, so this also pins `canonicalJson` against the SQL side's jsonb ordering.
        renderSnapshot: { total_cents: 5000, earmark_cents: 4750, fee_cents: 250 },
        consentId: "00000000-0000-4000-8000-0000000004c1",
      })
    ).toBe("e24e8a1f29f286fd11fc405bf2878cfe1f84becf8140a90dbd9863d2b413364d");
  });

  /**
   * Vector 2 — the null rule, and the half most likely to diverge.
   *
   * A NULL email and a NULL consent each contribute "", never "null" and never nothing. Note
   * what that makes the preimage END with: joining nine fields where the ninth is empty
   * leaves a REAL TRAILING NEWLINE, because the separator before the empty field is still
   * there. "No trailing newline" means none is appended AFTER the ninth field, not that an
   * empty ninth field disappears. An implementation that trimmed the result, or skipped
   * empty fields instead of joining them, produces a different digest and fails here.
   */
  it("vector 2 (NULL email and consent) matches the SQL digest", () => {
    expect(
      computeCommunicationContentHash({
        kind: "pledge_revoked",
        templateKey: "pledge_revoked",
        templateVersion: "v1",
        recipientEmail: null,
        subject: "Your pledge is revoked",
        bodyText: "b",
        bodyHtml: "<p>b</p>",
        renderSnapshot: {},
        consentId: null,
      })
    ).toBe("551dbfae706cb296f49d8241e559ef8f705cee36ce1fbf55afde1ff35377cee1");
  });

  it("the two vectors are distinct, so neither passes by coincidence", () => {
    expect("e24e8a1f29f286fd11fc405bf2878cfe1f84becf8140a90dbd9863d2b413364d").not.toBe(
      "551dbfae706cb296f49d8241e559ef8f705cee36ce1fbf55afde1ff35377cee1"
    );
  });

  /**
   * A NARROWER CLAIM THAN IT FIRST APPEARS, so read the label.
   *
   * This asserts only that `null` and `""` are the SAME input by contract. It does NOT pin the
   * trailing-newline property: a mutation that trimmed both sides of the join would keep the
   * two equal and pass here, and would be caught by VECTOR 2's digest above, which is where
   * that property actually lives. Kept because null-vs-empty is the substitution most likely
   * to be "simplified" by a later reader, and a digest failure alone would not say which of
   * the nine fields moved.
   */
  it("treats a null and an empty trailing field as the same input", () => {
    const withEmptyTail = computeCommunicationContentHash({
      kind: "k",
      templateKey: "t",
      templateVersion: "v",
      recipientEmail: "e",
      subject: "s",
      bodyText: "bt",
      bodyHtml: "bh",
      renderSnapshot: {},
      consentId: null,
    });
    const withLiteralEmptyString = computeCommunicationContentHash({
      kind: "k",
      templateKey: "t",
      templateVersion: "v",
      recipientEmail: "e",
      subject: "s",
      bodyText: "bt",
      bodyHtml: "bh",
      renderSnapshot: {},
      consentId: "",
    });

    // null and "" are the same input by contract, and both keep the ninth separator.
    expect(withEmptyTail).toBe(withLiteralEmptyString);
  });
});

/**
 * ═══ Q2: THE BACKOFF, WHICH ALSO EXISTS TWICE ═══
 *
 * SQL computes it in `drain_pledge_communications`' stuck-row recovery; TypeScript computes
 * it in the drainer Edge Function's failure path. Same formula, two implementations, so the
 * same golden-vector treatment as the hash.
 *
 * The table below is Track A's eleven pgTAP rows verbatim. The Edge Function is invisible to
 * every typechecker and test runner in this repo, so its arithmetic is mirrored here and the
 * mirror is asserted to BE the function's source — otherwise this would pin a copy that has
 * quietly stopped resembling the original.
 */
describe("the backoff agrees with Track A's SQL table (Q2)", () => {
  const BACKOFF_CAP_MINUTES = 360;

  /** The mirror. Asserted against the drainer's own source below. */
  const backoffMinutes = (attempts: number) =>
    Math.min(Math.pow(2, Math.min(attempts, 16)), BACKOFF_CAP_MINUTES);

  it.each([
    [0, 1],
    [1, 2],
    [2, 4],
    [3, 8],
    [4, 16],
    [5, 32],
    [6, 64],
    [7, 128],
    [8, 256],
    // 2^9 = 512, over the six-hour cap.
    [9, 360],
    // Far past both caps, and still finite rather than an overflow.
    [20, 360],
  ])("attempts=%i waits %i minute(s)", (attempts, expected) => {
    expect(backoffMinutes(attempts)).toBe(expected);
  });

  /**
   * The mirror is only worth something if it is the same expression. Compared as source
   * text, because the function itself cannot be imported: `supabase/` is outside the Next
   * tsconfig, and Deno's `Deno.env` would not resolve under jest.
   */
  it("is the same expression the drainer actually runs", () => {
    const source = read(DRAINER);
    expect(source).toContain(
      "return Math.min(Math.pow(2, Math.min(attempts, 16)), BACKOFF_CAP_MINUTES);"
    );
    expect(source).toContain("const BACKOFF_CAP_MINUTES = 360;");
  });
});

/**
 * ═══ THE CLAMPS, PINNED BY VALUE ═══
 *
 * `BACKOFF_CAP_MINUTES` is pinned by value above because SQL carries the same 360 and a
 * golden table proves they agree. These two have NO SQL counterpart: the SQL side floors both
 * knobs (`GREATEST(COALESCE(..., 6), 1)`) and caps neither, so their values are ours alone and
 * nothing outside this file would notice them changing.
 *
 * That asymmetry is the reason to pin them. A settings row above the ceiling makes the two
 * halves disagree about when a row is exhausted — this side retires it at 20 while the SQL
 * reaper waits for 50 — so the number is a real behavioural boundary, not a tidy default. The
 * clamp logs when it bites, and that log line is pinned too, because a silent clamp would
 * surface only as a receipt that died earlier than the operator asked for.
 */
describe("the settings clamps are ours alone, so their values are pinned", () => {
  const source = read(DRAINER);

  it("caps a batch at 50 rows per invocation", () => {
    expect(source).toContain("const MAX_ROWS_PER_INVOCATION = 50;");
  });

  it("caps maxAttempts at 20", () => {
    expect(source).toContain("const MAX_ATTEMPTS_CEILING = 20;");
  });

  it("keeps the defaults the settings row is seeded with", () => {
    expect(source).toContain("const DEFAULT_BATCH_LIMIT = 20;");
    expect(source).toContain("const DEFAULT_MAX_ATTEMPTS = 6;");
  });

  /** The divergence has to be discoverable from the function's own output. */
  it("logs when a clamp bites, naming the configured and the used value", () => {
    expect(source).toMatch(/if \(clamped !== truncated\) \{/);
    expect(source).toContain("configured=${truncated} used=${clamped}");
    expect(source).toMatch(/console\.warn\(/);
  });

  /** And records, at the constant, that SQL does not share the ceiling. */
  it("records the SQL asymmetry at the constant", () => {
    const at = source.indexOf("const MAX_ATTEMPTS_CEILING");
    const docblock = source.slice(Math.max(0, at - 1400), at);
    expect(docblock).toMatch(/only FLOORS it|floors but does not cap|no upper bound/i);
  });
});

describe("the settings and switch rows ship disabled", () => {
  const sql = read("supabase/migrations/20260812100302_pledge_communications_drainer.sql");

  it("seeds the enqueue switch false", () => {
    expect(sql).toMatch(/\('pledge_communications_enabled',\s*'false'\)/);
  });

  it("seeds the drainer settings with enabled false", () => {
    expect(sql).toMatch(/"enabled":\s*false/);
  });
});
