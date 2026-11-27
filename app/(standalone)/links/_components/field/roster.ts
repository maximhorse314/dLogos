/**
 * The five participants of the discourse market, as the vision page's field
 * shows them (`prototypes/vision-2/components/{fieldLogic,data}.ts`): same
 * colours, same labels, same people in each vortex. Nothing here is a claim:
 *
 *  - Speakers are the checked-in public-figure portraits under public/faces.
 *  - Shows are real podcasts from the landing's prod snapshot.
 *  - Fans are the checked-in illustrative fan portraits (not real fans).
 *  - Beneficiaries are real every.org organisations.
 *  - Sponsors carry a glyph, never a brand: no sponsor has signed, and a logo
 *    would claim one had.
 *
 * `anchor` places each orb on /links: which side of the card (-1 left, 1
 * right), and where in that margin as fractions of its width and the
 * viewport's height.
 */

import { WALL_SHOWS } from "@/lib/landing/data";
import { artThumb, img } from "@/lib/landing/imageUrls";
import type { VortexMark } from "./vortexLogic";
import { NODE_COLORS, type RGB } from "./nodeColors";

export type { RGB };

export interface FieldNode {
  label: string;
  /** Mark colour, as on the vision page. */
  c: RGB;
  marks: VortexMark[];
  anchor: { side: -1 | 1; x: number; y: number };
}

/**
 * Every mark is in the DOM from the moment the field mounts (they spiral out
 * of the orb on hover), so each image is a small square from the optimizer:
 * the raw portraits alone are 772 KB.
 */
const thumb = (src: string) => `/_next/image?url=${encodeURIComponent(src)}&w=128&q=75`;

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

const everyOrgLogo = (assetId: string) =>
  img(
    `https://res.cloudinary.com/everydotorg/image/upload/c_lfill,w_96,h_96,dpr_2/c_crop,ar_1:1/q_auto,f_auto,fl_progressive/${assetId}`,
  );

const SPEAKERS: VortexMark[] = SPEAKER_FACES.map((f) => ({ kind: "speaker", name: f.name, image: thumb(`/faces/${f.file}`) }));

const SHOWS: VortexMark[] = WALL_SHOWS.slice(0, 10).map((w) => ({
  kind: "show",
  name: w.name,
  image: thumb(artThumb(w.imageUrl, 160)),
}));

const FANS: VortexMark[] = ["fans_1", "fans_2", "fans_3", "fans_4", "fans_5", "Fans1", "Fans2", "Fans3"].map((f, i) => ({
  kind: "fan",
  name: `Fan ${i + 1}`,
  image: thumb(`/faces/${f}.png`),
}));

const BENEFICIARIES: VortexMark[] = [
  { name: "Khan Academy", id: "faja_profile/k03uzk9k9yj2ancqoelm" },
  { name: "Wikimedia Foundation", id: "profile_pics/mfyks8bndfkpbdoswgea" },
  { name: "Center for AI Safety", id: "profile_pics/xj3tt9jzlxxo6q5fj4we" },
  { name: "Electronic Frontier Foundation", id: "faja_profile/y8fhgkj9yzfln60ssjfn" },
  { name: "charity: water", id: "faja_profile/yj2eeoz96ypvdudhb5wk" },
  { name: "Project Drawdown", id: "faja_profile/pexswsxmfnhheqyli3kr" },
].map((o) => ({ kind: "beneficiary", name: o.name, image: thumb(everyOrgLogo(o.id)) }));

const SPONSORS: VortexMark[] = [
  { kind: "sponsor", name: "Sponsor", image: null, glyph: "handshake" },
  { kind: "sponsor", name: "Sponsor", image: null, glyph: "megaphone" },
  { kind: "sponsor", name: "Sponsor", image: null, glyph: "building" },
  { kind: "sponsor", name: "Sponsor", image: null, glyph: "tag" },
];

/** Speaker gold, show violet, fans teal, beneficiary blue, sponsor coral. */
export const FIELD_NODES: FieldNode[] = [
  { label: "Speakers", c: NODE_COLORS.speaker, marks: SPEAKERS, anchor: { side: -1, x: 0.56, y: 0.2 } },
  { label: "Shows", c: NODE_COLORS.show, marks: SHOWS, anchor: { side: 1, x: 0.5, y: 0.3 } },
  { label: "Fans", c: NODE_COLORS.fans, marks: FANS, anchor: { side: -1, x: 0.42, y: 0.5 } },
  { label: "Beneficiaries", c: NODE_COLORS.beneficiary, marks: BENEFICIARIES, anchor: { side: 1, x: 0.56, y: 0.68 } },
  { label: "Sponsors", c: NODE_COLORS.sponsor, marks: SPONSORS, anchor: { side: -1, x: 0.58, y: 0.8 } },
];
