import type { Row } from "../store";
import { IDS } from "./ids";

// Rich demo podcast + a sparse one (proves pages hold up with minimal data).
// image_url stays null on purpose: the platform's fallback art (gold-ring
// initials / gradient borders) renders fine and keeps demo mode fully
// offline. Swap in real URLs later if a demo needs photos.
export const podcasts: Row[] = [
  {
    id: IDS.podcastJre,
    name: "The Joe Rogan Experience",
    slug: "the-joe-rogan-experience",
    description:
      "The official podcast of comedian Joe Rogan. Long form conversations with the most interesting people in the world.",
    image_url: null,
    seo_image_url: null,
    host: "Joe Rogan",
    page_config: null,
    total_episodes_count: 2300,
    created_at: "2026-05-01T10:00:00Z",
    updated_at: "2026-07-28T10:00:00Z",
  },
  {
    id: IDS.podcastAcquired,
    name: "Acquired",
    slug: "acquired",
    description:
      "Every company has a story. Acquired tells the stories and strategies of great companies.",
    image_url: null,
    seo_image_url: null,
    host: "Ben Gilbert & David Rosenthal",
    page_config: null,
    total_episodes_count: 210,
    created_at: "2026-05-01T10:00:00Z",
    updated_at: "2026-07-20T10:00:00Z",
  },
  // The 6 below exist so OnboardingFlow's "select at least 3 podcasts" step
  // (components/auth/OnboardingFlow.tsx) has more than 2 rows to pick from.
  // Names match the ones already floating in that step's own WELCOME_ITEMS
  // deck, so the onboarding grid reads as real rather than placeholder.
  {
    id: IDS.podcastLexFridman,
    name: "Lex Fridman Podcast",
    slug: "lex-fridman-podcast",
    description:
      "Conversations about science, technology, history, philosophy, and the nature of intelligence.",
    // A site file (the host's photo, as the show's own artwork is), so demo mode reaches no outside host.
    image_url: "/faces/lex_fridman.png",
    seo_image_url: null,
    host: "Lex Fridman",
    // The only pledge-enabled demo show: the pledge showcase lives here (fixtures/pledgeShowcase.ts).
    page_config: { pledge_enabled: true },
    total_episodes_count: 460,
    created_at: "2026-05-01T10:00:00Z",
    updated_at: "2026-07-22T10:00:00Z",
  },
  {
    id: IDS.podcastAllIn,
    name: "All-In",
    slug: "all-in",
    description:
      "Industry veterans, degenerate gamblers and besties Chamath Palihapitiya, Jason Calacanis, David Sacks and David Friedberg cover all things economic, tech, political, social and poker.",
    image_url: null,
    seo_image_url: null,
    host: "Chamath, Jason, Sacks & Friedberg",
    page_config: null,
    total_episodes_count: 190,
    created_at: "2026-05-01T10:00:00Z",
    updated_at: "2026-07-18T10:00:00Z",
  },
  {
    id: IDS.podcastHubermanLab,
    name: "Huberman Lab",
    slug: "huberman-lab",
    description:
      "Andrew Huberman discusses neuroscience and science-based tools for everyday life.",
    image_url: null,
    seo_image_url: null,
    host: "Andrew Huberman",
    page_config: null,
    total_episodes_count: 220,
    created_at: "2026-05-01T10:00:00Z",
    updated_at: "2026-07-25T10:00:00Z",
  },
  {
    id: IDS.podcastSmartless,
    name: "SmartLess",
    slug: "smartless",
    description:
      "Jason Bateman, Sean Hayes and Will Arnett invite a guest to their weekly unwrapping of curiosities, life, and success.",
    image_url: null,
    seo_image_url: null,
    host: "Jason Bateman, Sean Hayes & Will Arnett",
    page_config: null,
    total_episodes_count: 260,
    created_at: "2026-05-01T10:00:00Z",
    updated_at: "2026-07-12T10:00:00Z",
  },
  {
    id: IDS.podcastCallHerDaddy,
    name: "Call Her Daddy",
    slug: "call-her-daddy",
    description:
      "Alex Cooper sits down with celebrities, experts and friends for unfiltered conversations.",
    image_url: null,
    seo_image_url: null,
    host: "Alex Cooper",
    page_config: null,
    total_episodes_count: 330,
    created_at: "2026-05-01T10:00:00Z",
    updated_at: "2026-07-08T10:00:00Z",
  },
  {
    id: IDS.podcastBankless,
    name: "Bankless",
    slug: "bankless",
    description:
      "Ryan Sean Adams and David Hoffman explore Ethereum, DeFi and the crypto economy.",
    image_url: null,
    seo_image_url: null,
    host: "Ryan Sean Adams & David Hoffman",
    page_config: null,
    total_episodes_count: 340,
    created_at: "2026-05-01T10:00:00Z",
    updated_at: "2026-07-05T10:00:00Z",
  },
];

// Who hosts which show (podcast_hosts → profiles). podcasts.host above is the derived
// display string the DB trigger would keep in step; only JRE's host has a profile here.
export const podcastHosts: Row[] = [
  {
    id: IDS.podcastHostJreRogan,
    podcast_id: IDS.podcastJre,
    profile_id: IDS.profRogan,
    position: 0,
    created_at: "2026-05-01T10:00:00Z",
  },
];
