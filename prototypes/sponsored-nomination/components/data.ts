import type { SponsoredNominationData } from "./types";

/**
 * Mock data for the "Get Michael Saylor on JRE" sponsored-nomination
 * prototype. Sponsors are real Bitcoin-aligned brands picked for
 * topical fit — Strike, Casa, River, Swan, Unchained, Bitwise — using
 * brand-style wordmark cards instead of bitmap logos so the prototype
 * stays self-contained.
 */
export const sponsoredNominationData: SponsoredNominationData = {
  id: "saylor-on-rogan",
  title: "Get Michael Saylor on the Joe Rogan Experience.",
  subtitle:
    "Fans pool the appearance pitch. Sponsors stand behind the conversation. When the pot hits the goal, dLogos pitches Rogan with the funded ask.",
  pledgedCents: 14_820_000, // $148,200
  goalCents: 25_000_000,    // $250,000
  backersCount: 4_312,
  countdownLabel: "Closes in 11 days",
  speaker: {
    name: "Michael Saylor",
    handle: "@saylor",
    image: "/faces/michael_saylor.png",
    tagline: "Exec Chairman, MicroStrategy · the world's most quoted Bitcoin maximalist.",
    followers: 4_400_000,
  },
  podcast: {
    id: "23bc333e-295a-48d9-b873-0e3d5e882f95",
    slug: "the-joe-rogan-experience-684639a4",
    name: "The Joe Rogan Experience",
    host: "Joe Rogan",
    hostHandle: "@joerogan",
    image:
      "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    listenersText: "15M weekly listeners",
  },
  sponsors: [
    {
      id: "strike",
      name: "Strike",
      tagline: "Buy, send, and receive Bitcoin instantly. Powered by Lightning.",
      pledge: "Presenting sponsor — funding $50k of the appearance pot.",
      url: "https://strike.me",
      logoUrl: "/logos/sponsors/strike.png",
      bgColor: "#FFB800",
      fgColor: "#0A0A0A",
      accentColor: "#0A0A0A",
      tier: "presenting",
    },
    {
      id: "casa",
      name: "Casa",
      tagline: "Multi-key self-custody for serious Bitcoiners.",
      pledge: "Premier sponsor — $20k pledged + 1-year custody plans for the top 25 backers.",
      url: "https://casa.io",
      logoUrl: "/logos/sponsors/casa.png",
      bgColor: "#0F1F2E",
      fgColor: "#FFE7C2",
      accentColor: "#F2A765",
      tier: "premier",
    },
    {
      id: "river",
      name: "River",
      tagline: "Bitcoin-only platform for buying, holding, and earning.",
      pledge: "Premier sponsor — $15k matched on every fan pledge above $100.",
      url: "https://river.com",
      logoUrl: "/logos/sponsors/river.png",
      bgColor: "#0F2DA8",
      fgColor: "#F5F4EE",
      accentColor: "#1955FF",
      tier: "premier",
    },
    {
      id: "swan",
      name: "Swan Bitcoin",
      tagline: "Automatic, recurring Bitcoin accumulation.",
      pledge: "Supporting sponsor — covers Saylor's travel + post-show share-card distribution.",
      url: "https://www.swanbitcoin.com",
      logoUrl: "/logos/sponsors/swan.png",
      bgColor: "#FBF7F0",
      fgColor: "#0A0A0A",
      accentColor: "#ECC07A",
      tier: "supporting",
    },
    {
      id: "unchained",
      name: "Unchained",
      tagline: "Bitcoin financial services — multisig vaults, IRAs, loans.",
      pledge: "Supporting sponsor — backs $25k toward the show-day production budget.",
      url: "https://unchained.com",
      logoUrl: "/logos/sponsors/unchained.png",
      bgColor: "#0A0A0A",
      fgColor: "#F5C24A",
      accentColor: "#F5C24A",
      tier: "supporting",
    },
    {
      id: "bitwise",
      name: "Bitwise",
      tagline: "The world's largest crypto-focused asset manager.",
      pledge: "Supporting sponsor — sponsors the research dossier delivered to Rogan's team.",
      url: "https://bitwiseinvestments.com",
      logoUrl: "/logos/sponsors/bitwise.png",
      bgColor: "#0C2A4A",
      fgColor: "#E6F1FF",
      accentColor: "#7FC6FF",
      tier: "supporting",
    },
  ],
  why: {
    heading: "Why this episode, why now.",
    blurb:
      "Saylor has done over twenty hours of long-form on Lex Fridman, Pomp, and What Bitcoin Did — never on JRE. Rogan has covered everything from psychedelics to AI; the missing primer for his audience is a clean three-hour Saylor explainer on Bitcoin's monetary thesis. Sponsors get permanent placement on the topic page, in the share card, and in the show-notes credit when the episode drops.",
    quotes: [
      {
        id: "q1",
        source: "Joe Rogan, JRE #2068",
        body: "I've had crypto people on, but I've never had the maximalist. I should probably do Saylor at some point — he's intense.",
      },
      {
        id: "q2",
        source: "Michael Saylor, Bitcoin 2026",
        body: "If I get three hours with Rogan's audience, that's a hundred million people who will finally hear the thesis without a thirty-second clip out of context.",
      },
      {
        id: "q3",
        source: "Anthony Pompliano on X",
        body: "Saylor on Rogan is the missing piece. Fans should just fund it.",
      },
    ],
  },
  recentBackers: [
    { id: "b1", name: "Jordan Moss", handle: "@jordan_moss", initials: "JM", avatar: "https://randomuser.me/api/portraits/men/32.jpg", amountCents: 10_000, whenLabel: "just now", comment: "Three hours of Saylor uninterrupted is a public service." },
    { id: "b2", name: "Aisha Khan", handle: "@aishakhan", initials: "AK", avatar: "https://randomuser.me/api/portraits/women/44.jpg", amountCents: 5_000, whenLabel: "2m ago", comment: "Joe asks the questions a normie would actually ask. Perfect counter-pressure." },
    { id: "b3", name: "Raul Sandoval", handle: "@rsando", initials: "RS", avatar: "https://randomuser.me/api/portraits/men/15.jpg", amountCents: 25_000, whenLabel: "6m ago", comment: "Sponsored by Strike. Of course it is. Backing." },
    { id: "b4", name: "Anonymous", initials: "?", amountCents: 5_000, whenLabel: "11m ago", anonymous: true },
    { id: "b5", name: "Maya Patel", handle: "@mayap", initials: "MP", avatar: "https://randomuser.me/api/portraits/women/22.jpg", amountCents: 10_000, whenLabel: "16m ago", comment: "Long overdue. Funding it." },
    { id: "b6", name: "Eva Volkov", handle: "@eva_v", initials: "EV", avatar: "https://randomuser.me/api/portraits/women/68.jpg", amountCents: 50_000, whenLabel: "22m ago", comment: "Biggest stake I've put on a nomination. Easy yes." },
    { id: "b7", name: "Quentin Nguyen", handle: "@qnguyen", initials: "QN", avatar: "https://randomuser.me/api/portraits/men/56.jpg", amountCents: 7_500, whenLabel: "34m ago" },
    { id: "b8", name: "Anonymous", initials: "?", amountCents: 100_000, whenLabel: "1h ago", comment: "Quietly putting size on this. Need this conversation to happen.", anonymous: true },
    { id: "b9", name: "Ravi Iyer", handle: "@raviiyer", initials: "RI", avatar: "https://randomuser.me/api/portraits/men/91.jpg", amountCents: 5_000, whenLabel: "2h ago", comment: "Saylor's monologue energy + Rogan's reactions = peak content." },
    { id: "b10", name: "Niko Hartwig", handle: "@nikoh", initials: "NH", avatar: "https://randomuser.me/api/portraits/men/8.jpg", amountCents: 20_000, whenLabel: "4h ago", comment: "The sponsor lineup is the proof. This is real." },
  ],
};
