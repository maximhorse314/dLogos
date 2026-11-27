/**
 * WHAT A SHOW IS RAISING FOR — the causes drawn under its hero, keyed by podcast slug.
 *
 * Hardcoded on purpose: a curated strip for a sample page while the real beneficiary model
 * (`verified_organizations` + per-nomination beneficiaries) has no show-level list. A show not
 * listed here draws nothing. Org images live in `public/raising-for/` (self-hosted, pre-sized).
 *
 * `simulated` shows carry made-up pledge figures and backers (the testnet fans seeded for the
 * demo). They never render on production (`RaisingFor` checks the deployment host).
 */

export interface RaisingForBacker {
  name: string;
  photo: string;
  amountCents: number;
  hoursAgo: number;
}

export interface RaisingForCause {
  name: string;
  domain: string;
  url: string;
  logo: string;
  /** A wide photo for the card's top; omit to show the logo on `plate`. */
  cover?: string;
  /** CSS background for the card's top when there is no cover. */
  plate?: string;
  /** Why this show backs it (the sheet's lead line). */
  whyHere: string;
  about: string;
  raisedCents: number;
  goalCents: number;
  backerCount: number;
  /** Newest first. The card's ticker cycles the first five; the sheet lists them all. */
  backers: RaisingForBacker[];
}

export interface RaisingForShow {
  causes: RaisingForCause[];
  simulated: boolean;
}

/** The testnet fans seeded on Win-Win (`+winwinsim@example.com`), so the faces match its board. */
const FAN_PHOTOS: Record<string, string> = {
  "Maya Chen": "women/29",
  "Daniel Kim": "men/15",
  "Priya Shah": "women/33",
  "Luca Bianchi": "men/26",
  "Grace Wood": "women/20",
  "Omar Haddad": "men/31",
  "Freya Nilsson": "women/19",
  "Jonas Weber": "men/23",
  "Iris Tanaka": "women/24",
  "Ben Moreau": "men/13",
  "Esme Blake": "women/18",
  "Nikhil Rao": "men/29",
  "Clara Lund": "women/15",
  "Sam Cohen": "men/35",
  "Zara Ahmed": "women/38",
  "Ethan Ruiz": "men/17",
  "Hannah Okafor": "women/21",
  "Kai Mori": "men/24",
  "Lena Fischer": "women/26",
  "Arjun Iyer": "men/12",
  "Ruby Ward": "women/34",
  "Felix Novak": "men/18",
  "Sofia Rossi": "women/35",
  "Rohan Mehta": "men/34",
  "Ava Quinn": "women/13",
  "Marcus Silva": "men/27",
  "Tara Singh": "women/36",
  "Theo Hale": "men/37",
  "Ines Ferreira": "women/23",
  "Owen Price": "men/32",
  "Mila Novak": "women/31",
  "Hugo Costa": "men/20",
  "Chloe Dubois": "women/14",
  "Ravi Patel": "men/33",
  "Lucy Grant": "women/28",
};

function backer(name: keyof typeof FAN_PHOTOS, dollars: number, hoursAgo: number): RaisingForBacker {
  return {
    name,
    photo: `https://randomuser.me/api/portraits/${FAN_PHOTOS[name]}.jpg`,
    amountCents: dollars * 100,
    hoursAgo,
  };
}

const ANIMAL_EQUALITY: RaisingForCause = {
  name: "Animal Equality",
  domain: "animalequality.org",
  url: "https://animalequality.org",
  logo: "/raising-for/animal-equality-logo.png",
  cover: "/raising-for/animal-equality-cover.jpg",
  whyHere: "Liv's longest-running cause partner, and her clearest recent collaboration.",
  about:
    "An international animal-protection organization that investigates factory farms and slaughterhouses undercover, then turns what it finds into corporate and legislative campaigns in several countries.",
  raisedCents: 1_842_000,
  goalCents: 2_500_000,
  backerCount: 142,
  backers: [
    backer("Maya Chen", 50, 2),
    backer("Daniel Kim", 25, 5),
    backer("Priya Shah", 100, 9),
    backer("Luca Bianchi", 20, 14),
    backer("Grace Wood", 250, 24),
    backer("Omar Haddad", 40, 30),
    backer("Freya Nilsson", 75, 48),
  ],
};

const ACCOUNTABILITY_BOARD: RaisingForCause = {
  name: "The Accountability Board",
  domain: "accountabilityboard.org",
  url: "https://accountabilityboard.org",
  logo: "/raising-for/accountability-board-logo.png",
  plate: "radial-gradient(120% 90% at 20% 10%, #2a5ea8 0%, #13315c 45%, #0b2545 100%)",
  whyHere: "Liv personally donated to The Accountability Board in 2025.",
  about:
    "Tracks the animal-welfare and sustainability commitments the world's largest food companies have made, and engages them in public until those promises are kept.",
  raisedCents: 986_000,
  goalCents: 1_500_000,
  backerCount: 71,
  backers: [
    backer("Jonas Weber", 100, 1),
    backer("Iris Tanaka", 30, 6),
    backer("Ben Moreau", 50, 11),
    backer("Esme Blake", 20, 20),
    backer("Nikhil Rao", 150, 28),
    backer("Clara Lund", 25, 40),
    backer("Sam Cohen", 60, 72),
  ],
};

const HUMANE_LEAGUE: RaisingForCause = {
  name: "The Humane League",
  domain: "thehumaneleague.org",
  url: "https://thehumaneleague.org",
  logo: "/raising-for/humane-league-logo.png",
  cover: "/raising-for/humane-league-cover.jpg",
  whyHere: "Lines up with Liv's current focus on farm-animal welfare.",
  about:
    "Runs the corporate campaigns that have won hundreds of commitments to end the worst abuses of chickens and other farmed animals, and leads the Open Wing Alliance of groups worldwide.",
  raisedCents: 1_427_500,
  goalCents: 2_000_000,
  backerCount: 118,
  backers: [
    backer("Zara Ahmed", 35, 3),
    backer("Ethan Ruiz", 50, 4),
    backer("Hannah Okafor", 120, 8),
    backer("Kai Mori", 25, 13),
    backer("Lena Fischer", 75, 22),
    backer("Arjun Iyer", 40, 31),
    backer("Ruby Ward", 200, 50),
  ],
};

const GOOD_FOOD_INSTITUTE: RaisingForCause = {
  name: "The Good Food Institute",
  domain: "gfi.org",
  url: "https://gfi.org",
  logo: "/raising-for/good-food-institute-logo.png",
  cover: "/raising-for/good-food-institute-cover.jpg",
  whyHere: "The positive-sum, alternative-protein future Liv argues for.",
  about:
    "A nonprofit think tank speeding up alternative proteins (plant-based, cultivated and fermentation-made) through open-access research, policy work and support for scientists and founders.",
  raisedCents: 2_194_000,
  goalCents: 3_000_000,
  backerCount: 163,
  backers: [
    backer("Felix Novak", 250, 0.5),
    backer("Sofia Rossi", 60, 3),
    backer("Rohan Mehta", 100, 7),
    backer("Ava Quinn", 25, 12),
    backer("Marcus Silva", 500, 19),
    backer("Tara Singh", 40, 26),
    backer("Theo Hale", 75, 49),
  ],
};

const SHRIMP_WELFARE_PROJECT: RaisingForCause = {
  name: "Shrimp Welfare Project",
  domain: "shrimpwelfareproject.org",
  url: "https://www.shrimpwelfareproject.org",
  logo: "/raising-for/shrimp-welfare-project-logo.png",
  cover: "/raising-for/shrimp-welfare-project-cover.jpg",
  whyHere: "Some of the most measurable impact per dollar of any charity.",
  about:
    "Works with shrimp farmers and producers to bring in humane stunning and better farming practices, reaching billions of animals for very little money each.",
  raisedCents: 731_500,
  goalCents: 1_000_000,
  backerCount: 96,
  backers: [
    backer("Ines Ferreira", 20, 1),
    backer("Owen Price", 15, 4),
    backer("Mila Novak", 50, 10),
    backer("Hugo Costa", 10, 15),
    backer("Chloe Dubois", 30, 23),
    backer("Ravi Patel", 100, 34),
    backer("Lucy Grant", 25, 70),
  ],
};

export const RAISING_FOR_BY_PODCAST_SLUG: Record<string, RaisingForShow> = {
  "win-win-with-liv-boeree-faf693ba": {
    simulated: true,
    causes: [ANIMAL_EQUALITY, ACCOUNTABILITY_BOARD, HUMANE_LEAGUE, GOOD_FOOD_INSTITUTE, SHRIMP_WELFARE_PROJECT],
  },
};

export function raisingForOf(podcastSlug: string): RaisingForShow | null {
  return RAISING_FOR_BY_PODCAST_SLUG[podcastSlug] ?? null;
}
