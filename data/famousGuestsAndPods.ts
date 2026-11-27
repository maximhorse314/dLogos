export interface FamousGuest {
  name: string;
  image: string;
  x_handle: string;
}

export interface FamousPodcast {
  name: string;
  image: string;
  slug: string;
}

export const famousGuests: FamousGuest[] = [
  {
    name: "SAM ALTMAN",
    image: "/faces/sam_altman.jpg",
    x_handle: "@sama"
  },
  {
    name: "BARACK OBAMA",
    image: "/faces/obama.jpg",
    x_handle: "@BarackObama"
  },
  {
    name: "GRETA THUNBERG",
    image: "/faces/greta.jpg",
    x_handle: "@GretaThunberg"
  },
  {
    name: "BILL GATES",
    image: "/faces/gates.jpg",
    x_handle: "@BillGates"
  },
  {
    name: "VITALIK BUTERIN",
    image: "/faces/vitalik.jpg",
    x_handle: "@VitalikButerin"
  },
  {
    name: "MARK CUBAN",
    image: "/faces/mark_cuban.jpg",
    x_handle: "@mcuban"
  },
  {
    name: "LEBRON JAMES",
    image: "/faces/lebron.jpeg",
    x_handle: "@KingJames"
  },
  {
    name: "NEIL DEGRASSE TYSON",
    image: "/faces/neil.JPG",
    x_handle: "@neiltyson"
  },
  {
    name: "JORDAN PETERSON",
    image: "/faces/jordan_peterson.jpg",
    x_handle: "@jordanbpeterson"
  },
  {
    name: "JACK BLACK",
    image: "/faces/jack_black.jpg",
    x_handle: "@jackblack"
  }
];

export const famousPodcasts: FamousPodcast[] = [
  {
    name: "THE JOE ROGAN EXPERIENCE",
    image: "/podcasts/the_joe_rogan_experience.webp",
    slug: "the-joe-rogan-experience"
  },
  {
    name: "LEX FRIDMAN PODCAST",
    image: "/podcasts/lex_fridman_podcast.webp",
    slug: "lex-fridman-podcast"
  },
  {
    name: "HUBERMAN LAB",
    image: "/podcasts/huberman_lab.jpg",
    slug: "huberman-lab"
  },
  {
    name: "ALL-IN PODCAST",
    image: "/podcasts/all_in.jpg",
    slug: "all-in-with-chamath-jason-sacks-friedberg"
  },
  {
    name: "ARMCHAIR EXPERT",
    image: "/podcasts/arm_chair_expert.webp",
    slug: "armchair-expert-with-dax-shepard"
  },
  {
    name: "THE DAILY",
    image: "/podcasts/the_daily.webp",
    slug: "the-daily"
  },
  {
    name: "SMARTLESS",
    image: "/podcasts/smartless.webp",
    slug: "smartless"
  },
  {
    name: "CALL HER DADDY",
    image: "/podcasts/call_her_daddy.jpg",
    slug: "call-her-daddy"
  },
  {
    name: "PARDON MY TAKE",
    image: "/podcasts/pardon_my_take.webp",
    slug: "pardon-my-take"
  },
  {
    name: "BANKLESS",
    image: "/podcasts/bankless.png",
    slug: "bankless"
  }
];
