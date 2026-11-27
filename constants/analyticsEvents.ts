/**
 * Canonical PostHog event-name registry — the single source of truth for event
 * KEYS. It is both documentation (the auditable list of every event we fire,
 * grouped by feature set) and the values code uses, so a typo can't silently
 * mint a phantom event and the taxonomy stays consistent across call sites.
 *
 * Naming convention: `<feature>_v<major>:<event_snake_case>` — see
 * `docs/analytics-events.md` (the human-facing index, kept in sync with this).
 *
 * **Rule:** never inline an event-name string literal in `captureEvent(...)`.
 * Reference a key here. Sharing is fully migrated; other feature sets are
 * migrated incrementally (see `docs/tech-debt.md` → Analytics).
 */
export const ANALYTICS_EVENTS = {
  /** Sign-in (`auth_v1:`), captured on the server in the sign-in actions (`app/_shared/auth/actions.ts`). */
  auth: {
    /** A sign-in that made a new account (props: method: email_only | email_code | google | x, has_x_handle, user_id). */
    signupSuccess: "auth_v1:signup_success",
    /** A sign-in to an account that already existed (props: method: email_code | google | x | x_claim, has_x_handle, user_id). */
    signinSuccess: "auth_v1:signin_success",
    /** The Google sign-in completed (props: is_new). */
    googleSigninSuccess: "auth_v1:google_signin_success",
    /** X linked to a signed-in account from the settings (props: merged: whether another profile folded in). */
    xLinkSuccess: "auth_v1:x_link_success",
  },
  /** Browse pages. Wire names predate the convention doc — kept verbatim for
   *  PostHog continuity (renaming would orphan the history). */
  /** Polls. Voting is captured at the `usePollVote` chokepoint, so every
   *  surface (index card, permalink, podcast-page inline, rail strip) inherits
   *  it and a vote cannot be cast without the event. */
  spin: {
    /** /spin viewed (props: signed_in, from_link: the URL carried picks, i.e. a shared Spin). A page's own Spin (SpinMini) fires it the first time it is SEEN, with
     *  variant "embed" and surface "podcast_page" | "speaker_page". */
    pageView: "spin_v1:page_view",
    /** A pull landed (props: trigger, landing_id, verdict, lane, origin, held; a page's Spin adds surface and tier:
     *  real | researched | uncharted). The vote itself is engage_quick_vote:created with surface "spin", or
     *  "podcast_page_spin" / "speaker_page_spin" from a page. */
    pull: "spin_v1:pull",
    /** The fan said no to a pairing; it never comes back on that device (props: landing_id, verdict, lane, origin; surface on a page). */
    pass: "spin_v1:pass",
    /** The share sheet opened before any vote: from the reveal, the home screen, or after a pull (props: from, landing_id, verdict; surface on a page). The share itself is share_v1:* with surface "spin_reveal", or "<page>_spin" from a page. */
    shareOpen: "spin_v1:share_open",
    /** /spin: a side locked or unlocked (props: side speaker | show, locked, at home | after_pull). A lock is part of
     *  the fan's picks, so it rides the URL (?speaker= / ?show=) and a shared link carries it. */
    lock: "spin_v1:lock",
  },
  /** Swipe (/swipe). The vote itself is engage_quick_vote:created with surface "swipe", fired by the vote
   *  chokepoint; shares are share_v1:guest_share with surface "swipe_share" (after a vote) or "swipe_preview". */
  swipe: {
    /** /swipe viewed (props: signed_in, deck_size, variant). An embedded deck fires it the first time it is SEEN,
     *  with variant "embed" and surface "podcast_page" | "speaker_page". Every swipe_v1 event
     *  carries that surface; the votes carry "<surface>_swipe". */
    pageView: "swipe_v1:page_view",
    /** A card skipped: swipe left, the X button, or ← (props: nomination_id, position, votes). */
    skip: "swipe_v1:skip",
    /** The last card taken back (props: nomination_id, direction, vote_status). */
    rewind: "swipe_v1:rewind",
    /** A card's room opened (props: nomination_id, votes). */
    roomOpen: "swipe_v1:room_open",
    /** The share sheet opened (props: nomination_id, from: card | pill | milestone | end, voted). */
    shareOpen: "swipe_v1:share_open",
    /** The deck re-ordered or narrowed (props: sort, domain). */
    filter: "swipe_v1:filter",
    /** Shuffle: the top card spun to another nomination (props: from_id, landed_id, remaining). */
    shuffle: "swipe_v1:shuffle",
  },
  /** A fan's recorded clip (video or audio) reached Mux against their vote. Fired inside
   *  `uploadVoiceRecording`, the one upload path, so every surface that records inherits it
   *  (props: surface, media_type, podcast_id). */
  nominationVideo: {
    uploaded: "nomination_video_v1:uploaded",
  },
  /** The site's Feedback dialog (the shell's "Feedback" control). */
  feedback: {
    /** Feedback sent, captured on the server once its row is stored (props: attachments: count, signed_in). */
    submitted: "feedback_v1:submitted",
  },
  polls: {
    /** /polls index viewed (props: source, user_signed_in, user_id). */
    pageView: "polls_v1:page_view",
    /** A single poll's permalink viewed (props: poll_id, poll_slug, subject_type). */
    pollView: "polls_v1:poll_view",
    /** A vote was recorded (props: poll_id, poll_slug, option_id, kind, archetype, surface, signed_in). */
    voted: "polls_v1:voted",
  },
  podcasts: {
    /** /podcasts index viewed (props: source, user_signed_in, user_id). */
    pageView: "podcast_v1:page_view",
    /** A podcast favorited / unfavorited (props: podcast_id, podcast_name, action, source). */
    favoriteToggle: "podcast_v1:favorite_toggle",
    /** A podcast favorite toggle failed (props: podcast_id, action, error, source). */
    favoriteFail: "podcast_v1:favorite_fail",
    /** "Suggest a podcast" sent, server-side (props: surface, has_url, has_reason). */
    suggested: "podcast_v1:suggestion_sent",
    /** A fan's highlight (moment) link submitted, captured server-side by the shared submit dialog's action (props: podcast_id, has_message, surface, source). */
    momentSubmitted: "podcast_v1:moment_submit_success",
    /** An X sign-in claimed a profile that voted before it had an account (props: user_id, x_handle, vote_count, source). */
    voteConfirm: "podcast_v1:nomination_vote_confirm",
  },
  /** A podcast's own forms: its events' question forms (constants/podcastEvents.ts). */
  podcastForms: {
    /** A form was sent (props: form_key, podcast_id, surface — page | widget, has_question, question_for, involvement). */
    submitted: "podcast_form_v1:submitted",
  },
  /** /for-hosts — the host-facing marketing page and its claim flow.
   *  Three of these wire names predate the `<feature>_v<major>:` convention and
   *  are kept VERBATIM so the existing PostHog history stays one series; the
   *  rename is tracked in docs/tech-debt.md rather than done here. */
  podcasters: {
    /** /for-hosts viewed (props: source, user_signed_in, user_id). */
    pageView: "podcasters_v1:page_view",
    /** A host picked their show in "Find your show" (props: podcast_name, podcast_slug, action — view_page | claim, surface). */
    podcastSelected: "podcasters:podcast_selected",
    /** The Cal booking surface was opened (props: surface — the /for-hosts link it came from, claim_modal | podcast_page_banner). */
    bookDemo: "podcast:claim_cal_opened",
    /** A claim inquiry was sent (props: podcast_name, podcast_slug, method, surface — claim_modal | podcast_page_banner). */
    claimSubmitted: "podcast:claim_submitted",
  },
  /** /for-guests — the guest-facing page, built around finding your own speaker page. */
  about: {
    /** /about-us viewed (props: source, user_signed_in, user_id). Its section links are
     *  `landing.ctaClicked` with an `about_*` surface. */
    pageView: "about_v1:page_view",
    /** A Cal booking link was opened (props: surface — header | header_mobile). */
    bookCall: "about_v1:book_call",
  },
  forGuests: {
    /** /for-guests viewed (props: source, user_signed_in, user_id). */
    pageView: "for_guests_v1:page_view",
    /** A guest picked a person in "Find your page" (props: speaker_name, speaker_slug, action — view_page | ask_show, surface). */
    speakerSelected: "for_guests_v1:speaker_selected",
    /** A Cal booking link was opened (props: surface — the /for-guests link it came from). */
    bookCall: "for_guests_v1:book_call",
  },
  /** /sponsors — the page dLogos sends prospective sponsors: tiers, an estimator and the brief form. */
  sponsors: {
    /** /sponsors viewed (props: source, user_signed_in, user_id). */
    pageView: "sponsors_v1:page_view",
    /** A link to the brief form was clicked (props: surface — hero | header | find | tier_gold | tier_silver | tier_bronze, tier). */
    briefLinkClicked: "sponsors_v1:brief_link_clicked",
    /** The estimator was opened (props: surface — hero | find). */
    estimatorOpened: "sponsors_v1:estimator_opened",
    /** The estimator moved to a step, or handed off to the brief (props: step — topics | budget | pick | result | brief, surface, topics, budget, tier, nomination_href). */
    estimatorStep: "sponsors_v1:estimator_step",
    /** A sponsor brief was sent (props: source — form | estimator, tier, budget, topics_count, has_conversation, has_nomination, has_message). */
    briefSubmitted: "sponsors_v1:brief_submitted",
  },
  forBeneficiaries: {
    /** /for-beneficiaries viewed (props: source, user_signed_in, user_id). */
    pageView: "for_beneficiaries_v1:page_view",
    /** A Cal booking link was opened (props: surface — the /for-beneficiaries link it came from). */
    bookCall: "for_beneficiaries_v1:book_call",
    /** The contact address was clicked (props: surface). */
    emailClicked: "for_beneficiaries_v1:email_clicked",
    /** The campaign example was first used, once per page view (props: control — ask | rally | voice). */
    campaignTried: "for_beneficiaries_v1:campaign_tried",
  },
  /** Sharing — all fired through the chokepoint hook `hooks/useShare.ts`. */
  share: {
    /** Sharing a guest / nominee (a person nominated on a podcast). */
    guest: "share_v1:guest_share",
    /** Sharing a podcast. */
    podcast: "share_v1:podcast_share",
    /** Sharing a speaker or fan profile. */
    profile: "share_v1:profile_share",
    /** Sharing generic content (topic, episode, moment, media, blog, campaign). */
    content: "share_v1:content_share",
  },
  /** Episode engagement — capture lives in the TanStack mutation chokepoint
   *  (`hooks/queries/useEpisodeSaves.ts`), so every mount inherits it. */
  episode: {
    /** Favorite/watchlist toggled anywhere (props: episode_id, kind, active, surface). */
    saveToggled: "episode_v1:save_toggled",
    /** On-page transcript section opened for the first time (props: episode_id). */
    transcriptExpanded: "episode_v1:transcript_expanded",
    /** A question submitted to the "Ask the episode" Q&A (props: episode_id). */
    askSubmitted: "episode_v1:ask_submitted",
    /** A discussion comment reported for moderation (props: comment_id). */
    commentReported: "episode_v1:comment_reported",
    /** An episode rated (props: episode_id, stars, has_review). */
    ratingSubmitted: "episode_v1:rating_submitted",
    /** A discussion comment or reply posted (props: episode_id, is_reply, has_timestamp). */
    commentPosted: "episode_v1:comment_posted",
    /** A discussion comment's heart added or removed (props: comment_id, active). */
    commentLiked: "episode_v1:comment_liked",
  },
  /** Engage modal. quickVoteCreated is a pre-convention legacy name — kept
   *  verbatim for PostHog continuity (admin metrics + insights depend on it). */
  engage: {
    quickVoteCreated: "engage_quick_vote:created",
  },
  /** Web people search (general-purpose nominations PR 3). Captured at the
   *  TanStack chokepoints in hooks/queries/useWebPeopleSearch.ts /
   *  useCreateNomineeFromWeb.ts — never per-CTA. */
  webPeopleSearch: {
    /** A web search actually hit the network (cache hits within a session don't re-fire). */
    performed: "web_people_search_v1:performed",
    /** A web result became a profiles row (props: surface, person_key, has_x_handle). */
    nomineeCreated: "web_people_search_v1:nominee_created",
  },
  /** Post-signup onboarding flow (components/auth/OnboardingFlow.tsx). Other
   *  onboarding_v2 events in that file are pre-registry literals pending
   *  migration (see docs/tech-debt.md → Analytics). */
  onboarding: {
    /** Welcome CTA tapped — onboarding begun. */
    started: "onboarding_v2:started",
    /** The optional first-name step was skipped (props: user_id). */
    nameSkipped: "onboarding_v2:name_skipped",
    /** A nomination was voted from the aha deck (props: user_id, podcast_id, x_handle). */
    ahaVoted: "onboarding_v2:aha_voted",
    /** "See the nomination" tapped on the aha deck (props: user_id, podcast_id, x_handle). */
    ahaSeeNomination: "onboarding_v2:aha_see_nomination",
    /** Onboarding finished — user exited to the app (props: user_id, totals). */
    completed: "onboarding_v2:completed",
    /** A podcaster tapped "Book a call with Brian" to claim their show (props: podcast_name, has_podcast). Replaced the email claim form (2026-10-20). */
    podcasterBookCall: "onboarding_v2:podcaster_book_call",
    /** The "pick your favorites" prompt was shown to a signed-in fan who follows nothing (props: surface = explore | speakers | podcasts | profile). */
    favoritesPromptShown: "onboarding_v2:favorites_prompt_shown",
    /** Its "Pick your favorites" opened onboarding at the podcast step (props: surface). */
    favoritesPromptClicked: "onboarding_v2:favorites_prompt_clicked",
    /** Its "Not now" hid it for this account in this browser (props: surface). */
    favoritesPromptDismissed: "onboarding_v2:favorites_prompt_dismissed",
    /** /start, the get-started page, was viewed (props: has_name, signed_in). */
    startViewed: "onboarding_v2:start_viewed",
  },
  /** Speakers — favorites fire through the chokepoint hook `hooks/useKOLFavorite.ts`. */
  speakers: {
    /** Favorite added/removed (props: action, speaker identifiers, source). */
    favoriteToggle: "speakers_v1:favorite_toggle",
    /** /speakers index viewed (props: source, user_signed_in, user_id).
     *  Wire name predates the convention — kept verbatim for continuity. */
    pageView: "speakers_v2:page_view",
    /** "Add a speaker" sent, server-side (props: surface, handles: how many social handles, has_reason). */
    suggested: "speakers_v1:suggestion_sent",
  },
  /** Profile pages (`/profiles/[username]`, speaker and fan views). Wire names
   *  predate the convention doc — kept verbatim for PostHog continuity. */
  profile: {
    /** A signed-in visitor viewed a profile (props: profile_username, profile_type, source,
     *  profile_id, profile_x_handle, is_own_profile). */
    detailsView: "profile_v1:details_view",
    /** The fan view's Activity / Comments switch (props: profile_id, tab_id, is_own_profile). */
    tabClick: "profile_v1:profile_tab_click",
    /** A fan saved their own profile, captured server-side (props: surface, fields: the names changed). */
    updated: "profile_v1:updated",
    /** The hardcoded "Donate to Campaign" CTA on one speaker's hero (props: x_handle, source). */
    donateToCampaign: "donate_to_campaign:click",
  },
  /** Campaigns (`campaign_v1:`); the Pages campaign components still fire their funnel events inline. */
  campaigns: {
    /** A vote for a campaign speaker (props: campaign_slug, speaker_id, surface). */
    speakerUpvoted: "campaign_v1:speaker_upvoted",
  },
  /** Nominations — favorites fire through the chokepoint hook
   *  `hooks/useNominationFavorite.ts` (the star in the nomination page nav).
   *  The server-side auto-favorite on vote is not separately tracked — the
   *  vote event already captures that action. */
  nominations: {
    /** /nominations index viewed (props: source, user_signed_in; `captureEvent` adds the user). */
    pageView: "nominations_v1:page_view",
    /** A fan's words saved on their existing vote (the nominate flow's Shape step; props:
     *  podcast_id, nominee_slug, variant, surface). Captured on the server. */
    voteCommentSaved: "nominations_v1:vote_comment_saved",
    /** Favorite added/removed (props: action, podcast_id, nominee identifier, source). */
    favoriteToggle: "nominations_v1:favorite_toggle",
    /** Topic / question upvote added or removed on a nomination page (props: action,
     *  topic_id). Fired from the App Router page's action chokepoint. */
    topicUpvote: "nominations_v1:topic_upvote",
    /** A topic or question suggested (props: type, podcast_id, has_speaker, surface). Captured on the server. */
    topicCreated: "nominations_v1:topic_created",
    /** "Rally" on a Key Catalyst (props: catalyst_id, podcast_id). */
    catalystRally: "nominations_v1:catalyst_rally",
    /** Shuffle on the nominate pair stage, fired once per press from PairStage's
     *  one shuffle handler (props: surface "landing_hero" | "explore_hero" | "nominate_flow",
     *  locked_speaker, locked_show). The vote it may lead to is the vote event. */
    shuffle: "nominations_v1:shuffle",
    /** The Champion Hub modal opened on a nomination page (props: surface "rail_card" |
     *  "progress_banner", podcast_id). The acts it leads to fire their own events at their
     *  own chokepoints (vote, share_v1:*, boost, pledge), so the Hub only records the open. */
    championHubOpen: "nominations_v1:champion_hub_open",
    /** The landing welcome modal opened on a nomination page (props: source "first_visit" |
     *  "ref" | "utm" | "forced", stage "empty" | "early" | "active", podcast_id, vote_count,
     *  has_inviter). Opened by the page's one gate, so it fires once per showing. */
    welcomeView: "nominations_v1:welcome_view",
    /** What the visitor did with the welcome modal (props: action "vote" | "ask" | "voice" |
     *  "share" | "rally" | "explore" | "dismiss", source, stage, podcast_id). The act itself
     *  fires its own event at its own chokepoint, so this only records the choice. */
    welcomeAction: "nominations_v1:welcome_action",
  },
  /**
   * Pledging (P5). GREENFIELD, which is why these names follow the convention
   * exactly: there was no pledge namespace before this and no `captureEvent` call
   * anywhere under `lib/pledging/`, so there is no PostHog history to keep in one
   * series (the only pledge strings in the old index are petition-era literals).
   *
   * All four fire through ONE chokepoint, `lib/pledging/commitPledge.ts`, which
   * orders the money calls. In the nominate flow those calls are Server Actions
   * (`app/(standalone)/nominate/_lib/moneyActions.ts`) that capture on the server
   * what the server sees; the chokepoint forwards only the browser-only outcomes
   * (a refused card, a pending verdict) to the server. Never fire these from a
   * call site.
   */
  pledge: {
    /** A SetupIntent exists and the fan is at the payment form (props: podcast_id, nominee_slug, x_handle?, amount_cents, is_public, surface). */
    prepared: "pledges_v1:prepared",
    /** The pledge is confirmed (props: as above, plus pledge_id, fee_cents, earmark_cents, conditional_status). */
    committed: "pledges_v1:committed",
    /**
     * The card is saved and the confirmation has not landed yet. Its own event
     * rather than a property of `committed`, because the webhook lag it measures
     * is the difference between an honest "still recording" screen and the
     * failure this flow used to report (props: as `prepared`, plus pledge_id).
     */
    pending: "pledges_v1:pending",
    /**
     * Anything that stopped the pledge, with the reason. Worth its own event in
     * this phase specifically: saving is off, so a refusal is the most common
     * outcome and the one nobody would otherwise see (props: as `prepared`, plus
     * reason and the server's error code).
     */
    refused: "pledges_v1:refused",
    /**
     * The backer's own change on the dashboard (`/pledges`), captured on the server by its Server
     * Action once the write lands (props: pledge_id, podcast_id, outcome, surface).
     */
    revoked: "pledges_v1:revoked",
    renewed: "pledges_v1:renewed",
    reaffirmed: "pledges_v1:reaffirmed",
    reactivated: "pledges_v1:reactivated",
    /** A declined charge's retry has its PaymentIntent and the fan is at the payment form (props: pledge_id, surface). */
    retryPrepared: "pledges_v1:retry_prepared",
    /** A replacement card's SetupIntent exists and the fan is at the card form (props: pledge_id, surface). */
    cardUpdatePrepared: "pledges_v1:card_update_prepared",
  },
  /**
   * Boosting, captured on the server by the nominate flow's boost actions
   * (`app/(standalone)/nominate/_lib/moneyActions.ts`).
   */
  boost: {
    /** A Checkout Session exists for a pending boost (props: podcast_id, nominee_slug, x_handle?, amount_cents, boost_id, surface). */
    checkoutStarted: "boosts_v1:checkout_started",
    /** The webhook recorded the boost as paid and the flow read it (props: as `checkoutStarted`). */
    paid: "boosts_v1:paid",
  },
  /** Catalyst claim (docs/architecture/catalyst-claim.md): the card page at /c/<handle>, the claim
   *  (people read "Champion it"), ops' invite. A vote from the page goes through the nominate flow
   *  (engage_quick_vote:created, the flow's own surface) carrying referrer_code = the catalyst's rally
   *  code; shares are share_v1:content_share with contentType "catalyst". */
  catalyst: {
    /** /c/<handle> viewed (props: handle, invite: arrived on the ?claim link, claimed, in_x_app, owner). */
    pageViewed: "catalyst_v1:page_viewed",
    /** "Champion this conversation" pressed, or the page championing it by itself on the way back from X
     *  (props: handle, path: "oauth" | "session" | "open_in_browser", or "switch" | "link" from the
     *  signed-in-as-someone-else dialog). */
    claimStarted: "catalyst_v1:claim_started",
    /** The claim answered yes (props: handle, nominations, newly_claimed). Captured on the server by claimCatalystAction. */
    claimCompleted: "catalyst_v1:claim_completed",
    /** The claim refused (props: handle, reason: the API's error code; or, when the page asks instead of
     *  claiming, "other_x_account" for a browser signed in with X as someone else and "signed_in_other"
     *  for one signed in with email or Google). */
    claimRejected: "catalyst_v1:claim_rejected",
    /** "Vote with @handle" pressed on the page (props: handle, catalyst_id). */
    voteClicked: "catalyst_v1:vote_clicked",
    /** Ops created or refreshed an invite (props: catalyst_id, handle, created, by: "post" | "handle", from: "hub" for the
     *  Admin Hub, "link" for an invite link whose handle an admin swapped for someone new). */
    inviteCreated: "catalyst_v1:invite_created",
    /** Someone added a catalyst by X handle with the share step's + (props: catalyst_id, podcast_id, handle,
     *  added: false when they were already listed, surface: "rally"). Captured on the server by addCatalystAction. */
    added: "catalyst_v1:added",
    /** The adder took back a catalyst they added with the share step's + (props: catalyst_id, podcast_id, surface: "rally"). */
    removed: "catalyst_v1:removed",
  },
  /** The podcast index's speaker review in /admin ("Podcast index" tab). Captured on the server by
   *  app/_shared/admin/podcastIndexActions.ts once the decision is stored. */
  podcastIndex: {
    /** A show's name linked to a profile (props: surface: "speakers" | "identities", rows). */
    speakerLinked: "podcast_index_v1:speaker_linked",
    /** A show's name sent to the web identification (props: rows). */
    speakerSentToIdentify: "podcast_index_v1:speaker_sent_to_identify",
    /** A show's name settled without a profile (props: mark: "not_a_person" | "ignore", rows). */
    speakerMarked: "podcast_index_v1:speaker_marked",
    /** A separate profile made from the web identity and the name linked to it (props: rows). */
    speakerCreated: "podcast_index_v1:speaker_created",
    /** A host suggestion accepted into podcast_hosts (props: podcast_id, profile_id). */
    hostAccepted: "podcast_index_v1:host_accepted",
  },
  /** Public landing page — navigation is captured through the shared
   *  LandingTrackedLink component; newsletter success is captured only after
   *  the subscribe endpoint returns successfully. */
  landing: {
    /** Landing page mounted (props: accent_variant, hero_variant). */
    viewed: "landing_v1:viewed",
    /** A landing CTA or content link was followed (props: action, surface, destination). */
    ctaClicked: "landing_v1:cta_clicked",
    /** Newsletter subscription request succeeded (props: surface, outcome). */
    newsletterSubscribed: "landing_v1:newsletter_subscribed",
  },
} as const;

/** Recursively extract the leaf string values of the registry. */
type LeafValues<T> = T extends string ? T : T extends object ? LeafValues<T[keyof T]> : never;

/** Union of every canonical event name in {@link ANALYTICS_EVENTS}. */
export type AnalyticsEventName = LeafValues<typeof ANALYTICS_EVENTS>;
