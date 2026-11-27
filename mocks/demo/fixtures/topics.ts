import type { Row } from "../store";
import { IDS, seqId } from "./ids";

// Topics for the Carmack/JRE nomination: statements + questions, with vote and
// comment rows in their own tables so get_topics_with_stats computes counts
// from live data (and phase-4 topic voting works with zero extra machinery).

interface TopicSpec {
  n: number;
  type: "statement" | "question";
  title: string;
  creatorId: string;
  source?: string;
  votes: string[]; // voter profile ids
  comments?: Array<{ authorId: string; text: string }>;
}

const SPECS: TopicSpec[] = [
  {
    n: 1,
    type: "statement",
    title: "AGI timelines: why Carmack thinks the first breakthroughs will come from small teams",
    creatorId: IDS.voterMaya,
    votes: [IDS.voterDev, IDS.voterSofia, IDS.voterTom, IDS.voterAisha, IDS.voterLiam],
    comments: [
      { authorId: IDS.voterDev, text: "His Keen Technologies bet is the most contrarian thing in AI right now." },
    ],
  },
  {
    n: 2,
    type: "statement",
    title: "The lost art of engine programming - what modern game devs gave up",
    creatorId: IDS.voterDev,
    votes: [IDS.voterMaya, IDS.voterMarcus, IDS.voterNina],
  },
  {
    n: 3,
    type: "statement",
    title: "Armadillo Aerospace: the decade of rockets nobody asks him about",
    creatorId: IDS.voterTom,
    source: "ai",
    votes: [IDS.voterSofia, IDS.voterLiam],
    comments: [
      { authorId: IDS.voterTom, text: "The failure stories are better than most success stories." },
      { authorId: IDS.voterMaya, text: "Agreed, this is the section I want most." },
    ],
  },
  {
    n: 4,
    type: "statement",
    title: "VR's broken promises - an insider's honest post-mortem of the Oculus years",
    creatorId: IDS.voterAisha,
    votes: [IDS.voterMarcus],
  },
  {
    n: 5,
    type: "question",
    title: "Would you ever open-source the Keen Technologies research the way you did the id engines?",
    creatorId: IDS.voterLiam,
    votes: [IDS.voterMaya, IDS.voterDev, IDS.voterTom, IDS.voterNina],
  },
  {
    n: 6,
    type: "question",
    title: "What did Meta get wrong about VR that a startup could still get right?",
    creatorId: IDS.voterSofia,
    votes: [IDS.voterAisha, IDS.voterMarcus],
    comments: [{ authorId: IDS.voterSofia, text: "The honest answer here would make headlines." }],
  },
  {
    n: 7,
    type: "question",
    title: "If you were 22 today, would you start in games, rockets, or AI?",
    creatorId: IDS.voterNina,
    source: "ai",
    votes: [IDS.voterLiam],
  },
];

const topics: Row[] = [];
const topicVotes: Row[] = [];
const topicComments: Row[] = [];

for (const spec of SPECS) {
  const topicId = seqId(301, spec.n);
  const createdAt = `2026-07-${String(9 + spec.n).padStart(2, "0")}T12:00:00Z`;
  topics.push({
    id: topicId,
    type: spec.type,
    title: spec.title,
    description: null,
    nomination_id: null,
    podcast_id: IDS.podcastJre,
    speaker_x_handle: "@id_aa_carmack",
    speaker_profile_id: IDS.profCarmack,
    source_url: null,
    creator_id: spec.creatorId,
    source: spec.source ?? "user",
    is_featured: false,
    created_at: createdAt,
    updated_at: createdAt,
  });
  spec.votes.forEach((voterId, i) => {
    topicVotes.push({
      id: seqId(401, spec.n * 100 + i),
      topic_id: topicId,
      voter_id: voterId,
      created_at: createdAt,
      updated_at: createdAt,
    });
  });
  (spec.comments ?? []).forEach((c, i) => {
    topicComments.push({
      id: seqId(501, spec.n * 100 + i),
      topic_id: topicId,
      author_id: c.authorId,
      content: c.text,
      parent_comment_id: null,
      created_at: createdAt,
      updated_at: createdAt,
    });
  });
}

export { topics, topicVotes, topicComments };
