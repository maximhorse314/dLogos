// Polls for /polls and /polls/<slug>. The Joe Rogan Experience carries four public polls (its
// top one open, three decided: the real DB allows one open poll per subject), so its top poll has
// three related; one poll each on a speaker (John Carmack) and a nomination (JRE x John Carmack);
// one hidden and one draft that no public read may return.
//
// In the real DB the `poll_votes_sync_counts` trigger keeps `votes_count` on polls and options.
// The demo has no triggers, so the counts below are derived from the vote rows, never typed.
// Maya, the demo's signed-in fan, has voted on the top poll.
import { IDS, seqId } from "./ids";
import type { Row } from "../store";

type Voter = string | { anon: string };
type OptionSpec = { label: string; profile?: string; podcast?: string; winner?: boolean; voters: Voter[] };
type PollSpec = {
  slug: string;
  question: string;
  stake: string;
  kind: "guest" | "format" | "cause";
  archetype: string;
  subject: { podcast: string } | { speaker: string } | { nomination: string };
  status: "open" | "decided" | "hidden" | "draft";
  categories: string[];
  openedAt: string;
  decided?: { at: string; outcome: string };
  options: OptionSpec[];
};

/** One browser that voted signed out on three polls. */
const ANON = { anon: "demo-anon-fan-0001" };
/** The JRE x John Carmack nomination (podcast_nomination_metadata, fixtures/nominationContent.ts). */
const JRE_CARMACK = seqId(601, 1);

/** Exported for the polls test (services/__tests__/pglite/polls.pglite.ts). */
export const DEMO_POLL_SLUGS = {
  top: "who-should-joe-rogan-book-next-d3p001",
  speaker: "which-show-should-john-carmack-go-on-next-d3p005",
  nomination: "what-should-joe-rogan-ask-john-carmack-first-d3p006",
  hidden: "should-acquired-cover-a-chip-company-next-d3p007",
  draft: "which-show-should-sam-altman-go-on-next-d3p008",
} as const;

const SPECS: PollSpec[] = [
  {
    slug: DEMO_POLL_SLUGS.top,
    question: "Who should Joe Rogan book next?",
    stake: "The guest fans back most goes to the top of the show's request list.",
    kind: "guest",
    archetype: "who_next",
    subject: { podcast: IDS.podcastJre },
    status: "open",
    categories: ["ai", "software"],
    openedAt: "2026-10-05T14:00:00Z",
    options: [
      { label: "John Carmack", profile: IDS.profCarmack, voters: [IDS.voterMaya, IDS.voterDev, ANON] },
      { label: "Jensen Huang", profile: IDS.profJensen, voters: [IDS.voterSofia, IDS.voterTom] },
      { label: "Neil deGrasse Tyson", profile: IDS.profTyson, voters: [IDS.voterAisha] },
      { label: "Someone outside tech", voters: [IDS.voterLiam] },
    ],
  },
  {
    slug: "which-format-should-the-joe-rogan-experience-try-next-d3p002",
    question: "Which format should The Joe Rogan Experience try next?",
    stake: "The winning format gets a one-off episode.",
    kind: "format",
    archetype: "format_next",
    subject: { podcast: IDS.podcastJre },
    status: "decided",
    categories: ["software"],
    openedAt: "2026-09-01T14:00:00Z",
    decided: { at: "2026-09-20T14:00:00Z", outcome: "A live show with an audience is on the calendar." },
    options: [
      { label: "A live show with an audience", winner: true, voters: [IDS.voterNina, IDS.voterMarcus, IDS.voterMaya] },
      { label: "A two-guest debate", voters: [IDS.voterDev] },
      { label: "A listener Q&A", voters: [] },
    ],
  },
  {
    slug: "which-past-guest-should-joe-rogan-bring-back-d3p003",
    question: "Which past guest should Joe Rogan bring back?",
    stake: "The show books the returning guest fans pick.",
    kind: "guest",
    archetype: "bring_back",
    subject: { podcast: IDS.podcastJre },
    status: "decided",
    categories: ["ai", "crypto"],
    openedAt: "2026-08-10T14:00:00Z",
    decided: { at: "2026-08-30T14:00:00Z", outcome: "Sam Altman is coming back." },
    options: [
      { label: "Sam Altman", profile: IDS.profAltman, winner: true, voters: [IDS.voterSofia, ANON] },
      { label: "Vitalik Buterin", profile: IDS.profVitalik, voters: [] },
    ],
  },
  {
    slug: "which-topic-should-joe-rogan-go-deepest-on-d3p004",
    question: "Which topic should Joe Rogan go deepest on?",
    stake: "The topic gets a full episode of its own.",
    kind: "format",
    archetype: "topic_depth",
    subject: { podcast: IDS.podcastJre },
    status: "decided",
    categories: ["space"],
    openedAt: "2026-07-15T14:00:00Z",
    decided: { at: "2026-08-01T14:00:00Z", outcome: "A space episode is in the works." },
    options: [
      { label: "Space and the cosmos", winner: true, voters: [IDS.voterAisha] },
      { label: "Health and fitness", voters: [] },
    ],
  },
  {
    slug: DEMO_POLL_SLUGS.speaker,
    question: "Which show should John Carmack go on next?",
    stake: "Fans send the pick to the show.",
    kind: "guest",
    archetype: "which_show",
    subject: { speaker: IDS.profCarmack },
    status: "open",
    categories: ["software", "ai"],
    openedAt: "2026-10-08T14:00:00Z",
    options: [
      { label: "Lex Fridman Podcast", podcast: IDS.podcastLexFridman, voters: [IDS.voterTom, IDS.voterNina] },
      { label: "Acquired", podcast: IDS.podcastAcquired, voters: [ANON] },
      { label: "All-In", podcast: IDS.podcastAllIn, voters: [] },
    ],
  },
  {
    slug: DEMO_POLL_SLUGS.nomination,
    question: "What should Joe Rogan ask John Carmack first?",
    stake: "The top question opens the episode if it is booked.",
    kind: "format",
    archetype: "first_question",
    subject: { nomination: JRE_CARMACK },
    status: "open",
    categories: ["software"],
    openedAt: "2026-10-10T14:00:00Z",
    options: [
      { label: "The years building Quake", voters: [IDS.voterMarcus] },
      { label: "His road to AGI", voters: [IDS.voterLiam] },
      { label: "Rockets at Armadillo", voters: [] },
    ],
  },
  {
    slug: DEMO_POLL_SLUGS.hidden,
    question: "Should Acquired cover a chip company next?",
    stake: "Hidden by an admin.",
    kind: "format",
    archetype: "format_next",
    subject: { podcast: IDS.podcastAcquired },
    status: "hidden",
    categories: ["hardware"],
    openedAt: "2026-10-02T14:00:00Z",
    options: [
      { label: "Yes", voters: [] },
      { label: "No", voters: [] },
    ],
  },
  {
    slug: DEMO_POLL_SLUGS.draft,
    question: "Which show should Sam Altman go on next?",
    stake: "Held as a draft until an admin publishes it.",
    kind: "guest",
    archetype: "which_show",
    subject: { speaker: IDS.profAltman },
    status: "draft",
    categories: ["ai"],
    openedAt: "2026-10-12T14:00:00Z",
    options: [
      { label: "All-In", podcast: IDS.podcastAllIn, voters: [] },
      { label: "Huberman Lab", podcast: IDS.podcastHubermanLab, voters: [] },
    ],
  },
];

const count = (option: OptionSpec) => option.voters.length;

export const polls: Row[] = SPECS.map((p, i) => ({
  id: seqId(1201, i + 1),
  subject_nomination_id: "nomination" in p.subject ? p.subject.nomination : null,
  subject_speaker_id: "speaker" in p.subject ? p.subject.speaker : null,
  subject_podcast_id: "podcast" in p.subject ? p.subject.podcast : null,
  subject_topic_id: null,
  slug: p.slug,
  kind: p.kind,
  archetype: p.archetype,
  question: p.question,
  stake: p.stake,
  categories: p.categories,
  status: p.status,
  opened_at: p.openedAt,
  hidden_at: p.status === "hidden" ? "2026-10-03T09:00:00Z" : null,
  hidden_by: null,
  edited_at: null,
  edited_by: null,
  decided_at: p.decided?.at ?? null,
  decided_by: null,
  outcome: p.decided?.outcome ?? null,
  source: "admin",
  generation_id: null,
  evidence: [],
  model_meta: {},
  needs_link: false,
  votes_count: p.options.reduce((sum, o) => sum + count(o), 0),
  created_at: p.openedAt,
  updated_at: p.decided?.at ?? p.openedAt,
}));

export const pollOptions: Row[] = SPECS.flatMap((p, i) =>
  p.options.map((o, j) => ({
    id: seqId(1202, (i + 1) * 10 + j + 1),
    poll_id: seqId(1201, i + 1),
    position: j + 1,
    label: o.label,
    option_podcast_id: o.podcast ?? null,
    option_profile_id: o.profile ?? null,
    option_cause_id: null,
    votes_count: count(o),
    is_winner: o.winner ?? false,
    created_at: p.openedAt,
  })),
);

/** A vote an hour apart per poll, so the newest-first voter faces have one order. */
export const pollVotes: Row[] = SPECS.flatMap((p, i) =>
  p.options.flatMap((o, j) => o.voters.map((voter) => ({ voter, optionId: seqId(1202, (i + 1) * 10 + j + 1) }))).map(({ voter, optionId }, k) => ({
    id: seqId(1203, (i + 1) * 100 + k + 1),
    poll_id: seqId(1201, i + 1),
    option_id: optionId,
    profile_id: typeof voter === "string" ? voter : null,
    anon_id: typeof voter === "string" ? null : voter.anon,
    created_at: new Date(Date.parse(p.openedAt) + (k + 1) * 3_600_000).toISOString(),
  })),
);
