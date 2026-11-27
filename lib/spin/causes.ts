import raw from "./pool/spinCauses.json";
import type { SpinLane, SpinLanding } from "./types";

/**
 * Where a pledge goes. Every organization is a REAL nonprofit, read from
 * every.org's partner API on 2026-09-18 (`spinCauses.json`: name, EIN, logo
 * and profile are theirs, verbatim). Which one fits which category is an
 * EDITORIAL pairing made for this prototype. No organization here has agreed
 * to anything, nothing is collected, and in production the beneficiary is set
 * by the podcast or an admin, not picked from a list like this.
 */
export interface SpinCause {
  slug: string;
  /** The name a fan reads. every.org's legal-ish names run long, so a few are shortened. */
  name: string;
  logoUrl: string;
  profileUrl: string;
  /** One short line: what the money does. */
  line: string;
}

/** Short names and one-line purposes, written for the screen. Keyed by every.org slug. */
const DISPLAY: Record<string, { name?: string; line: string }> = {
  centerforaisafety: { line: "Research that keeps advanced AI safe." },
  eff: { name: "Electronic Frontier Foundation", line: "Civil liberties in a digital world." },
  cpj: { line: "Defends reporters who get locked up for reporting." },
  thefire: { name: "FIRE", line: "Defends free speech, whoever is speaking." },
  alifeinthearts: { name: "Entertainment Community Fund", line: "A safety net for people who work in the arts." },
  kiva: { line: "Small loans to people banks pass over." },
  "special-olympics": { line: "Sport for athletes with intellectual disabilities." },
  societyforscience: { name: "Society for Science", line: "Gets young scientists their first real lab." },
  planetary: { line: "Citizens paying for space science." },
  givedirectly: { line: "Cash, straight to people in extreme poverty." },
  nami: { line: "Support for people living with mental illness." },
  "doctors-without-borders": { name: "Doctors Without Borders", line: "Medical aid where it is needed most." },
  wikimediafoundation: { line: "Keeps Wikipedia free for everyone." },
  cleanaircatf: { line: "Climate technology and policy that scales." },
  "rainforest-trust": { line: "Buys and protects threatened rainforest." },
  "khan-academy": { line: "A free, world-class education for anyone." },
};

export const CAUSES: SpinCause[] = raw.orgs.map((org) => ({
  slug: org.slug,
  name: DISPLAY[org.slug]?.name ?? org.name,
  logoUrl: org.logoUrl,
  profileUrl: org.profileUrl,
  line: DISPLAY[org.slug]?.line ?? org.description,
}));

const bySlug = new Map(CAUSES.map((c) => [c.slug, c]));

/** The cause that opens pre-selected for a lane, then the alternates that lead the "change" row. */
export const LANE_CAUSES: Record<SpinLane, string[]> = {
  tech: ["centerforaisafety", "eff"],
  politics: ["cpj", "thefire"],
  culture: ["alifeinthearts", "wikimediafoundation"],
  comedy: ["alifeinthearts"],
  business: ["kiva", "givedirectly"],
  sports: ["special-olympics"],
  science: ["societyforscience", "planetary", "doctors-without-borders"],
};

const FALLBACK = "givedirectly";

/**
 * The causes for a pairing, best fit first. The guest's own lanes lead (a
 * pledge on Dario is about AI wherever he is booked), then the show's, then
 * everything else, so the first entry is the one to pre-select and the rest
 * are the alternatives, in a sensible order and with no repeats.
 */
export function causesFor(landing: SpinLanding): SpinCause[] {
  const lanes: SpinLane[] = [...(landing.speaker.lanes ?? []), ...(landing.card.lane ? [landing.card.lane] : []), ...(landing.show.lanes ?? [])];
  const order: string[] = [];
  const push = (slug: string) => {
    if (bySlug.has(slug) && !order.includes(slug)) order.push(slug);
  };
  // First choice of every matching lane before anyone's second choice.
  lanes.forEach((l) => push(LANE_CAUSES[l]?.[0] ?? ""));
  lanes.forEach((l) => (LANE_CAUSES[l] ?? []).slice(1).forEach(push));
  push(FALLBACK);
  CAUSES.forEach((c) => push(c.slug));
  return order.map((slug) => bySlug.get(slug) as SpinCause);
}

export function causeBySlug(slug: string): SpinCause | null {
  return bySlug.get(slug) ?? null;
}
