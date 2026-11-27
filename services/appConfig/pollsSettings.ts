import { z } from "zod";
import type { Db } from "@/db/client";
import { POLL_ARCHETYPES } from "@/constants/pollArchetypes";
import { configJson, readConfigValues } from "./config";

/**
 * Poll generation settings — ONE `app_configs` row holding validated JSON,
 * rather than nineteen key/value rows nobody can edit or validate together.
 *
 * Read semantics deliberately INVERT `getSeedingGuardrails`: that one fails safe
 * by assuming production-and-enabled, because a config read failure must never
 * block an admin's own seed. This writes PUBLIC CONTENT on a schedule with no
 * human in the loop, so an unreadable or malformed config resolves to
 * `enabled: false` — the generator stays asleep rather than running on defaults
 * nobody chose.
 */

export const POLLS_SETTINGS_KEY = "polls_generation_settings";

export const PollsSettingsSchema = z.object({
  /** Master switch. Nothing generates while this is false. */
  enabled: z.boolean().default(false),
  /** Generated polls go live immediately. Off holds them in `draft`. */
  autoPublish: z.boolean().default(true),
  /** Hold a poll in `draft` until every entity-shaped option resolves. */
  requireLinkedOptions: z.boolean().default(false),
  /** Cadence, checked inside the scheduler so changing it needs no migration. */
  runsPerDay: z.number().int().min(1).max(24).default(1),
  hourUtc: z.number().int().min(0).max(23).default(13),
  pollsPerRun: z.number().int().min(1).max(20).default(3),
  /** Generation stops once this many polls are open. */
  maxOpen: z.number().int().min(1).max(500).default(24),
  maxOpenPerShow: z.number().int().min(1).max(50).default(3),
  /** Relative weights, normalised at use. */
  subjectMix: z
    .object({
      nomination: z.number().min(0).default(0.5),
      speaker: z.number().min(0).default(0.3),
      podcast: z.number().min(0).default(0.2),
    })
    .default({ nomination: 0.5, speaker: 0.3, podcast: 0.2 }),
  /** @deprecated An allow-list cannot speak for a shape added later. Parsed so
   *  old configs still load; `resolveEnabledArchetypes` ignores it. */
  archetypes: z.array(z.string()).default(POLL_ARCHETYPES.filter((a) => a.enabledByDefault).map((a) => a.key)),
  /** Shapes the admin has turned off. Everything else in the registry is on. */
  disabledArchetypes: z.array(z.string()).default([]),
  /** How far back subject momentum counts. */
  candidateWindowDays: z.number().int().min(1).max(120).default(14),
  /** Do not poll a dead nomination. */
  minSubjectVotes: z.number().int().min(0).max(10_000).default(10),
  /** How recent the grounded news must be. */
  freshnessDays: z.number().int().min(1).max(90).default(7),
  /** Off is a deliberate, visible choice: it lets a poll ship with no sources. */
  requireEvidence: z.boolean().default(true),
  provider: z.string().default("gemini"),
  model: z.string().default(""),
  temperature: z.number().min(0).max(2).default(0.7),
  optionCountMin: z.number().int().min(2).max(4).default(2),
  optionCountMax: z.number().int().min(2).max(4).default(4),
  /** Retire polls nobody voted in. 0 disables. */
  autoArchiveAfterDays: z.number().int().min(0).max(365).default(30),
  /** Fixtures instead of a real model call. Zero spend. */
  debugMode: z.boolean().default(true),
  /** Post each batch here for review. Empty disables. */
  slackChannelId: z.string().default(""),
});

export type PollsSettings = z.infer<typeof PollsSettingsSchema>;

/** Every default, for a fresh environment and for the admin form's reset. */
export const DEFAULT_POLLS_SETTINGS: PollsSettings = PollsSettingsSchema.parse({});

/** Generation asleep — what an unreadable or malformed config resolves to. */
const DISABLED: PollsSettings = { ...DEFAULT_POLLS_SETTINGS, enabled: false };

export function parsePollsSettings(raw: unknown): PollsSettings {
  const source = configJson(raw);
  if (source == null) return DISABLED;
  const parsed = PollsSettingsSchema.safeParse(source);
  if (!parsed.success) return DISABLED;
  // A max below the min would let the model pick an option count nothing accepts.
  if (parsed.data.optionCountMax < parsed.data.optionCountMin) {
    return { ...parsed.data, optionCountMax: parsed.data.optionCountMin };
  }
  return parsed.data;
}

/**
 * A variant of the config reader. Fails safe by design (the header): an unreadable row, like a
 * missing or malformed one, is generation asleep, so a driver error answers DISABLED rather than
 * throwing into the scheduler.
 */
export async function getPollsSettings(db: Db): Promise<PollsSettings> {
  try {
    const values = await readConfigValues(db, [POLLS_SETTINGS_KEY]);
    return parsePollsSettings(values[POLLS_SETTINGS_KEY] ?? null);
  } catch {
    return DISABLED;
  }
}

/**
 * Is a run due this hour? Kept here rather than in the cron expression so the
 * cadence is an admin setting and not a migration.
 */
export function isRunDue(settings: PollsSettings, utcHour: number): boolean {
  if (!settings.enabled) return false;
  if (settings.runsPerDay <= 1) return utcHour === settings.hourUtc;
  const every = Math.floor(24 / settings.runsPerDay);
  return (((utcHour - settings.hourUtc) % every) + every) % every === 0;
}
