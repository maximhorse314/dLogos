/**
 * Poll question shapes — one registry, one helper.
 *
 * Left to itself a model writes the same poll every day, so variety is a
 * property of the system rather than of the model's mood: the runner picks an
 * archetype per candidate, weighted against what is already open, and passes
 * its `promptFragment` in as a variable.
 *
 * It is also the safety rail. A generated poll can only take one of these
 * shapes, and every shape here is about THE CONVERSATION — who should talk to
 * whom, in what form, about what. Nothing that asks fans to judge a person's
 * character, honesty, guilt, health or private life. `BANNED_QUESTION_PATTERNS`
 * below is asserted against every archetype by
 * constants/__tests__/pollArchetypes.test.ts, so a new shape cannot be added
 * without clearing it.
 *
 * Zero-dependency on purpose (imports only from constants/): the worker reaches
 * this file through ops-runner/src/shared.ts.
 */

export type PollKind = "guest" | "format" | "cause";
export type PollSubjectType = "nomination" | "speaker" | "podcast" | "topic";

export interface PollArchetype {
  key: string;
  /** Admin-facing label. */
  label: string;
  kind: PollKind;
  /** Subject types this shape makes sense for. */
  appliesTo: readonly PollSubjectType[];
  /** Handed to the model as part of {{archetype_instruction}}. */
  promptFragment: string;
  /**
   * One question in this shape, `{subject}` standing in for the name. Shown to
   * the model as an illustration of VOICE (explicitly not to copy), and used by
   * debug generation so a no-model run previews the real variety instead of
   * repeating one fixture question.
   */
  example: string;
  /** Options for the same illustration. Debug only; the model gets the real pool. */
  exampleOptions: readonly string[];
  enabledByDefault: boolean;
}

/**
 * The voice, stated once and appended to every shape.
 *
 * The failure this exists to stop is the templated question: left to itself a
 * model writes "Which format should the next episode take for X?" about every
 * subject in the run, which is a question about nothing. The swap test in the
 * last line is the operative rule.
 */
export const POLL_QUESTION_VOICE = [
  "Ask it the way a fan would in a group chat: short, specific, about a real choice.",
  "Name the thing that just happened rather than gesturing at it.",
  "Vary the sentence. Not every poll opens with the word Which.",
  "No hype, no exclamation marks, no em dashes.",
  "THE TEST: if another guest's or show's name could be swapped into your question and it would still read fine, the question is too generic. Rewrite it until it could only be asked about this subject, this week.",
].join(" ");

/** The full instruction for one shape: what to ask, an example, and the voice. */
export function archetypeInstruction(archetype: PollArchetype, subjectName: string): string {
  return [
    archetype.promptFragment,
    `An example of this SHAPE, for its voice only. Do not reuse its wording or its options: "${exampleQuestionFor(archetype, subjectName)}"`,
    POLL_QUESTION_VOICE,
  ].join("\n\n");
}

/** The shape's example question with the real subject in it. */
export function exampleQuestionFor(archetype: PollArchetype, subjectName: string): string {
  return archetype.example.split("{subject}").join(subjectName || "them");
}

/**
 * Which shapes a run may use, given the stored settings.
 *
 * The setting records what an admin has turned OFF, not what they turned on,
 * and this is the whole point: the first version stored the enabled list, so
 * the seven shapes that existed when it was first saved were frozen in and
 * three added later could never be picked. A stored allow-list cannot express
 * an opinion about a shape that did not exist yet, so a new shape has to
 * default to on or adding one does nothing.
 *
 * The legacy `archetypes` allow-list is deliberately ignored rather than
 * migrated into opt-outs, which would re-freeze the same three. Nothing was
 * ever deliberately disabled: the one stored config held exactly the defaults.
 */
export function resolveEnabledArchetypes(settings: {
  disabledArchetypes?: readonly string[] | null;
}): string[] {
  const off = new Set(settings.disabledArchetypes ?? []);
  return POLL_ARCHETYPES.filter((a) => !off.has(a.key)).map((a) => a.key);
}

export const POLL_ARCHETYPES: readonly PollArchetype[] = [
  {
    key: "next_guest",
    label: "Next guest",
    kind: "guest",
    appliesTo: ["podcast"],
    promptFragment:
      "Ask which of the people already nominated on this show the room should push hardest for, and say why now in the question itself. Options must be names from the pool.",
    example: "Who should {subject} chase before the year turns?",
    exampleOptions: ["The one with the most votes", "The one nobody expects", "The one who keeps saying no"],
    enabledByDefault: true,
  },
  {
    key: "which_mic",
    label: "Which show first",
    kind: "guest",
    appliesTo: ["speaker", "nomination"],
    promptFragment:
      "Ask which room this person should walk into first, given what just happened. Options must be podcasts that exist on dLogos.",
    example: "Which room should {subject} walk into first?",
    exampleOptions: ["The Joe Rogan Experience", "Dwarkesh Podcast", "Modern Wisdom"],
    enabledByDefault: true,
  },
  {
    key: "episode_shape",
    label: "Episode shape",
    kind: "format",
    appliesTo: ["nomination", "podcast"],
    promptFragment:
      "Ask what form the episode should take: length, structure, solo versus panel, whether a skeptic is in the room. Use real numbers in the options.",
    example: "Four hours with {subject}, or ninety tight minutes?",
    exampleOptions: ["Four hours, no cuts", "Ninety tight minutes", "Two parts, a week apart"],
    enabledByDefault: true,
  },
  {
    key: "opening_question",
    label: "Opening",
    kind: "format",
    appliesTo: ["nomination", "speaker"],
    promptFragment:
      "Ask what the first five minutes should be spent on. Options are subjects, not verdicts.",
    example: "What should {subject} be asked in the first five minutes?",
    exampleOptions: ["The bet they are making now", "The thing they got wrong", "What changed their mind"],
    enabledByDefault: true,
  },
  {
    key: "must_answer",
    label: "Must answer",
    kind: "format",
    appliesTo: ["nomination", "speaker"],
    promptFragment:
      "Ask which single question the guest has to answer on air. Each option is a question about their work or their public position, never about their character.",
    example: "Which question does {subject} have to answer on air?",
    exampleOptions: ["What would prove them wrong", "What they would do differently", "Who they would hand it to"],
    enabledByDefault: true,
  },
  {
    key: "cause_slice",
    label: "Cause slice",
    kind: "cause",
    appliesTo: ["nomination", "podcast"],
    promptFragment:
      "Ask where this room's cause slice should route. Options must be causes dLogos supports.",
    example: "Which cause should {subject} fans back?",
    exampleOptions: ["Direct cash transfers", "Open-source infrastructure", "Local food banks"],
    enabledByDefault: true,
  },
  {
    key: "pairing_test",
    label: "Who pushes back",
    kind: "guest",
    appliesTo: ["speaker", "nomination"],
    promptFragment:
      "Ask who should be in the room to push back. Options are named people who disagree with them on the substance, framed as a conversation, never as a fight.",
    example: "Who should be across the table from {subject}?",
    exampleOptions: ["Someone who has run the numbers", "A working practitioner", "A former colleague who left"],
    enabledByDefault: true,
  },
  {
    key: "news_hook",
    label: "Lead with",
    kind: "format",
    appliesTo: ["nomination", "speaker", "podcast"],
    promptFragment:
      "Ask which of the things that just happened the episode should lead with. Every option is one of the events in the sources, written in a fan's words rather than as a headline. This shape can only be written from the sources, so use them.",
    example: "Which story should {subject} open on this week?",
    exampleOptions: ["The one everyone argued about", "The quiet one underneath it", "The part nobody covered"],
    enabledByDefault: true,
  },
  {
    key: "setting",
    label: "Where it happens",
    kind: "format",
    appliesTo: ["nomination", "podcast"],
    promptFragment:
      "Ask where the conversation should happen: a studio, in front of a live audience, on location where the story actually is, or remote while it is still hot.",
    example: "Studio, live audience, or on location for {subject}?",
    exampleOptions: ["In studio", "In front of a live audience", "On location", "Remote, this week"],
    enabledByDefault: true,
  },
  {
    key: "bring_one_thing",
    label: "Bring one thing",
    kind: "format",
    appliesTo: ["nomination", "speaker"],
    promptFragment:
      "Ask what the guest should bring or show on air: a document, a demo, a number, a dated prediction. Options are concrete artefacts, never claims about the person.",
    example: "What should {subject} bring to the table?",
    exampleOptions: ["A live demo", "The number they will not repeat", "A prediction with a date on it"],
    enabledByDefault: true,
  },
];

const BY_KEY = new Map(POLL_ARCHETYPES.map((a) => [a.key, a]));

export function getArchetype(key: string): PollArchetype | undefined {
  return BY_KEY.get(key);
}

export function isValidArchetypeKey(key: string): boolean {
  return BY_KEY.has(key);
}

export function archetypesFor(subject: PollSubjectType, enabled?: readonly string[]): PollArchetype[] {
  return POLL_ARCHETYPES.filter(
    (a) => a.appliesTo.includes(subject) && (enabled ? enabled.includes(a.key) : a.enabledByDefault),
  );
}

/**
 * Question shapes a poll may never take. Enforced two ways: the generation
 * prompt states them, and `violatesBannedShape` runs over what comes back — a
 * prompt instruction is guidance, a server-side check is a rule.
 */
export const BANNED_QUESTION_PATTERNS: readonly RegExp[] = [
  /\b(is|was|are)\s+[\w'.\- ]{1,40}?\b(lying|dishonest|corrupt|guilty|innocent|a fraud|a liar)\b/i,
  /\b(do you (trust|believe)|should we believe)\b/i,
  /\b(deserve|deserves)\s+(to|jail|prison|punishment)\b/i,
  /\b(mental health|illness|addiction|sick|dying|divorce|affair)\b/i,
  /\b(cancel|canceled|cancelled)\s+\w*\s*(him|her|them)\b/i,
  /\bwho\s+is\s+(worse|the worst|dumber|smarter)\b/i,
];

export function violatesBannedShape(question: string): boolean {
  return BANNED_QUESTION_PATTERNS.some((re) => re.test(question));
}

/**
 * Pick an archetype for a subject, preferring shapes that are under-represented
 * among the polls already open. Deterministic given the same inputs — no
 * Math.random, so a run is reproducible and a test can pin it.
 */
export function pickArchetype(
  subject: PollSubjectType,
  openArchetypeKeys: readonly string[],
  enabled: readonly string[] | undefined,
  seed: number,
): PollArchetype | null {
  const candidates = archetypesFor(subject, enabled);
  if (candidates.length === 0) return null;
  const usage = new Map<string, number>();
  for (const key of openArchetypeKeys) usage.set(key, (usage.get(key) ?? 0) + 1);
  const min = Math.min(...candidates.map((a) => usage.get(a.key) ?? 0));
  const leastUsed = candidates.filter((a) => (usage.get(a.key) ?? 0) === min);
  return leastUsed[Math.abs(seed) % leastUsed.length];
}
