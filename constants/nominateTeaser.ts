/**
 * Who the nominate pair stage's empty sockets rotate through (the "teaser"):
 * the landing hero, the "Start a nomination" modal and /nominate.
 *
 * Hand-picked well-known people, never whoever one campaign pushed hardest that
 * week (that is how an unknown ended up leading the rotation). Each carries a
 * good photo from public/faces and the show we would most like to show them
 * on. Everything else comes from the database at request time
 * (services/nominateTeaser): the person's real profile, and a REAL nomination,
 * because the teaser's "Vote now" casts a vote. A person with no profile or no
 * nomination in that database is left out rather than invented.
 */
export interface TeaserPerson {
  /** Matched against profiles.first_name + last_name (case and accents ignored). */
  name: string;
  /** Same-origin, so no proxy. */
  face: string;
  /** The show to pair them with, by name (slugs differ between databases). */
  show: string;
}

export const TEASER_PEOPLE: TeaserPerson[] = [
  { name: "Sam Altman", face: "/faces/sam_altman.jpg", show: "The Joe Rogan Experience" },
  { name: "Dario Amodei", face: "/faces/dario_amodei.jpg", show: "All-In with Chamath, Jason, Sacks & Friedberg" },
  { name: "Zendaya", face: "/faces/zendaya.JPG", show: "Call Her Daddy" },
  { name: "Joe Rogan", face: "/faces/joe_rogan.jpg", show: "This Past Weekend w/ Theo Von" },
  { name: "Alexandria Ocasio-Cortez", face: "/faces/aoc.jpg", show: "The Tucker Carlson Show" },
  { name: "Timothée Chalamet", face: "/faces/timothee.jpg", show: "Armchair Expert with Dax Shepard" },
  { name: "LeBron James", face: "/faces/lebron.jpeg", show: "The Mel Robbins Podcast" },
  { name: "Bill Gates", face: "/faces/gates.jpg", show: "The Daily" },
  { name: "Mark Cuban", face: "/faces/mark_cuban.jpg", show: "My First Million" },
  { name: "Satya Nadella", face: "/faces/satya_nadella.jpg", show: "Lex Fridman Podcast" },
  { name: "Greta Thunberg", face: "/faces/greta.jpg", show: "Impaulsive with Logan Paul" },
  { name: "Barack Obama", face: "/faces/obama.jpg", show: "The Tim Dillon Show" },
  { name: "Brené Brown", face: "/faces/brene.jpg", show: "The Mel Robbins Podcast" },
  { name: "Michael Saylor", face: "/faces/michael_saylor.png", show: "The Joe Rogan Experience" },
  { name: "Pavel Durov", face: "/faces/pavel_durov.png", show: "The Joe Rogan Experience" },
  { name: "Yann LeCun", face: "/faces/yann_lecun.jpg", show: "Dwarkesh Podcast" },
  { name: "Bernie Sanders", face: "/faces/bernie.png", show: "We’re Not Kidding with Mehdi & Friends" },
];
