// components/admin/hub/copy.ts
// Every admin-facing string in the hub. docs/german-copy.md applies (d7):
// no em dashes, no exclamation marks, "post" not "tweet", "card" for a
// rendered graphic, "template" only for editable text.

export const HUB_COPY = {
  title: "Admin Hub",
  openPage: "Open page",
  close: "Close",
  unknown: "unknown",
  loading: "Loading",
  actionFailed: "That did not go through. Try again.",
  /**
   * Posting is off for this page, so the post controls are disabled and say why
   * BEFORE they are pressed. The alternative is a doomed click: the admin writes
   * a post, sends it, and only then learns nothing can go out.
   */
  postingOff: "Posting is off for this page. Nothing can be sent from here until it is turned on.",
  loadFailed: "That did not load.",
  retry: "Retry",
  /** The account every post in the hub speaks as. One place, so the two preview lockups agree. */
  postAuthor: "dLogos",
  postHandle: "@dlogosxyz",
  sections: {
    overview: "Overview",
    share: "Share Cards",
    milestones: "Milestones",
    compose: "Composer",
    seed: "Seed with AI",
    manage: "Manage page",
    causes: "Causes",
    catalysts: "Catalysts",
    tools: "Tools",
  },
  overview: {
    displayTitle: "Display",
    displayHint: "Force this profile's URL to always show the speaker page or the fan page, regardless of follower count.",
    profileViewSaved: "Saved.",
    profileViewSaveFailed: "That did not save. Try again.",
    snapshotTitle: "Momentum",
    seedingTitle: "Seeding",
    seedingSeeded: "Seeded",
    seedingNotSeeded: "Not seeded",
    seedingLast: "Last seeded",
    seedingNever: "Never seeded",
    seedButton: "Seed with AI",
    manageButton: "Manage page",
    lastPost: "Last post",
    noPostYet: "No post yet",
    pledgingTitle: "Pledging",
    pledgingOn: "On for every nomination on this show. Fans can pledge to a cause from each nomination page.",
    pledgingOff: "Off. Fans cannot pledge on this show's nominations.",
    pledgingOnByDefault:
      "On by default: this show has no switch of its own, and pledging is on for every such show. Turn it off to stop pledges here.",
    pledgingOffByDefault: "Off by default: this show has no switch of its own, and pledging is off for every such show.",
    pledgingUnknown: "Could not read this show's pledging switch.",
    pledgingTurnOn: "Turn pledging on",
    pledgingTurnOff: "Turn pledging off",
    pledgingOnSaved: "Pledging is on for this show.",
    pledgingOffSaved: "Pledging is off for this show.",
    pledgingSaveFailed: "That did not save. Try again.",
    /** A nomination's own switch: follow the show, or override it for this nomination. */
    nominationPledging: {
      groupLabel: "Pledging on this nomination",
      useShow: (show: boolean) => `Use show (${show ? "on" : "off"})`,
      on: "On",
      off: "Off",
      follows: (show: boolean) =>
        show
          ? "Follows the show, which takes pledges. Fans can pledge to a cause on this nomination."
          : "Follows the show, which does not take pledges. Fans cannot pledge on this nomination.",
      forcedOn: "On for this nomination, whatever the show is set to.",
      forcedOff: "Off for this nomination, whatever the show is set to. Pledges already made stand.",
      unknown: "Could not read this nomination's pledging switch.",
      saved: (value: boolean | null) =>
        value === null
          ? "This nomination now follows the show's pledging switch."
          : value
            ? "Pledging is on for this nomination."
            : "Pledging is off for this nomination.",
    },
  },
  share: {
    autoTitle: "Auto cards",
    autoHint: "Every card family this page can render, drawn live from its data. A family missing its fact is withheld and says why.",
    seoPreviewTitle: "SEO preview",
    seoPreviewHint: "The images crawlers and social unfurls can show for this page, as stored. Opening this draws nothing: generate a missing one, or regenerate one to redraw it. Set which one is the page's default.",
    themeLabel: "Image theme",
    themes: { light: "Light", dark: "Dark" },
    seoDrawing: "Drawing",
    seoChecking: "Checking storage",
    seoNotMade: "Not made yet.",
    generate: "Generate",
    seoTimedOut: "This image did not appear in time.",
    seoNoImage: "There is no image to draw for this page yet.",
    seoUnavailable: "These images could not be checked. Try again.",
    tryAgain: "Try again",
    regenerate: "Regenerate",
    regenerateAll: "Regenerate all",
    regeneratingAll: "Regenerating",
    setDefault: "Set as default",
    defaultBadge: "Default image",
    seoRegenerated: "Image redrawn.",
    seoGenerationTimedOut: "The image did not appear in time. The draw may have failed. Try again.",
    seoAllRequested: (n: number) => `Redrawing ${n} ${n === 1 ? "image" : "images"}. Each tile updates when its image is ready.`,
    defaultSaved: "Default image saved.",
    uploadsTitle: "Custom Thumbnails",
    uploadsHint: "Nine slots. Position 1 is the nomination page's default share image.",
    overridesTitle: "Image overrides",
    speakerImage: "Speaker photo URL",
    podcastImage: "Podcast art URL",
    persistLabel: "Save as this page's share image",
    /**
     * The card's call to action. Stored and edited here; DRAWN by the share-card
     * renderer on the cards branch, which is why the preview above does not change
     * when these do. The chips say exactly the text they write, so there is no gap
     * between the control and its effect.
     */
    ctaTitle: "Call to action",
    ctaHint: "Drawn on the cards above and stored with this page.",
    ctaStyleLabel: "Button style",
    ctaTextLabel: "Button text",
    ctaStyleDefault: "Template default",
    ctaStyles: {
      primary: "Primary",
      gold: "Gold",
      goldOutline: "Gold outline",
      secondary: "Secondary",
      none: "No button",
    },
    ctaPresets: ["Vote now", "Nominate"],
    apply: "Apply",
    applied: "Overrides applied to the auto cards.",
    persisted: "Overrides saved for this page.",
    preview: "Preview",
    /** Opens the site-wide CTA rail on this tile's template. */
    modify: "Modify",
    download: "Download image",
    copyLink: "Copy image link",
    copied: "Image link copied.",
    useInComposer: "Use in Composer",
    /** A gallery card the server cannot draw for a post (it reads the page's base facts only). */
    notPostable: "Preview only. Posted cards are drawn on the server, which cannot read this card's facts yet.",
    upload: "Upload",
    replace: "Replace",
    remove: "Remove",
    removed: "Slot cleared.",
    uploaded: "Slot uploaded.",
    inCarousel: "In carousel",
    addToCarousel: "Add to carousel",
    saveOrder: "Save order",
    orderSaved: "Carousel order saved.",
    empty: "Empty",
    rendering: "Rendering",
    customSlot: (n: number) => `Custom ${n}`,
    moveUp: "Move up",
    moveDown: "Move down",
  },
  milestones: {
    configOn: "Automatic posts on",
    configOff: "Automatic posts off",
    testMode: "Test mode: nothing is posted, every post is recorded as a test.",
    firedAt: "Fired at",
    nextAt: "Next at",
    current: "now",
    noLadder: "Fires on the event",
    muted: "Muted for this page",
    mute: "Mute for this page",
    unmute: "Unmute",
    overrideLabel: "Text for this page",
    overridePlaceholder: "Leave empty to use the default text.",
    saveOverride: "Save text",
    overrideSaved: "Text saved for this page.",
    unsaved: "Unsaved text",
    postNow: "Post now",
    postTest: "Post test",
    aiDraft: "Draft with AI",
    aiDraftUnavailable: "Drafting arrives with the backend.",
    historyTitle: "Posts for this page",
    historyEmpty: "No posts yet.",
    statusPosting: "Sending",
    statusSent: "Sent",
    statusFailed: "Failed",
    statusAmbiguous: "Verify on X",
    statusTest: "Test",
    statusMock: "Mock, nothing was posted",
    verifyHint: "The request went out but no confirmation came back. Check the account before retrying.",
    markPosted: "Mark posted",
    /** window.prompt's label. Short, because a prompt shows one line. */
    markPostedPrompt: "Paste the post URL",
    retry: "Retry",
    /** The post route answers with a job id, so this is what the hub says while the row is on its way. */
    queued: "Queued.",
    openOnX: "Open on X",
    automatic: "automatic",
    /**
     * A metric this page cannot read is a HOLE, not a zero. Five rules always
     * report null (the leaderboard set, a new nomination's first votes, a
     * featured comment, a catalyst joining, and the pledged total, which has no
     * detector at all), and rendering any of them as 0 would state a fact about
     * the page that nobody counted.
     */
    notMeasured: "Not measured.",
    /**
     * `muted` is one flag over two causes: this page's own mute, and the rule
     * being off for every page. The view cannot tell them apart, so the switch
     * says so rather than promising that unmuting is enough.
     */
    mutedAmbiguous: "A rule also reads as muted when it is off for every page. Unmuting here does not turn that back on.",
    /**
     * Whatever the poster recorded against the event, which is TWO kinds of thing
     * and the label deliberately claims neither: a decision it made (an unresolved
     * earlier attempt, a superseded rung, a muted rule) OR a raw failure string
     * from X or the network, passed through unedited. The rung is recorded either
     * way, so the note is what explains the gap between "fired" and "posted", and
     * an admin who cannot see a network error here would be left reading a bare
     * "Fired at 300" for a milestone that never went out. Raw text is safe to show
     * because the section is admin-only; it is not safe to summarise, because a
     * summary of an error nobody has read yet is a guess.
     */
    posterNote: "The poster left a note",
    /**
     * An unknown token is not a typo the poster can recover from: the renderer
     * replaces it with nothing, so the post goes out with a hole in it and
     * nothing downstream can tell that from a deliberate blank.
     */
    unknownTokens: (tokens: string[]) => `Unknown ${tokens.length === 1 ? "token" : "tokens"} for this rule: ${tokens.map((t) => `{{${t}}}`).join(", ")}`,
    /** The mock resolves nothing on X, and says so rather than reporting a save. */
    mockMarkPosted: (postId: string, tweetUrl: string) => `Mock: post ${postId} would be marked as ${tweetUrl}. Nothing was changed.`,
    mockRetry: (postId: string) => `Mock: post ${postId} would be sent again. Nothing was sent.`,
  },
  compose: {
    title: "Post as dLogos",
    placeholder: "What should @dlogosxyz say about this page?",
    attach: "Attach a card",
    attached: "Card attached",
    detach: "Remove card",
    counter: (used: number, max: number) => `${used} of ${max}`,
    overLimit: "Over the limit.",
    post: "Post",
    postTest: "Post test",
    postedTest: "Recorded as a test. Nothing was posted.",
    postedMock: "Mock: recorded in the hub, nothing was posted.",
    previewLabel: "Preview",
    /** Shown while a post waits for the server to draw its attached card. */
    drawingCard: "Drawing the card for this post. It can take up to a minute.",
  },
  notes: {
    title: "Notes",
    placeholder: "Add a note for other admins. Notes cannot be edited or deleted.",
    add: "Add note",
    added: "Note added.",
    empty: "No notes yet.",
    by: "by",
  },
  managers: {
    title: "Managers",
    hint: "Managers can open this hub on the podcast page and on every one of its nomination pages, and can add or remove other managers. They sign in with the email you add here.",
    fieldLabel: "Manager email",
    placeholder: "host@theshow.fm",
    add: "Add manager",
    added: "Manager added.",
    removed: "Manager removed.",
    remove: "Remove",
    confirmTitle: (email: string) => `Remove ${email}?`,
    confirmBody: "They lose access to this podcast's hub right away. You can add them again later.",
    cancel: "Cancel",
    empty: "No managers yet.",
    addedBy: (email: string) => `Added by ${email}`,
  },
  /**
   * A nomination's causes (pledge beneficiaries). "Cause" is the fan-facing word on the
   * Pledges section, so the hub uses it too. "Frozen" is the admin pane's word for a
   * cause pledges name, kept so the two admin surfaces say one thing.
   */
  catalysts: {
    title: "Catalysts",
    hint:
      "People who asked for this conversation in public. Paste the link to their post on X: they get a catalyst card quoting it, and a link to champion this nomination with X. Champions show under \"Championed by\" on the nomination page.",
    postLabel: "Link to their post on X",
    postPlaceholder: "https://x.com/handle/status/...",
    handleLabel: "Or their X handle",
    handlePlaceholder: "@handle",
    handleHint: "Without a post the card has no quote, and their page stays private until they champion it.",
    invite: "Create invite",
    inviting: "Reading the post",
    lookingUp: "Looking them up on X",
    invited: (handle: string) => `Invite ready for ${handle}. Reply under their post with the draft below.`,
    reinvited: (handle: string) => `${handle} was already invited. The link and draft are below.`,
    needInput: "Paste a link to their post, or their X handle.",
    replyTitle: "Reply to post under theirs",
    copyReply: "Copy reply",
    copyLink: "Copy invite link",
    copied: "Copied.",
    openPost: "Open their post",
    listTitle: "Invited and championing",
    empty: "Nobody invited yet.",
    championing: "Championing",
    invitedOn: (date: string) => `Invited ${date}`,
    viaX: "with X",
    viaAdmin: "marked by an admin",
    brought: (n: number) => `${n} ${n === 1 ? "vote" : "votes"} through their link`,
    noPost: "No post on file",
    viewPage: "Catalyst page",
    markChampion: "Mark as championing",
    unmarkChampion: "Take off Championed by",
    remove: "Remove",
    confirmRemove: (handle: string) =>
      `Remove ${handle}? Their credit, their catalyst page for this nomination and their rally link all go.`,
    marked: "Marked as championing. They show under Championed by now.",
    unmarked: "No longer under Championed by.",
    removed: "Removed.",
  },
  causes: {
    title: "Causes",
    hint: "Up to three causes a fan can pledge to on this nomination. Slot 1 is shown first. Only active, 501(c)(3)-verified organizations can be added.",
    /** One line, per the brief: setting causes early is allowed, fans just do not see them yet. */
    /** The organization picker only lists organizations already imported into the directory. */
    importLead: "Not in the list? Import it from every.org first in",
    importLink: "Admin, Pledges, Organizations",
    importTail: ", then pick it here.",
    pledgesOff: "This show does not take pledges yet, so fans do not see these causes.",
    pledgesUnknown: "Could not check whether this show takes pledges.",
    pledgesOffNomination: "Pledging is off for this nomination, so fans do not see these causes.",
    fallbackShow: (names: string) =>
      `This nomination has no causes of its own, so fans see the show's: ${names}. Adding one here replaces them on this nomination.`,
    fallbackGlobal: "This nomination has no causes of its own and the show has none, so the global default applies if one is set.",
    showHint:
      "Up to three causes for every nomination on this show. A nomination that sets its own causes uses those instead. Only active, 501(c)(3)-verified organizations can be added.",
    showOverrides: (count: number) =>
      `${count} ${count === 1 ? "nomination sets its own causes and does" : "nominations set their own causes and do"} not use these.`,
    useShow: "Use the show's causes",
    usingShow: "This nomination now uses the show's causes.",
    usingShowBusy: "Switching",
    confirmRemoveShow: (name: string) => `Remove ${name}? Nominations without causes of their own can no longer offer it.`,
    slot: (n: number) => (n === 1 ? "Slot 1, shown first" : `Slot ${n}`),
    empty: "Empty",
    add: "Add a cause",
    save: "Save cause",
    saving: "Saving",
    cancel: "Cancel",
    remove: "Remove",
    removing: "Removing",
    confirmRemove: (name: string) => `Remove ${name}? Fans can no longer pick it on this nomination.`,
    chosenByLabel: "Chosen by",
    organizationLabel: "Organization",
    pickOrganization: "Pick an organization first.",
    added: (n: number) => `Cause added to slot ${n}.`,
    chosenBySaved: "Chosen by updated.",
    removed: "Cause removed.",
    frozenBy: (count: number | null) =>
      count && count > 0 ? `Frozen by ${count} ${count === 1 ? "pledge" : "pledges"}` : "Frozen",
    frozenHint: "Pledges name this cause, so it cannot be removed. You can still add others.",
    namedUnlocked: (count: number) => `Named by ${count} ${count === 1 ? "pledge" : "pledges"}, unlocked`,
    notEligible: "Not eligible",
    notEligibleHint: "This organization is no longer active and 501(c)(3)-verified, so fans cannot pledge to it.",
    noOrganizations: "No verified organizations to offer yet. Add one in the Pledges tab on /admin.",
    /** The /admin Pledges pane's target picker, which reuses the hub's entity search. */
    target: {
      label: "Nomination or show",
      placeholder: "Search a speaker, show or nomination",
      pick: "Pick",
      change: "Change",
      nominationLine: "Causes for this nomination only.",
      showLine: "Default for every nomination on this show that has no causes of its own.",
      required: "Pick a nomination or a show first.",
      currentTitle: "Current causes",
    },
  },
  /** The /admin Pledges pane's "Where pledging is on" tab. */
  pledgeSwitches: {
    title: "Where pledging is on",
    hint: "A show's switch covers every nomination on it. A nomination can follow its show or override it. Off stops new pledges; pledges already made stand.",
    targetLabel: "Nomination or show",
    showLine: "Pledging for every nomination on this show.",
    nominationLine: "Pledging for this nomination only.",
    showOn: "On for every nomination on this show that has no setting of its own.",
    showOff: "Off for every nomination on this show that has no setting of its own.",
    showUnknown: "Could not read this show's pledging switch.",
    showsTitle: "Shows with pledging on",
    showsEmpty: "No show has pledging on.",
    nominationsTitle: "Nominations with their own setting",
    nominationsEmpty: "No nomination overrides its show.",
    rowState: (override: boolean, show: boolean) => `${override ? "On" : "Off"} here, show ${show ? "on" : "off"}`,
    edit: "Change",
    truncated: "This list stops at 500 rows.",
  },
  links: {
    title: "Short links",
    hint: "A short link points at this page and follows it through a rename. The destination is worked out on every visit, so it is never a stale path.",
    /** The input's own name. NOT the section title: an aria-label equal to the
     *  section heading gives two elements the same accessible name. */
    fieldLabel: "New short link",
    placeholder: "jre-saylor",
    create: "Create link",
    created: "Link created.",
    removed: "Link removed.",
    remove: "Remove",
    confirmRemove: (alias: string) => `Remove /d/${alias}? Anyone holding that link lands on a 404.`,
    copy: "Copy",
    copied: "Copied.",
    copyFailed: "Could not copy. Select the link and copy it by hand.",
    empty: "No short links yet.",
    checking: "Checking",
    available: "Free to use.",
    taken: "That link is taken.",
    badFormat: "Lowercase letters, numbers and single hyphens. 3 to 60 characters.",
    /**
     * The full public URL, which is the thing an admin pastes. The host comes
     * from the ORIGIN, not a literal: on testnet or a preview the alias only
     * exists there, so a hardcoded dlogos.xyz would hand the admin a production
     * link to a page that does not have it. Falls back to the production host
     * when there is no window (SSR, tests).
     */
    url: (alias: string) =>
      `${typeof window === "undefined" ? "https://dlogos.xyz" : window.location.origin}/d/${alias}`.replace(/^https?:\/\//, ""),
    /** The same link with its scheme, which is what goes on the clipboard. */
    fullUrl: (alias: string) =>
      `${typeof window === "undefined" ? "https://dlogos.xyz" : window.location.origin}/d/${alias}`,
    href: (alias: string) => `/d/${alias}`,
    disabled: "Off",
    auto: "Auto",
    shared: "Shared",
    sharedHint:
      "Shares and share cards use the link marked Shared: the newest active link you made, else the automatic one.",
    turnOff: "Turn off",
    turnOn: "Turn on",
    turnedOff: "Link turned off.",
    turnedOn: "Link turned on.",
    notFound: "That is not one of this page's links.",
    cardsUpdated: "Share cards updated.",
    cardsNotUpdated: "The link changed, but the share cards did not update. Regenerate them in Share Cards.",
  },
  tools: {
    groups: { content: "Content", people: "People", votes: "Votes", toggles: "Toggles", site: "Site-wide" },
    mockOpens: (label: string) => `Opens ${label} on the live page.`,
    /** The hub on an App Router page: no pencil there to open a tool with (CLAUDE.md §3 rule 12). */
    none: "This page's tools (hosts, sponsors, photo, votes, pledge and boost switches) are not in the hub yet.",
    /**
     * The host listed the tool and then refused it — its gate moved between the
     * render and the click (a nominee that resolved late, a pencil that
     * unmounted). Silence there is a dead button, which is the one reading an
     * admin cannot act on.
     */
    unavailable: (label: string) => `${label} is not available on this page right now.`,
  },
  /** The Tools section's Spin pairings panel: site-wide, admins only (docs/routes/spin.md, "Admin top-up"). */
  spin: {
    title: "Spin pairings",
    hint: "Site-wide, not this page. Researches this month's news and adds pairings to /spin, three lanes a round, about three minutes a round. Only people with a dLogos page make it in. Stay on this tab until it finishes.",
    empty: "Nothing added yet. Generate runs rounds until about 100 pairings have landed.",
    generate: "Generate",
    generateMore: "Generate more",
    stop: "Stop after this round",
    stopping: "Stopping after this round",
    tryAgain: "Try again",
    researching: "Researching",
    added: (n: number) => `+${n}`,
    summary: (added: number, total: number | null) => `${added} added${total !== null ? `, ${total} generated so far` : ""}.`,
    round: (n: number) => `Round ${n}`,
    running: (added: number) => `${added} added so far.`,
  },
  search: {
    placeholder: "Search a podcast, speaker or nomination",
    kinds: { podcast: "Podcasts", speaker: "Speakers", nomination: "Nominations" },
    empty: "Nothing matched.",
    /**
     * A FAILED READ IS NOT AN EMPTY RESULT. "Nothing matched." is a claim about the
     * data; a search that never answered has no claim to make, and an admin told
     * the former stops looking for a page that is plainly there.
     */
    failed: "Search is not answering right now.",
    searching: "Searching",
    open: "Open hub",
  },
} as const;
