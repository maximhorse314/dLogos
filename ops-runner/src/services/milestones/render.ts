import { config } from "../../config";
import { DEFAULT_MILESTONE_TEMPLATES, MILESTONE_RULES, hydrateMilestoneVariables, resolveMilestoneTemplate, type MilestoneEntityKind, type MilestoneRuleKey } from "@/constants/milestone_registry";
import { profileDisplayName } from "./load";
import type {
  MilestoneEntityRef,
  MilestoneEventRow,
  MilestoneRuleRow,
  MilestoneStore,
  PodcastRow,
  ProfileRow,
} from "./types";
import { errorMessage } from "../../errorMessage";

/**
 * X's own limit. `milestone_templates.template` is checked 1..2000 and
 * `milestone_posts.content` is not checked at all, so a template that fits can
 * still render a post X refuses once a long show name, a top-3 list and a URL are
 * substituted in. Enforced HERE, before anything is written or sent: a milestone
 * posted with its figure cut off is worse than one that did not post.
 */
export const MAX_POST_LENGTH = 280;

/**
 * Everything that goes wrong before a request could be issued. The poster treats
 * it as retryable precisely because nothing left the process.
 */
export class MilestoneRenderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MilestoneRenderError";
  }
}

export interface RenderedMilestonePost {
  content: string;
  ruleKey: MilestoneRuleKey;
  /** The EVENT's own typing, which is what the milestone_posts CHECK mirrors. */
  entityType: MilestoneEntityKind;
  podcastId: string | null;
  profileId: string | null;
}

export interface RenderOptions {
  appBaseUrl?: string;
  /** The board recomputed at post time, in rank order. Only podcast.leaderboard uses it. */
  top3?: string[];
}

/** Figure tokens fed from the event's threshold. A null threshold would print "0". */
const FIGURE_TOKENS = new Set(["vote_count", "pledged_total", "shows_count", "nominations_count"]);

/**
 * The identity a mute or a template override is keyed on: the RULE's entity kind
 * plus the EVENT's ids. Never `event.entity_type` — `podcast.new_nomination` is a
 * podcast rule whose event is written pair-typed (entity_type = 'nomination',
 * both ids set) so the post can name the guest, and a podcast-page mute must
 * still catch it.
 */
export function overrideRefFor(rule: MilestoneRuleRow, event: MilestoneEventRow): MilestoneEntityRef {
  return {
    kind: rule.entity_type,
    podcastId: rule.entity_type === "speaker" ? null : event.podcast_id,
    profileId: rule.entity_type === "podcast" ? null : event.profile_id,
  };
}

/** The most specific page the event identifies: a pair links to the nomination. */
function hrefFor(base: string, podcast: PodcastRow | null, profile: ProfileRow | null): string {
  const root = base.replace(/\/$/, "");
  if (podcast && profile) {
    const guest = profile.slug ?? profile.x_handle?.replace(/^@/, "") ?? "";
    if (!podcast.slug || !guest) {
      throw new MilestoneRenderError("nomination link needs both a podcast slug and a guest slug");
    }
    return `${root}/podcasts/${podcast.slug}/guests/${guest}`;
  }
  if (podcast) {
    if (!podcast.slug) throw new MilestoneRenderError(`podcast ${podcast.id} has no slug`);
    return `${root}/podcasts/${podcast.slug}`;
  }
  if (profile) {
    const key = profile.slug ?? profile.x_handle?.replace(/^@/, "");
    if (!key) throw new MilestoneRenderError(`profile ${profile.id} has no slug or handle`);
    return `${root}/profiles/${encodeURIComponent(key.toLowerCase())}`;
  }
  throw new MilestoneRenderError("event names no entity to link to");
}

/** "1. A, 2. B, 3. C" — the shape the hub's own preview uses. */
export function formatTopThree(names: string[]): string {
  return names.map((name, i) => `${i + 1}. ${name}`).join(", ");
}

async function resolveTemplate(
  ruleKey: MilestoneRuleKey,
  ref: MilestoneEntityRef,
  store: MilestoneStore,
): Promise<{ template: string; muted: boolean }> {
  const override = await store.getOverride(ruleKey, ref);
  if (override?.muted) return { template: "", muted: true };
  if (override?.template_override?.trim()) {
    return { template: override.template_override, muted: false };
  }
  const row = await store.getDefaultTemplate(ruleKey);
  if (row && !row.enabled) {
    // An admin disabling the default is a decision. Falling back to the registry
    // would post the very text they turned off.
    throw new MilestoneRenderError(`default template for ${ruleKey} is disabled`);
  }
  const template = row?.template?.trim() || DEFAULT_MILESTONE_TEMPLATES[ruleKey];
  if (!template) throw new MilestoneRenderError(`no template for ${ruleKey}`);
  return { template, muted: false };
}

/**
 * Composes the post exactly as the hub previews it: the same registry, the same
 * hydrate call, the same resolver. The one difference is deliberate — the poster
 * never passes `allowEmpty`, so a variable with nothing behind it fails the event
 * instead of silently posting a sentence with a hole in it.
 */
export async function renderEventPost(
  event: MilestoneEventRow,
  rule: MilestoneRuleRow,
  store: MilestoneStore,
  opts: RenderOptions = {},
): Promise<RenderedMilestonePost> {
  const registryRule = MILESTONE_RULES.find((r) => r.key === event.rule_key);
  if (!registryRule) throw new MilestoneRenderError(`unknown milestone rule: ${event.rule_key}`);

  const ref = overrideRefFor(rule, event);
  const { template, muted } = await resolveTemplate(event.rule_key, ref, store);
  if (muted) throw new MilestoneRenderError(`${event.rule_key} is muted for this entity`);

  const podcast = event.podcast_id ? await store.getPodcast(event.podcast_id) : null;
  if (event.podcast_id && !podcast) {
    throw new MilestoneRenderError(`podcast ${event.podcast_id} no longer exists`);
  }
  const profile = event.profile_id ? await store.getProfile(event.profile_id) : null;
  if (event.profile_id && !profile) {
    throw new MilestoneRenderError(`profile ${event.profile_id} no longer exists`);
  }

  const needsFigure = registryRule.variables.some((v) => FIGURE_TOKENS.has(v));
  if (needsFigure && event.threshold === null) {
    // The threshold IS the milestone. metric_value is the truth at detection time
    // and is kept for the hub, never rendered.
    throw new MilestoneRenderError(`${event.rule_key} event ${event.id} has no threshold to render`);
  }

  const speakerName = profile ? profileDisplayName(profile) : undefined;
  const podcastName = podcast?.name;
  const entityName = speakerName || podcastName || "";
  const href = hrefFor(opts.appBaseUrl ?? config.appBaseUrl, podcast, profile);

  let variables: Record<string, string>;
  try {
    variables = hydrateMilestoneVariables(event.rule_key, {
      entityName,
      podcastName,
      speakerName,
      speakerHandle: profile?.x_handle ?? null,
      href,
      value: event.threshold ?? 0,
      extras: opts.top3?.length ? { top3: formatTopThree(opts.top3) } : undefined,
    });
  } catch (err) {
    throw new MilestoneRenderError(errorMessage(err));
  }

  const content = resolveMilestoneTemplate(template, variables).trim();
  if (!content) throw new MilestoneRenderError(`${event.rule_key} rendered to an empty post`);
  if (content.length > MAX_POST_LENGTH) {
    throw new MilestoneRenderError(
      `rendered post is ${content.length} characters, over the ${MAX_POST_LENGTH} limit`,
    );
  }

  return {
    content,
    ruleKey: event.rule_key,
    entityType: event.entity_type,
    podcastId: event.podcast_id,
    profileId: event.profile_id,
  };
}
