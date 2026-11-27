/**
 * Typed registry of the Slack channels we post to, by channel id (an id survives a rename; a name
 * does not). Add an entry whenever a new use case starts notifying; never inline a channel at the
 * call site. The posting bot must be invited to each channel (`/invite @<bot>`), or the post fails
 * `not_in_channel`.
 *
 * Callers: ops-runner's `vote.recorded` side effect (`ops-runner/src/services/effects/voteRecorded.ts`,
 * as the campaign-ops bot). `lib/slack.ts` is scaffolding with no production caller.
 */
export const Channel = {
  /** #podcast-votes-and-nominations */
  PODCAST_VOTES: "C09A844DDC3",
} as const;

export type Channel = typeof Channel[keyof typeof Channel];
