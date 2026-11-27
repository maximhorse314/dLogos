// constants/effect_registry.ts
//
// THE SIDE-EFFECT REGISTRY: every side effect an action sets off in ops-runner, by key, with its
// payload schema. A shared contract file (the app's `services/opsRunner` `submitEffect` and
// ops-runner's `side-effect` job both read it), so it imports only zod. Payloads carry ids only:
// a person by profile id, never an X handle; the handler loads the rest from the database.
// Design: docs/features/ops-runner/architecture.md, "Side effects".

import { z } from "zod";

const uuid = z.string().uuid();

/** Where a recorded vote came from: the Slack message and the batch summary name it. */
export const VOTE_EFFECT_SOURCES = ["fan", "catalyst", "campaign", "import", "admin"] as const;
export type VoteEffectSource = (typeof VOTE_EFFECT_SOURCES)[number];

/** The most signatures one `vote.recorded` carries (a CSV import is one effect). */
export const MAX_EFFECT_SIGNATURES = 5000;

export const EFFECTS = {
  /** New signatures (first votes only): the Slack notice and the in-app notifications. */
  "vote.recorded": z
    .object({
      signatureIds: z.array(uuid).min(1).max(MAX_EFFECT_SIGNATURES),
      source: z.enum(VOTE_EFFECT_SOURCES),
    })
    .strict(),
  /** A profile took an X handle: read its X profile (followers, node type, empty fields). */
  "profile.xHandleSet": z.object({ profileId: uuid }).strict(),
} as const;

export type EffectKey = keyof typeof EFFECTS;
export type EffectPayload<K extends EffectKey> = z.infer<(typeof EFFECTS)[K]>;
export type Effect = { [K in EffectKey]: { key: K; payload: EffectPayload<K> } }[EffectKey];

export const EFFECT_KEYS = Object.keys(EFFECTS) as EffectKey[];

const isEffectKey = (key: unknown): key is EffectKey => typeof key === "string" && Object.prototype.hasOwnProperty.call(EFFECTS, key);

/** A key and payload from the wire, checked against the registry. */
export function parseEffect(key: unknown, payload: unknown): { ok: true; effect: Effect } | { ok: false; error: string } {
  if (!isEffectKey(key)) return { ok: false, error: `unknown effect: ${String(key)}` };
  const parsed = EFFECTS[key].safeParse(payload);
  if (!parsed.success) return { ok: false, error: `invalid ${key} payload: ${parsed.error.issues.map((i) => `${i.path.join(".") || "payload"} ${i.message}`).join("; ")}` };
  return { ok: true, effect: { key, payload: parsed.data } as Effect };
}
