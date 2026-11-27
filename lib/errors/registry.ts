/**
 * THE ONE ERROR-CODE TABLE (docs/playbooks/services.md §1): every stable code a service or
 * `guard` throws, with the HTTP status a route answers and the default user message.
 *
 * A feature adds its own codes here (`nominee_unresolvable`), never inline elsewhere. Codes are
 * stable strings for clients to branch on, never sentences. `callService`'s `effects` may choose a
 * more specific message per surface; this one is the fallback.
 */
import { PLEDGE_ERRORS } from "./pledging";

export const ERRORS = {
  invalid_input: { status: 400, message: "That didn't look right. Check it and try again." },
  sign_in: { status: 401, message: "Sign in to continue." },
  unauthorized: { status: 401, message: "This request isn't authorized." },
  forbidden: { status: 403, message: "You can't do that." },
  not_found: { status: 404, message: "We couldn't find that." },
  method_not_allowed: { status: 405, message: "That request isn't supported." },
  conflict: { status: 409, message: "That changed in the meantime. Reload and try again." },
  payload_too_large: { status: 413, message: "That's too large to send." },
  unsupported_type: { status: 415, message: "That file type isn't supported." },
  rate_limited: { status: 429, message: "Too many requests. Please try again later." },
  internal: { status: 500, message: "Something went wrong. Please try again." },
  unavailable: { status: 503, message: "That isn't available right now. Please try again in a moment." },

  // P4: podcasts, profiles, favorites, auth, campaigns
  already_manager: { status: 409, message: "That person already manages this podcast." },
  not_a_manager: { status: 404, message: "That person isn't a manager of this podcast." },

  // P3: discovery, spin, search, web people search
  spin_not_configured: { status: 503, message: "Generation isn't set up in this environment." },
  spin_out_of_credit: { status: 503, message: "Generation is paused: the research account is out of credit." },
  spin_research_failed: { status: 502, message: "The research call failed. Try that lane again." },
  search_unavailable: { status: 503, message: "Search is temporarily unavailable. Please try again." },
  web_people_search_disabled: { status: 503, message: "Web search is currently unavailable." },
  web_people_search_not_configured: { status: 503, message: "Web search is currently unavailable." },
  web_people_search_cap: { status: 429, message: "Today's platform-wide web search limit is used up. This resets at 00:00 UTC." },
  web_people_search_caller_cap: { status: 429, message: "You have used your web searches for today." },
  web_people_search_failed: { status: 502, message: "Couldn't search the web right now. Please try again." },
  web_search_not_found: { status: 404, message: "That search is no longer available. Please search again." },
  web_search_expired: { status: 410, message: "That search expired. Please search again." },
  no_web_results: { status: 404, message: "The web search found nobody by that name. Try their full name." },
  unknown_person_key: { status: 404, message: "That person isn't in this search. Search again to see the current results." },

  // The password gate (services/auth checkSitePassword).
  invalid_password: { status: 401, message: "Invalid password." },

  x_already_linked: { status: 409, message: "This X account is already linked to a different email address." },
  other_x_linked: { status: 409, message: "There's already an X account linked to this email address. Please sign in with that X account." },
  // The partner RSS resolve's own code (its outside callers' contract).
  invalid_rss_url: { status: 400, message: "Enter a podcast feed link that starts with http:// or https://." },

  // P6: uploads (services/uploads)
  upload_missing: { status: 409, message: "A file didn't finish uploading. Please attach it again." },
  /** The staging bucket is missing (an engineer step) or storage is off (demo mode): fail closed. */
  uploads_unavailable: { status: 503, message: "File uploads aren't available right now. Please try again later." },
  // P6: polls (services/polls)
  poll_no_voter: { status: 400, message: "We couldn't identify your vote. Please reload and try again." },
  poll_option_mismatch: { status: 400, message: "That option isn't on this poll." },
  poll_closed: { status: 409, message: "This poll has already been decided." },
  // P6: blog (services/blog)
  blog_html_disallowed: { status: 400, message: "The post's HTML contains content the blog doesn't allow." },

  // episodes (P5)
  episode_not_found: { status: 404, message: "We couldn't find that episode." },
  comment_not_found: { status: 404, message: "That comment no longer exists." },
  invalid_parent_comment: { status: 400, message: "You can only reply to a top-level comment on this episode." },
  no_transcript: { status: 400, message: "This episode doesn't have a transcript yet." },
  ask_failed: { status: 502, message: "Couldn't get an answer right now. Please try again." },
  breakdown_failed: { status: 502, message: "The last breakdown run failed. Generate it again." },
  // The podcast index (services/episodes catalog, services/podcastIndex)
  feed_unreadable: { status: 502, message: "The podcast's feed couldn't be read." },

  // partner API (P5). `podcast_not_found` is the pledging block's (one code, one default); the
  // partner routes word it for their callers in their own effects.
  invalid_feed_url: { status: 400, message: "The feed URL must be an http(s) URL." },
  daily_cap_exceeded: { status: 429, message: "This token has used its processing requests for the last 24 hours." },
  temporarily_unavailable: { status: 503, message: "We could not complete that request right now. Please try again shortly." },
  // The partner API's own generic codes (its outside callers' contract, kept as they were).
  invalid_body: { status: 400, message: "Send { podcast: { id | slug | feed_url }, episode: { id | guid | slug } }." },
  invalid_query: { status: 400, message: "Those query options aren't valid." },
  internal_error: { status: 500, message: "Something went wrong. Please try again." },
  token_lookup_failed: { status: 500, message: "Something went wrong. Please try again." },
  episodes_read_failed: { status: 500, message: "Couldn't load the latest episodes. Please try again." },

  // ── P8: Admin Hub, seeding, milestones ─────────────────────────────────────
  admin_management_disabled: { status: 403, message: "Admin management is turned off in this environment." },
  featured_episode_limit_exceeded: { status: 400, message: "That's more featured episodes than a podcast can have. Remove one and save again." },
  featured_episode_invalid: { status: 400, message: "That featured episode couldn't be read. Pick it again." },
  featured_breakdown_invalid: { status: 400, message: "Some of the breakdown is incomplete. Fix the highlighted fields and save again." },
  milestone_unknown_token: { status: 400, message: "That text uses a token this rule doesn't have." },
  invalid_tweet_url: { status: 400, message: "That does not look like a link to a tweet. Paste the post's URL from X." },
  milestone_post_unresolvable: { status: 409, message: "Only a post whose outcome is unknown can be marked posted." },
  milestone_post_not_retryable: { status: 409, message: "Only a failed post can be sent again." },
  milestone_event_live: { status: 409, message: "The poster will retry this one itself. Wait for it to settle." },

  // Votes (services/votes)
  nominee_unresolvable: { status: 404, message: "This pairing can't be voted for yet." },
  vote_not_yours: { status: 403, message: "This vote belongs to another profile." },
  needs_review: { status: 409, message: "They already have a dLogos profile. Pick their profile, so your vote counts for them." },
  web_pick_expired: { status: 410, message: "That search is no longer available. Please search again." },
  // Catalyst claims (services/catalysts)
  x_required: { status: 403, message: "Sign in with X to claim this. We check your handle with X." },
  profile_missing: { status: 409, message: "Finish signing in, then claim again." },
  not_invited: { status: 404, message: "There is nothing for this handle to champion yet." },
  // P2: catalyst invites, admin and research (services/catalysts)
  nomination_not_found: { status: 404, message: "That nomination doesn't exist." },
  nomination_empty: { status: 409, message: "Nobody has voted for this pairing yet, so it has no page. Cast the first vote, then invite." },
  invalid_post_url: { status: 400, message: "That doesn't look like a link to a post on X." },
  post_not_found: { status: 404, message: "We couldn't read that post. It may be deleted or from a protected account." },
  x_unavailable: { status: 502, message: "X didn't answer. Try again in a minute." },
  x_account_not_found: { status: 404, message: "We couldn't find that account on X. Check the handle, or paste a link to their post." },
  handle_mismatch: { status: 400, message: "That post is by someone else than the handle given." },
  handle_required: { status: 400, message: "Paste a post on X or give the person's X handle." },
  catalyst_not_found: { status: 404, message: "That catalyst no longer exists." },
  catalyst_name_taken: { status: 409, message: "Someone with that name is already on this nomination's catalysts." },
  // P2: media (services/media): Mux uploads, embedded media, transcription
  media_unavailable: { status: 503, message: "Recordings can't be uploaded right now. Please try again later." },
  media_quota: { status: 429, message: "You've added a lot of recordings today. Please try again tomorrow." },
  media_duplicate: { status: 409, message: "This media has already been added here." },
  transcription_failed: { status: 502, message: "We couldn't turn that recording into words. You can still type them." },
  // P2: the Mux webhook's refusals (its outside caller's contract, kept as they were)
  invalid_signature: { status: 401, message: "This request could not be verified." },
  server_misconfigured: { status: 500, message: "The video service is not configured." },
  // Share cards and short links (P7: services/shareCards, services/shareLinks)
  alias_taken: { status: 409, message: "That link is taken." },
  // The podcast index's speaker review (services/podcastIndex review.ts)
  speaker_row_not_found: { status: 404, message: "That speaker is no longer in the queue." },
  speaker_profile_not_found: { status: 404, message: "No profile matches that slug, link or id." },
  speaker_no_identity: { status: 409, message: "This row has no confirmed web person to create a profile from." },
  // Feature blocks: each feature owns its codes in its own file.
  ...PLEDGE_ERRORS,
} as const satisfies Record<string, { status: number; message: string }>;

export type ErrorCode = keyof typeof ERRORS;

export function isErrorCode(code: unknown): code is ErrorCode {
  return typeof code === "string" && Object.prototype.hasOwnProperty.call(ERRORS, code);
}
