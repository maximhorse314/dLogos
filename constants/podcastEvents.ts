/**
 * A show's events that take questions from listeners: the Beyond Tomorrow live
 * panel at SF Tech Week (Thursday 2026-10-08) and the Yampolskiy vs Israetel
 * debate it hosts on Sunday 2026-10-11. Hardcoded on purpose until events are
 * set up from the Admin Hub (docs/tech-debt.md, 2026-10-06).
 *
 * For each event:
 * - its form lives at `/podcasts/<slug>/<path>` (the panel keeps `/live`, the
 *   link already on its QR code; the rest are `/events/<formKey>`), with a short
 *   link at `shortPath` and the host's live view at `<path>/responses`;
 * - the podcast page's banner shows the next event that is not over yet;
 * - every submission lands in `podcast_form_responses` under `formKey`.
 */

export interface PodcastEventPerson {
  name: string;
  role: string;
  /** External photos (X, Luma) go through the image proxy inside GoldRingAvatar, which falls back to initials. */
  photo: string | null;
  /** X handle of someone with a dLogos page (`/profiles/<handle>` redirects to it); null when there is none. */
  xHandle: string | null;
}

export interface PodcastEventQuestionTarget {
  /** Stored on the response as `question_for`. */
  value: string;
  /** The chip's text, when it differs from the value. */
  chip?: string;
}

export interface PodcastEvent {
  /** `podcast_form_responses.form_key`, and the `/events/<formKey>` segment. */
  formKey: string;
  /** Production first, then staging: the show was imported separately into each, so the slugs differ. */
  podcastSlugs: readonly string[];
  /** The form's page under the podcast, without a leading slash. */
  path: string;
  /** The short link for QR codes and posts: a static route under `app/(standalone)/d/`. */
  shortPath: string;
  /** "live": questions on the night; "ahead": questions sent in before it. */
  mode: "live" | "ahead";
  kicker: string;
  title: string;
  date: string;
  time: string | null;
  where: string | null;
  /** When the banner stops showing it (ISO). Set to the end of the day when no time is known. */
  endsAt: string;
  /** Square artwork under /public; null shows the podcast's own artwork. */
  art: string | null;
  artAlt: string;
  /** The show that runs it, as the form names it ("Work with Beyond Tomorrow"). */
  showName: string;
  onStage: readonly PodcastEventPerson[];
  askHeading: string;
  askPlaceholder: string;
  /** The podcast-page banner's button. */
  askButton: string;
  questionTargets: readonly PodcastEventQuestionTarget[];
  /** The confirmation after a question is saved. */
  questionSaved: string;
}

const BEYOND_TOMORROW_SLUGS = [
  "the-beyond-tomorrow-podcast-with-julian-issa-7bf16e9d",
  "the-beyond-tomorrow-podcast-with-julian-issa-b3acdfdd",
] as const;

const JULIAN_ISSA: PodcastEventPerson = {
  name: "Julian Issa",
  role: "Host, The Beyond Tomorrow Podcast",
  // Luma's raw avatar URLs answer binary/octet-stream, which the image proxy refuses; its resize path answers image/jpeg.
  photo: "https://images.lumacdn.com/cdn-cgi/image/format=auto,fit=cover,quality=85,width=144,height=144/uploads/4l/77c035d9-8c50-4ed6-aa1c-d97e0dc629e7.jpg",
  xHandle: "juliankissa",
};

const PANELISTS: PodcastEventPerson[] = [
  { name: "Ben Goertzel", role: "CEO, BGI Labs & SingularityNET", xHandle: "bengoertzel", photo: "https://pbs.twimg.com/profile_images/1104599021660696576/4D5iBfAi_400x400.png" },
  // Supplied by the team and served from this repo.
  { name: "Kai Zen Bickle", role: "Chief Ethics Officer, BGI Labs", xHandle: null, photo: "/images/events/panelists/kai-zen-bickle.webp" },
  { name: "Catherine McMillan", role: "COO, The AI Collective", xHandle: null, photo: "https://images.lumacdn.com/cdn-cgi/image/format=auto,fit=cover,quality=85,width=144,height=144/avatars/zw/ace89a24-726e-4c53-9227-542601345b7d" },
  { name: "Joscha Bach", role: "Executive Director, California Institute for Machine Consciousness", xHandle: "plinz", photo: "https://pbs.twimg.com/profile_images/1924626291078389760/CXMHFvej_400x400.jpg" },
];

export const PODCAST_EVENTS: readonly PodcastEvent[] = [
  {
    // Keeps the key every panel response is already stored under.
    formKey: "sf-tech-week-2026-live",
    podcastSlugs: BEYOND_TOMORROW_SLUGS,
    path: "live",
    shortPath: "/d/beyond-tomorrow",
    mode: "live",
    kicker: "SF Tech Week · Live recording",
    title: "Beyond Tomorrow x The AI Collective: Live",
    date: "Thursday, October 8",
    time: "6 to 9 PM",
    where: "VibeShack Studios, San Francisco",
    endsAt: "2026-10-09T04:00:00Z",
    art: "/images/events/beyond-tomorrow-ai-collective-live.webp",
    artAlt: "The Beyond Tomorrow Podcast x The AI Collective, Live at SF Tech Week",
    showName: "Beyond Tomorrow",
    onStage: [JULIAN_ISSA, ...PANELISTS],
    askHeading: "Ask the panel",
    askPlaceholder: "What would you ask Ben, Kai Zen, Catherine or Joscha?",
    askButton: "Ask the panel",
    questionTargets: [
      { value: "The whole panel" },
      ...PANELISTS.map((p) => ({ value: p.name })),
      { value: JULIAN_ISSA.name, chip: `${JULIAN_ISSA.name} (host)` },
    ],
    questionSaved: "Your question is in. The panel team sees it now.",
  },
  {
    formKey: "yampolskiy-israetel-debate",
    podcastSlugs: BEYOND_TOMORROW_SLUGS,
    path: "events/yampolskiy-israetel-debate",
    shortPath: "/d/beyond-tomorrow-debate",
    mode: "ahead",
    kicker: "Debate · Questions in advance",
    title: "Roman Yampolskiy vs Mike Israetel, moderated by Julian Issa",
    date: "Sunday, October 11",
    time: null,
    where: null,
    // The end of Sunday in San Francisco, until a start time is set.
    endsAt: "2026-10-12T07:00:00Z",
    // Both debaters' X photos in two tones, fading into each other.
    art: "/images/events/yampolskiy-israetel-debate.webp",
    artAlt: "Roman Yampolskiy and Mike Israetel",
    showName: "Beyond Tomorrow",
    onStage: [
      { ...JULIAN_ISSA, role: "Moderator, host of The Beyond Tomorrow Podcast" },
      { name: "Roman Yampolskiy", role: "AI safety researcher, University of Louisville", xHandle: "romanyam", photo: "https://pbs.twimg.com/profile_images/1803853599837163523/KaW52Ey9_400x400.jpg" },
      { name: "Mike Israetel", role: "Co-founder, Renaissance Periodization", xHandle: "misraetel", photo: "https://pbs.twimg.com/profile_images/2104005819079475201/oVXCVtvl_400x400.jpg" },
    ],
    askHeading: "Send a question ahead of the debate",
    askPlaceholder: "What should Roman and Mike answer?",
    askButton: "Send a question",
    questionTargets: [
      { value: "Both debaters", chip: "Both" },
      { value: "Roman Yampolskiy" },
      { value: "Mike Israetel" },
      { value: JULIAN_ISSA.name, chip: `${JULIAN_ISSA.name} (moderator)` },
    ],
    questionSaved: "Your question is in. The team reads it before the debate.",
  },
];

export const PANEL_INVOLVEMENT = [
  { id: "sponsor", label: "Sponsor the show" },
  { id: "guest", label: "Be a guest" },
  { id: "partner", label: "Partner or collaborate" },
  { id: "listener", label: "Just here for the conversation" },
] as const;

export type PanelInvolvementId = (typeof PANEL_INVOLVEMENT)[number]["id"];

export function podcastEventByFormKey(formKey: string | null | undefined): PodcastEvent | null {
  return PODCAST_EVENTS.find((e) => e.formKey === formKey) ?? null;
}

/** This show's event at that key, or null (an unknown key, or another show's event). */
export function podcastEventFor(slug: string | null | undefined, formKey: string | null | undefined): PodcastEvent | null {
  const event = podcastEventByFormKey(formKey);
  return event && slug && event.podcastSlugs.includes(slug) ? event : null;
}

/** This show's event whose form lives at `path` (`live`, `events/<formKey>`), or null. */
export function podcastEventAtPath(slug: string | null | undefined, path: string): PodcastEvent | null {
  return PODCAST_EVENTS.find((e) => e.path === path && !!slug && e.podcastSlugs.includes(slug)) ?? null;
}

/** The show's next event that is not over yet: the one the podcast page's banner shows. */
export function nextPodcastEvent(slug: string | null | undefined, now: Date): PodcastEvent | null {
  if (!slug) return null;
  return (
    PODCAST_EVENTS.filter((e) => e.podcastSlugs.includes(slug) && Date.parse(e.endsAt) > now.getTime()).sort(
      (a, b) => Date.parse(a.endsAt) - Date.parse(b.endsAt),
    )[0] ?? null
  );
}

/** Whether a response may address this question to `value` (one of the event's chips). */
export function isQuestionTarget(event: PodcastEvent, value: string): boolean {
  return event.questionTargets.some((t) => t.value === value);
}
