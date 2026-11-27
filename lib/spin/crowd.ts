import type { SpinLanding } from "./types";

/**
 * The room a fan walks into after a yes: how many are in, a few faces, what
 * they are saying, the videos they left.
 *
 * EVERYTHING HERE IS SAMPLE DATA except a jackpot's count. Prod cannot fill
 * this screen yet: six of the eight live rooms have fewer than eight comments
 * and a fresh pairing has nobody at all, so the prototype stages the room the
 * product is aiming at. The fans are invented (names, stock faces), their
 * lines are written to a template and never attributed to a real person.
 * NOTHING ON SCREEN SAYS SO: the caption was cut as noise on review, so this
 * must not ship past the prototype as it stands. `count` on a jackpot is the
 * real production vote count.
 */

export interface CrowdFan {
  id: string;
  name: string;
  /** Stock face, proxied at render time. */
  imageUrl: string;
}

export interface CrowdComment {
  fan: CrowdFan;
  text: string;
}

export interface CrowdVideo {
  fan: CrowdFan;
  /** Seconds. */
  duration: number;
  /** One line under the tile, what the clip argues. */
  hook: string;
}

export interface Crowd {
  /** Fans already in, NOT counting the one looking at the screen. */
  count: number;
  /** True when the count is staged rather than read from production. */
  sampleCount: boolean;
  faces: CrowdFan[];
  comments: CrowdComment[];
  videos: CrowdVideo[];
}

const FAN_NAMES = [
  "Maya R.", "Jordan K.", "Priya S.", "Tomás G.", "Aisha B.", "Noah L.", "Hana M.", "Diego F.",
  "Zoe W.", "Kwame A.", "Lena P.", "Omar H.", "Ivy C.", "Mateo V.", "Sana Q.", "Finn O.",
  "Chloe D.", "Ravi N.", "Nora J.", "Andre T.", "Mei L.", "Sam E.", "Tess U.", "Idris Y.",
];

/** Stock portraits. The service serves ids 1 to 70. */
const FANS: CrowdFan[] = FAN_NAMES.map((name, i) => ({
  id: `fan-${i}`,
  name,
  imageUrl: `https://i.pravatar.cc/200?img=${(i * 3) % 70 + 1}`,
}));

/**
 * Fan lines. `{first}` is the guest's first name, `{room}` is the host when
 * the show has one clear host and the show's name otherwise. House register
 * even in a fan's mouth: no exclamation marks, no em dashes.
 */
const LINES = [
  "{first} with {room} is the episode I would send to everyone I know.",
  "Three hours, no edits. That is the only way to hear {first}.",
  "Ask {first} the question everyone else is too polite to ask.",
  "{room} would not let {first} dodge. That is the whole point.",
  "I would cancel plans for this.",
  "This pairing makes no sense and I need it.",
  "I have watched every {first} interview. None of them went here.",
  "Put them in a room and do not let anyone leave.",
  "I do not even agree with {first} and I would listen twice.",
  "The first ten minutes would be awkward. The next two hours would be gold.",
  "Make it a video episode. I need to see the faces.",
  "Somebody get this in front of {room}.",
  "Voted, shared, and told my mum.",
  "If this happens I am taking the day off.",
  "{first} has never had anyone push back the way {room} would.",
  "This is exactly what this site is for.",
  "The clips alone would run for a month.",
  "I want the long version. Do not cut a minute.",
  "Finally a guest who would make {room} work for it.",
  "Skip the origin story. Go straight to the hard part.",
];

const HOOKS = [
  "Why this has to be long form",
  "The one question I need asked",
  "I would pay to watch this live",
  "What every other interview missed",
  "My case in thirty seconds",
  "Why {room} is the right room",
];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A stable shuffle, so a landing always meets the same room. */
function pickFrom<T>(items: T[], count: number, seed: number): T[] {
  const pool = [...items];
  const out: T[] = [];
  let s = seed || 1;
  while (out.length < count && pool.length > 0) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out.push(pool.splice(s % pool.length, 1)[0]);
  }
  return out;
}

/** One clear host reads as a person; a panel or a company reads better as the show. */
export function roomName(landing: SpinLanding): string {
  const host = landing.show.host.trim();
  const onePerson = host.length > 0 && host.length <= 22 && !/[,&/]| and /i.test(host);
  return onePerson ? host : landing.show.name;
}

/** One row of the public signatures listing, as far as the room reads it. */
export interface SignatureRow {
  id?: string;
  display_name?: string | null;
  comment?: string | null;
  signer?: { image_url?: string | null } | null;
}

/** Rows the room shows at most. The listing is newest first. */
export const ROOM_ROWS = 30;

/**
 * The real room for a pairing, from its public signatures: the faces of who is
 * in (photo first), what they wrote, and how many there are. Nothing invented:
 * a pairing nobody has backed is an empty room, and the screen says to be the
 * first. Video clips stay empty until fan videos reach this listing.
 */
export function roomFromSignatures(rows: SignatureRow[], total: number): Crowd {
  const fans: CrowdFan[] = rows.map((r, i) => ({
    id: r.id ?? `fan-${i}`,
    name: (r.display_name ?? "").trim() || "A fan",
    // Raw: the hexagon avatar resolves bare filenames and proxies on its own.
    imageUrl: r.signer?.image_url ?? "",
  }));
  const withFace = fans.filter((f) => f.imageUrl);
  const faces = withFace.concat(fans.filter((f) => !f.imageUrl)).slice(0, 5);
  const comments = rows
    .map((r, i) => ({ fan: fans[i], text: (r.comment ?? "").trim() }))
    .filter((c) => c.text.length > 0);
  return { count: Math.max(total, rows.length), sampleCount: false, faces, comments, videos: [] };
}

export function crowdFor(landing: SpinLanding): Crowd {
  const seed = hash(landing.id);
  const first = landing.speaker.name.split(" ")[0];
  const room = roomName(landing);
  const fill = (text: string) => text.replace(/\{first\}/g, first).replace(/\{room\}/g, room);

  const real = landing.card.existing?.votes ?? null;
  const count = real ?? 6 + (seed % 43);

  const fans = pickFrom(FANS, 14, seed);
  const lines = pickFrom(LINES, 9, seed ^ 0x9e3779b9);
  const hooks = pickFrom(HOOKS, 5, seed ^ 0x51ed270b);

  return {
    count,
    sampleCount: real === null,
    faces: fans.slice(0, 5),
    comments: lines.map((text, i) => ({ fan: fans[i % fans.length], text: fill(text) })),
    videos: hooks.map((hook, i) => ({
      fan: fans[(i + 9) % fans.length],
      duration: 14 + ((seed >>> (i * 3)) % 38),
      hook: fill(hook),
    })),
  };
}

export interface CrowdPledge {
  fan: CrowdFan;
  /** Whole US dollars. */
  amount: number;
  /** The cause it went to, by display name. */
  cause: string;
}

export interface PledgeCrowd {
  /** Fans who have put money on this pairing. SAMPLE: pledging is not live anywhere yet. */
  backers: number;
  /** What they pledged between them, whole dollars. SAMPLE. */
  total: number;
  pledges: CrowdPledge[];
}

const PLEDGE_SIZES = [10, 25, 25, 50, 25, 100, 10, 50, 250, 25];

/**
 * Who has already put money on this pairing. ALL OF IT IS SAMPLE DATA: no
 * pledge exists in production. The first cause offered gets most of the
 * money, because that is the one every fan saw pre-selected.
 */
export function pledgeCrowdFor(landing: SpinLanding, causeNames: string[]): PledgeCrowd {
  const seed = hash(`${landing.id}:pledges`);
  const fans = pickFrom(FANS, 10, seed);
  const names = causeNames.length > 0 ? causeNames : ["a cause"];
  const pledges = fans.map((fan, i) => ({
    fan,
    amount: PLEDGE_SIZES[(seed + i * 7) % PLEDGE_SIZES.length],
    cause: names[i % 3 === 2 ? Math.min(names.length - 1, 1 + ((seed >>> i) % 2)) : 0],
  }));
  const backers = Math.max(pledges.length, Math.round(crowdFor(landing).count * 0.3));
  const shown = pledges.reduce((sum, p) => sum + p.amount, 0);
  // The rest of the backers pledge like the ones on screen do, on average.
  const total = Math.round((shown / pledges.length) * backers);
  return { backers, total, pledges };
}

export function clipClock(seconds: number): string {
  return `0:${String(Math.min(59, Math.max(0, Math.round(seconds)))).padStart(2, "0")}`;
}
