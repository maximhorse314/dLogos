// Mock data for Dialogue Shaper prototype

export interface MockGuest {
  id: string;
  name: string;
  role: string;
  bio: string;
  votes: number;
  image: string;
  x_handle: string;
}

export interface MockPodcast {
  id: string;
  name: string;
  description: string;
  votes: number;
  image: string;
}

export interface MockQuestion {
  id: string;
  question: string;
  user: string;
  amount: number;
  vote_count: number;
}

export interface MockPledge {
  id: string;
  user: string;
  amount: number;
  time: string;
}

export const mockGuests: MockGuest[] = [
  {
    id: "1",
    name: "Sam Altman",
    role: "OpenAI CEO",
    bio: "CEO of OpenAI, former president of Y Combinator, and prominent figure in AI development",
    votes: 1455,
    image: "/faces/sam_altman.jpg",
    x_handle: "@sama"
  },
  {
    id: "2",
    name: "Vitalik Buterin",
    role: "Ethereum Co-founder",
    bio: "Co-founder of Ethereum and prominent blockchain researcher",
    votes: 1342,
    image: "/faces/vitalik.jpg",
    x_handle: "@VitalikButerin"
  },
  {
    id: "3",
    name: "AOC",
    role: "U.S. Representative",
    bio: "Representative for New York's 14th congressional district and progressive political leader",
    votes: 1289,
    image: "/faces/aoc.jpg",
    x_handle: "@AOC"
  },
  {
    id: "4",
    name: "Satya Nadella",
    role: "Microsoft CEO",
    bio: "CEO of Microsoft, leading the company's transformation and AI initiatives",
    votes: 1156,
    image: "/faces/satya_nadella.jpg",
    x_handle: "@satyanadella"
  },
  {
    id: "5",
    name: "Beyoncé",
    role: "Artist & Entrepreneur",
    bio: "Multi-award winning artist, cultural icon, and business leader",
    votes: 2104,
    image: "/faces/beyonce.jpg",
    x_handle: "@Beyonce"
  },
  {
    id: "6",
    name: "Barack Obama",
    role: "44th U.S. President",
    bio: "Former President of the United States and bestselling author",
    votes: 3456,
    image: "/faces/obama.jpg",
    x_handle: "@BarackObama"
  },
  {
    id: "7",
    name: "Naomi Osaka",
    role: "Tennis Champion",
    bio: "Professional tennis player and mental health advocate",
    votes: 987,
    image: "/faces/naomi_osaka.jpg",
    x_handle: "@naomiosaka"
  },
  {
    id: "8",
    name: "Jordan Peterson",
    role: "Clinical Psychologist",
    bio: "Clinical psychologist, professor, and author",
    votes: 1567,
    image: "/faces/jordan_peterson.jpg",
    x_handle: "@jordanbpeterson"
  }
];

export const mockPodcasts: MockPodcast[] = [
  {
    id: "1",
    name: "The Daily",
    description: "This is how the news should sound. Twenty minutes a day, five days a week, hosted by Michael Barbaro and powered by New York Times journalism.",
    votes: 450,
    image: "/podcasts/the_daily.webp"
  },
  {
    id: "2",
    name: "The Joe Rogan Experience",
    description: "The official podcast of comedian Joe Rogan. Conversations with a diverse range of guests.",
    votes: 2847,
    image: "/podcasts/the_joe_rogan_experience.webp"
  },
  {
    id: "3",
    name: "Lex Fridman Podcast",
    description: "Conversations about science, technology, history, philosophy and the nature of intelligence, consciousness, love, and power.",
    votes: 1923,
    image: "/podcasts/lex_fridman_podcast.webp"
  },
  {
    id: "4",
    name: "SmartLess",
    description: "Jason Bateman, Sean Hayes, Will Arnett surprise each other with new guests every week.",
    votes: 1245,
    image: "/podcasts/smartless.webp"
  },
  {
    id: "5",
    name: "Huberman Lab",
    description: "Science-based tools for everyday life. Hosted by Dr. Andrew Huberman, a neuroscientist and professor at Stanford.",
    votes: 1678,
    image: "/podcasts/huberman_lab.jpg"
  },
  {
    id: "6",
    name: "All-In",
    description: "Four tech besties discussing the week in tech, business, politics, and science.",
    votes: 1534,
    image: "/podcasts/all_in.jpg"
  },
  {
    id: "7",
    name: "Call Her Daddy",
    description: "A raw, unfiltered podcast about relationships, sex, and life.",
    votes: 892,
    image: "/podcasts/call_her_daddy.jpg"
  },
  {
    id: "8",
    name: "Pod Save America",
    description: "Four former aides to President Obama discuss politics and policy.",
    votes: 1156,
    image: "/podcasts/pod_save_america.webp"
  }
];

export const mockQuestions: MockQuestion[] = [
  {
    id: "1",
    question: "How do you balance innovations with ethics in your work?",
    user: "@mustermann",
    amount: 500,
    vote_count: 345600
  },
  {
    id: "2",
    question: "What is your biggest concern about AI development in the next 5 years?",
    user: "@mustermann",
    amount: 0,
    vote_count: 345600
  },
  {
    id: "3",
    question: "How can companies protect themselves against deepfake-based phishing attacks?",
    user: "@mustermann",
    amount: 0,
    vote_count: 345600
  }
];

export const mockPledges: MockPledge[] = [
  {
    id: "1",
    user: "Michael K.",
    amount: 50,
    time: "2 min ago"
  },
  {
    id: "2",
    user: "Sarah R.",
    amount: 100,
    time: "15 min ago"
  },
  {
    id: "3",
    user: "James D.",
    amount: 25,
    time: "1 hour ago"
  }
];

export interface MockBeneficiary {
  id: string;
  name: string;
  image: string;
  description: string;
}

export const mockBeneficiaries: MockBeneficiary[] = [
  {
    id: "1",
    name: "Greenpeace",
    image: "/orgs/greenpeace.jpg",
    description: "Environmental protection and conservation"
  },
  {
    id: "2",
    name: "Doctors Without Borders",
    image: "/orgs/doctors-without-borders.jpg",
    description: "Medical humanitarian aid"
  },
  {
    id: "3",
    name: "Amnesty International",
    image: "/orgs/amnesty.png",
    description: "Human rights advocacy"
  },
  {
    id: "4",
    name: "Center for Humane Technology",
    image: "/orgs/center-humane-tech.jpg",
    description: "Ethical technology development"
  },
  {
    id: "5",
    name: "Patagonia",
    image: "/orgs/patagonia.jpg",
    description: "Environmental activism and conservation"
  },
  {
    id: "6",
    name: "TOMS",
    image: "/orgs/toms.jpg",
    description: "Social good and community support"
  }
];

