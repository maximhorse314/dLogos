/**
 * Rosters for the node vortexes, the hero teaser and the demo. Nothing here
 * is invented as a claim:
 *
 *  - Teaser pairs are real open nominations from the landing's prod snapshot.
 *  - Shows are real podcasts from the same snapshot.
 *  - Speakers are the checked-in public-figure portraits under public/faces,
 *    the same assets other prototypes use; only files with an unambiguous
 *    name (and tracked in git) are used, so every alt text names the right
 *    person and every face renders on a branch.
 *  - Fans are the checked-in illustrative fan portraits (not real fans).
 *  - Beneficiaries are real every.org organisations, logos from the partner
 *    API, the rows host-studio-4 already verified serve 200.
 *  - Sponsors carry a glyph, never a brand: no sponsor has signed, and a
 *    logo would claim one had. Coral is the colour because gold (speaker),
 *    violet (show), teal (fan), blue (beneficiary) and sky (boost) are all
 *    taken, and coral is the one warm hue absent from that map, so it cannot
 *    be misread as a pledge or a boost.
 *  - The demo's scattered asks are the REAL topics, questions and comments
 *    filed on the Saylor x Joe Rogan nomination (landing data.ts, prod pull).
 */

import { NOMINEES, SAYLOR_COMMENTS, SAYLOR_TOPICS, WALL_SHOWS } from "@/prototypes/delphi-landing/components/data";
import { artThumb, img } from "@/prototypes/delphi-landing/components/hooks";
import type { FieldNodeKey } from "./copy";
import type { VortexMark } from "./vortexLogic";

const SPEAKER_FACES: { name: string; file: string }[] = [
  { name: "Sam Altman", file: "sam_altman.jpg" },
  { name: "Dario Amodei", file: "dario_amodei.jpg" },
  { name: "Vitalik Buterin", file: "vitalik.jpg" },
  { name: "Barack Obama", file: "obama.jpg" },
  { name: "Alexandria Ocasio-Cortez", file: "aoc.jpg" },
  { name: "Jordan Peterson", file: "jordan_peterson.jpg" },
  { name: "Satya Nadella", file: "satya_nadella.jpg" },
  { name: "Yann LeCun", file: "yann_lecun.jpg" },
  { name: "Mark Cuban", file: "mark_cuban.jpg" },
  { name: "Bill Gates", file: "gates.jpg" },
  { name: "Brené Brown", file: "brene.jpg" },
  { name: "LeBron James", file: "lebron.jpeg" },
];

export const SPEAKERS: VortexMark[] = SPEAKER_FACES.map((f) => ({
  kind: "speaker",
  name: f.name,
  image: `/faces/${f.file}`,
}));

export const SHOWS: VortexMark[] = WALL_SHOWS.slice(0, 10).map((w) => ({
  kind: "show",
  name: w.name,
  image: artThumb(w.imageUrl, 160),
}));

export const FANS: VortexMark[] = ["fans_1", "fans_2", "fans_3", "fans_4", "fans_5", "Fans1", "Fans2", "Fans3"].map(
  (f, i) => ({ kind: "fan", name: `Fan ${i + 1}`, image: `/faces/${f}.png` })
);

const everyOrgLogo = (assetId: string) =>
  img(
    `https://res.cloudinary.com/everydotorg/image/upload/c_lfill,w_96,h_96,dpr_2/c_crop,ar_1:1/q_auto,f_auto,fl_progressive/${assetId}`
  );

export const BENEFICIARIES: VortexMark[] = [
  { name: "Khan Academy", id: "faja_profile/k03uzk9k9yj2ancqoelm" },
  { name: "Wikimedia Foundation", id: "profile_pics/mfyks8bndfkpbdoswgea" },
  { name: "Center for AI Safety", id: "profile_pics/xj3tt9jzlxxo6q5fj4we" },
  { name: "Electronic Frontier Foundation", id: "faja_profile/y8fhgkj9yzfln60ssjfn" },
  { name: "charity: water", id: "faja_profile/yj2eeoz96ypvdudhb5wk" },
  { name: "Project Drawdown", id: "faja_profile/pexswsxmfnhheqyli3kr" },
].map((o) => ({ kind: "beneficiary", name: o.name, image: everyOrgLogo(o.id) }));

export const SPONSORS: VortexMark[] = [
  { kind: "sponsor", name: "Sponsor", image: null, glyph: "handshake" },
  { kind: "sponsor", name: "Sponsor", image: null, glyph: "megaphone" },
  { kind: "sponsor", name: "Sponsor", image: null, glyph: "building" },
  { kind: "sponsor", name: "Sponsor", image: null, glyph: "tag" },
];

/** Which marks spiral out of which node. */
export const VORTEX_BY_NODE: Record<FieldNodeKey, VortexMark[]> = {
  speaker: SPEAKERS,
  show: SHOWS,
  fans: FANS,
  beneficiary: BENEFICIARIES,
  sponsor: SPONSORS,
};

export interface TeaserPair {
  speaker: string;
  speakerImage: string;
  show: string;
  showImage: string;
  votes: number;
  href: string;
}

/** The hero's cycling nomination cue: the six most-voted real open nominations. */
export const TEASER_PAIRS: TeaserPair[] = [...NOMINEES]
  .sort((a, b) => b.votes - a.votes)
  .slice(0, 6)
  .map((n) => ({
    speaker: n.name,
    speakerImage: img(n.imageUrl),
    show: n.showName,
    showImage: artThumb(n.showImageUrl, 160),
    votes: n.votes,
    href: n.href,
  }));

export type ChaosKind = "question" | "topic" | "voice" | "speaker" | "show";

export interface ChaosFragment {
  kind: ChaosKind;
  text: string;
  /** A mark to render instead of a text chip. */
  mark?: VortexMark;
  votes?: number;
}

const saylor = NOMINEES.find((n) => n.handle === "saylor") ?? NOMINEES[0];

/** The demo's structured result: one real nomination and its real asks. */
export const CHAOS_NOMINATION = {
  speaker: { name: saylor.name, image: img(saylor.imageUrl) },
  show: { name: saylor.showName, image: artThumb(saylor.showImageUrl, 160) },
  votes: saylor.votes,
  href: saylor.href,
  questions: SAYLOR_TOPICS.filter((t) => t.kind === "question").map((t) => ({ text: t.title, votes: t.votes })),
  topics: SAYLOR_TOPICS.filter((t) => t.kind === "topic").map((t) => ({ text: t.title, votes: t.votes })),
  voices: SAYLOR_COMMENTS.map((c) => ({ name: c.name, text: c.comment })),
};

/** Everything the demo scatters: the same asks, plus faces and shows for texture. */
export const CHAOS_FRAGMENTS: ChaosFragment[] = [
  ...CHAOS_NOMINATION.questions.map((q) => ({ kind: "question" as const, text: q.text, votes: q.votes })),
  ...CHAOS_NOMINATION.topics.map((t) => ({ kind: "topic" as const, text: t.text, votes: t.votes })),
  ...CHAOS_NOMINATION.voices.map((v) => ({ kind: "voice" as const, text: v.text })),
  ...SPEAKERS.slice(0, 5).map((m) => ({ kind: "speaker" as const, text: m.name, mark: m })),
  ...SHOWS.slice(0, 4).map((m) => ({ kind: "show" as const, text: m.name, mark: m })),
];
