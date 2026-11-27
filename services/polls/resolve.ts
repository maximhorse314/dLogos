import type { Poll, PollEntityRef, PollOption, PollSubject } from "./types";
import { imageUrlOr } from "@/lib/images/renderable";

/**
 * Row → API shape. Pure, so the four-way subject join has exactly one reading
 * and it is unit-testable without a database.
 *
 * The select in `queries.ts` embeds each subject FK under a named alias; only
 * the one that is set comes back non-null, which is guaranteed by the table's
 * `num_nonnulls(...) = 1` CHECK.
 */

export interface RawEntity {
  id?: string | null;
  /** podcasts carry `name`; profiles do NOT — they carry the three below. */
  name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  username?: string | null;
  slug?: string | null;
  image_url?: string | null;
}

/**
 * The display name for a row that might be a podcast (has `name`) or a profile
 * (has first_name / last_name / username). `profiles.name` does not exist — a
 * select naming it fails at runtime with 42703, which no typecheck can catch.
 */
export function entityDisplayName(e: RawEntity | null | undefined): string {
  if (!e) return "";
  if (e.name) return e.name;
  const full = [e.first_name, e.last_name].filter(Boolean).join(" ").trim();
  return full || e.username || "";
}

interface RawNomination {
  id?: string | null;
  podcast_id?: string | null;
  nominee_profile_id?: string | null;
  nominee?: RawEntity | null;
  podcast?: RawEntity | null;
}

export interface RawPollRow {
  id: string;
  slug: string;
  kind: string;
  archetype: string;
  question: string;
  stake: string;
  categories: string[] | null;
  status: string;
  source: string;
  subject_type: string;
  votes_count: number | null;
  opened_at: string | null;
  decided_at: string | null;
  outcome: string | null;
  evidence?: unknown;
  needs_link?: boolean | null;
  created_at: string;
  nomination?: RawNomination | null;
  speaker?: RawEntity | null;
  podcast?: RawEntity | null;
  options?: RawOptionRow[] | null;
}

export interface RawOptionRow {
  id: string;
  position: number;
  label: string;
  votes_count: number | null;
  is_winner: boolean | null;
  option_podcast_id?: string | null;
  option_profile_id?: string | null;
  option_podcast?: RawEntity | null;
  option_profile?: RawEntity | null;
}

/** External artwork always goes through the proxy (never a raw host). */
const image = (url?: string | null): string | null =>
  url ? imageUrlOr(url, "/images/podcast_banner.png") : null;

const speakerHref = (e: RawEntity) => `/profiles/${e.slug ?? e.id}`;
const podcastHref = (e: RawEntity) => `/podcasts/${e.slug ?? e.id}`;

export function resolvePollSubject(row: RawPollRow): PollSubject | null {
  if (row.nomination?.id) {
    const n = row.nomination;
    const nominee = n.nominee ?? null;
    const pod = n.podcast ?? null;
    // A nomination is a pairing, so it reads as the person, in the room.
    const nomineeName = entityDisplayName(nominee);
    // Both checks: the name for "is this renderable", the row for narrowing.
    if (!nominee || !nomineeName) return null;
    return {
      type: "nomination",
      id: n.id as string,
      name: nomineeName,
      image: image(nominee.image_url),
      href:
        pod?.slug && nominee.slug
          ? `/podcasts/${pod.slug}/guests/${nominee.slug}`
          : speakerHref(nominee),
      shape: "person",
      podcastId: pod?.id ?? undefined,
      podcastName: pod?.name ?? undefined,
    };
  }
  if (row.speaker?.id) {
    return {
      type: "speaker",
      id: row.speaker.id,
      name: entityDisplayName(row.speaker),
      image: image(row.speaker.image_url),
      href: speakerHref(row.speaker),
      shape: "person",
    };
  }
  if (row.podcast?.id) {
    return {
      type: "podcast",
      id: row.podcast.id,
      name: entityDisplayName(row.podcast),
      image: image(row.podcast.image_url),
      href: podcastHref(row.podcast),
      shape: "show",
    };
  }
  return null;
}

function resolveOptionEntity(o: RawOptionRow): PollEntityRef | null {
  if (o.option_profile?.id) {
    return {
      type: "speaker",
      id: o.option_profile.id,
      name: entityDisplayName(o.option_profile) || o.label,
      image: image(o.option_profile.image_url),
      href: speakerHref(o.option_profile),
    };
  }
  if (o.option_podcast?.id) {
    return {
      type: "podcast",
      id: o.option_podcast.id,
      name: entityDisplayName(o.option_podcast) || o.label,
      image: image(o.option_podcast.image_url),
      href: podcastHref(o.option_podcast),
    };
  }
  return null;
}

export function resolvePollOptions(rows: RawOptionRow[] | null | undefined): PollOption[] {
  return [...(rows ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((o) => ({
      id: o.id,
      position: o.position,
      label: o.label,
      votesCount: o.votes_count ?? 0,
      isWinner: o.is_winner === true,
      entity: resolveOptionEntity(o),
    }));
}

export function resolvePoll(row: RawPollRow, opts: { includeAdminFields?: boolean } = {}): Poll {
  const poll: Poll = {
    id: row.id,
    slug: row.slug,
    kind: row.kind as Poll["kind"],
    archetype: row.archetype,
    question: row.question,
    stake: row.stake,
    categories: row.categories ?? [],
    status: row.status as Poll["status"],
    source: row.source as Poll["source"],
    subject: resolvePollSubject(row),
    options: resolvePollOptions(row.options),
    votesCount: row.votes_count ?? 0,
    openedAt: row.opened_at,
    decidedAt: row.decided_at,
    outcome: row.outcome,
    createdAt: row.created_at,
  };
  // Evidence is the model's working, useful to an admin and noise to a fan.
  if (opts.includeAdminFields) {
    poll.evidence = Array.isArray(row.evidence) ? (row.evidence as Poll["evidence"]) : [];
    poll.needsLink = row.needs_link === true;
  }
  return poll;
}

/** Percentage share per option, integers that always sum to 100 (largest remainder). */
export function optionShares(options: PollOption[]): Record<string, number> {
  const total = options.reduce((s, o) => s + o.votesCount, 0);
  if (total === 0) return Object.fromEntries(options.map((o) => [o.id, 0]));
  const exact = options.map((o) => ({ id: o.id, v: (o.votesCount / total) * 100 }));
  const floored = exact.map((e) => ({ ...e, f: Math.floor(e.v), rem: e.v - Math.floor(e.v) }));
  let left = 100 - floored.reduce((s, e) => s + e.f, 0);
  const order = [...floored].sort((a, b) => b.rem - a.rem);
  const bump = new Set<string>();
  for (const e of order) {
    if (left <= 0) break;
    bump.add(e.id);
    left -= 1;
  }
  return Object.fromEntries(floored.map((e) => [e.id, e.f + (bump.has(e.id) ? 1 : 0)]));
}
