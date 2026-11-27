import type { NextApiRequest, NextApiResponse } from "next";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { AdminMilestoneConfigSchema } from "@/schemas/adminHub";
import { MILESTONE_RULES, type MilestoneEntityKind, type MilestoneRuleKey } from "@/constants/milestone_registry";
import type {
  AdminMilestoneConfig,
  AdminMilestonePost,
  AdminMilestonePostStatus,
} from "@/components/admin/milestones/types";
import type { ApiResponse } from "@/types/api";

/**
 * GET  /api/v2/admin/milestones/config  → the two switches + the global post log
 * PUT  /api/v2/admin/milestones/config  → { testMode?, xPostingEnabled? }
 *
 * The GLOBAL settings tab's state of the world. The post log lives here rather
 * than behind a fourth route because it is evidence about these switches: what
 * actually went out under them, across every page, newest first.
 *
 * THE ONE THING THIS ROUTE MUST NOT DO is write `x_posting_enabled` with a plain
 * `.update()`. Turning posting on has to write the pending backlog off as
 * history in the SAME transaction, or a day of milestones detected while the
 * system was dark posts the moment the switch flips. Two PostgREST calls are two
 * transactions with the dispatcher free to wake in between, so the flip goes
 * through `flip_x_posting` — one round trip, one transaction, both writes.
 *
 * `test_mode` is an ordinary setting and takes the ordinary path.
 *
 * `milestone_tweet_config.enabled` IS NOT EXPOSED. Nothing reads that column any
 * more — the detectors, the dispatcher and the poster gate on
 * `x_posting_enabled` + `test_mode`, and its one historical reader lost its
 * trigger in Task 2 — so a switch over it would move a setting that governs
 * nothing while claiming to stop detection. The column stays for history; see
 * docs/tech-debt.md.
 */

/** Newest-first depth. Deep enough to see a night's posting and its shape. */
const POST_LOG_LIMIT = 50;

/** PostgREST rejects whitespace inside a select (g141), so this is authored compact. */
const POST_SELECT =
  "id,rule_key,entity_type,content,status,is_test,source,tweet_id,created_at,podcasts(name),profiles(first_name,last_name,username)";

/** The five statuses `milestone_posts` CHECKs. An unknown one degrades to the reading that makes an admin look. */
const POST_STATUS: Record<string, AdminMilestonePostStatus> = {
  posting: "posting",
  sent: "sent",
  failed: "failed",
  ambiguous: "ambiguous",
  test_mode: "test_mode",
};

interface Embedded {
  id: string;
  rule_key: string | null;
  entity_type: string;
  content: string;
  status: string;
  is_test: boolean;
  source: string;
  tweet_id: string | null;
  created_at: string;
  podcasts: { name: string | null } | null;
  profiles: { first_name: string | null; last_name: string | null; username: string | null } | null;
}

function personName(p: Embedded["profiles"]): string {
  if (!p) return "";
  // profiles has no `name` column (g140/g131); a display name is composed.
  return [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || p.username || "";
}

function toPost(row: Embedded): AdminMilestonePost {
  const ruleKey = (row.rule_key as MilestoneRuleKey | null) ?? null;
  const kind = (row.entity_type as MilestoneEntityKind) ?? "podcast";
  const show = row.podcasts?.name ?? "";
  const person = personName(row.profiles);
  const entityName =
    kind === "nomination" ? [person, show].filter(Boolean).join(" on ") : kind === "podcast" ? show : person;
  const status = POST_STATUS[row.status];
  if (!status) console.error(`[admin/milestones/config] unknown milestone_posts.status ${JSON.stringify(row.status)}`);
  return {
    id: row.id,
    ruleKey,
    ruleLabel: ruleKey ? MILESTONE_RULES.find((r) => r.key === ruleKey)?.label ?? null : null,
    // A row whose refs no longer resolve renders blank rather than as a guess:
    // the content is still the record of what went out.
    entityName,
    entityKind: kind,
    content: row.content,
    status: status ?? "failed",
    isTest: row.is_test,
    source: row.source === "manual" ? "manual" : "auto",
    // Rebuilt from the id rather than stored: the account handle can change and
    // a stored URL would rot.
    tweetUrl: row.tweet_id ? `https://x.com/i/web/status/${row.tweet_id}` : null,
    postedAt: row.created_at,
  };
}

interface ConfigRow {
  id: string;
  test_mode: boolean | null;
  x_posting_enabled: boolean | null;
}

/**
 * An absent row is read as DARK AND IN TEST MODE. Nothing is configured, so the
 * safe reading is a rehearsal rather than telling an admin the live wire is
 * armed — the same default `/api/v2/admin/hub/milestones` uses.
 */
function toConfig(row: ConfigRow | null): AdminMilestoneConfig {
  return {
    testMode: row?.test_mode !== false,
    xPostingEnabled: row?.x_posting_enabled === true,
  };
}

async function readConfigRow(client: { from: (t: string) => never }): Promise<{ row: ConfigRow | null; error: unknown }> {
  const q = client.from("milestone_tweet_config") as unknown as {
    select: (c: string) => { order: (c: string, o: unknown) => { limit: (n: number) => { maybeSingle: () => Promise<{ data: unknown; error: unknown }> } } };
  };
  const { data, error } = await q.select("id,test_mode,x_posting_enabled").order("created_at", { ascending: true }).limit(1).maybeSingle();
  return { row: (data as ConfigRow | null) ?? null, error };
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, {
    allowedMethods: ["GET", "PUT"],
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!gate) return;

  const client = gate.serviceClient as unknown as {
    from: (t: string) => never;
    rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
  };

  if (req.method === "GET") {
    try {
      const [config, posts] = await Promise.all([
        readConfigRow(client),
        (client.from("milestone_posts") as unknown as {
          select: (c: string) => { order: (c: string, o: unknown) => { limit: (n: number) => Promise<{ data: unknown; error: unknown }> } };
        })
          .select(POST_SELECT)
          .order("created_at", { ascending: false })
          .limit(POST_LOG_LIMIT),
      ]);
      if (config.error || posts.error) {
        console.error("[admin/milestones/config] read failed:", config.error ?? posts.error);
        return res.status(500).json(errorResponse("read_failed", "Could not load the milestone settings."));
      }
      return res.status(200).json(
        successResponse({
          config: toConfig(config.row),
          posts: ((posts.data ?? []) as Embedded[]).map(toPost),
        }),
      );
    } catch (error) {
      console.error("[admin/milestones/config] GET error:", error);
      return res.status(500).json(errorResponse("read_failed", "Could not load the milestone settings."));
    }
  }

  const parsed = AdminMilestoneConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json(errorResponse("invalid_body", "Those settings could not be read. Reload and try again."));
  }
  const { testMode, xPostingEnabled } = parsed.data;

  try {
    const first = await readConfigRow(client);
    let row = first.row;
    if (first.error) {
      console.error("[admin/milestones/config] read failed:", first.error);
      return res.status(500).json(errorResponse("save_failed", "That did not save. Try again."));
    }

    // THE FLIP GOES FIRST, and the ordering is the point: it is the write that
    // can fail consequentially, and it takes the backlog with it. Writing test
    // mode first and then failing the flip would leave posting off but the
    // rehearsal switch already moved — a half-applied save the admin was told
    // nothing about. Flip first and a failure leaves everything as it was.
    let baselined = 0;
    if (xPostingEnabled !== undefined) {
      const { data, error: rpcError } = await client.rpc("flip_x_posting", { p_enabled: xPostingEnabled });
      if (rpcError) {
        console.error("[admin/milestones/config] flip failed:", rpcError);
        return res
          .status(500)
          .json(errorResponse("save_failed", "The posting switch did not move, and nothing else was changed. Try again."));
      }
      baselined = Number((data as { baselined?: number } | null)?.baselined ?? 0);

      // `flip_x_posting` SEEDS the singleton when it is missing, so a row that was
      // absent one statement ago exists now. Without this re-read a save carrying
      // BOTH fields against an unseeded database flips posting and then answers
      // "the settings row is missing" about a row this very request created — a
      // half-applied save reported as a total failure. Only on the miss, so the
      // ordinary path still costs one read.
      if (!row) {
        const seeded = await readConfigRow(client);
        if (seeded.error) {
          console.error("[admin/milestones/config] re-read after flip failed:", seeded.error);
          return res
            .status(500)
            .json(errorResponse("save_failed", "Posting was switched, but the rest did not save. Reload and check the settings."));
        }
        row = seeded.row;
      }
    }

    // Still no row means test mode was sent WITHOUT the flip, so nothing seeded
    // one — and an admin toggling test mode on a DB with no config row is a state
    // worth reporting rather than silently inventing a row for.
    if (testMode !== undefined) {
      if (!row) {
        return res.status(500).json(errorResponse("no_config_row", "The milestone settings row is missing. Ask an engineer to seed it."));
      }
      const { error: writeError } = await (client.from("milestone_tweet_config") as unknown as {
        update: (v: Record<string, boolean>) => { eq: (c: string, v: string) => Promise<{ error: unknown }> };
      })
        .update({ test_mode: testMode })
        .eq("id", row.id);
      if (writeError) {
        console.error("[admin/milestones/config] write failed:", writeError);
        return res.status(500).json(errorResponse("save_failed", "That did not save. Try again."));
      }
    }

    const next: AdminMilestoneConfig = {
      testMode: testMode ?? toConfig(row).testMode,
      xPostingEnabled: xPostingEnabled ?? toConfig(row).xPostingEnabled,
    };

    // TWO FACTS ARE SAID OUT LOUD, and both are things an admin would otherwise
    // discover by waiting for a tweet that is never coming.
    //
    //  · The backlog count: those milestones are now history and will never post.
    //  · Test mode, when it survives this save. Arming posting with the rehearsal
    //    switch still on reads as going live and is not — the poster writes a
    //    `test_mode` row and sends nothing, and the post log then fills with rows
    //    that look posted. Only when this save armed posting, because that is the
    //    moment the two switches can disagree without anyone noticing.
    const parts: string[] = [];
    if (xPostingEnabled === true) {
      parts.push("Posting is on.");
      if (baselined > 0) {
        parts.push(
          `${baselined} queued milestone${baselined === 1 ? " was" : "s were"} recorded as history and will not post.`,
        );
      }
      if (next.testMode) parts.push("Test mode is on, so nothing goes to X yet.");
    }
    const message = parts.length > 0 ? parts.join(" ") : "Saved.";
    return res.status(200).json(successResponse({ config: next, baselined }, message));
  } catch (error) {
    console.error("[admin/milestones/config] PUT error:", error);
    return res.status(500).json(errorResponse("save_failed", "That did not save. Try again."));
  }
}
