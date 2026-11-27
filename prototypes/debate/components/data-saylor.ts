import type { DebateData } from "./types";

/**
 * Second debate dataset — same shape as `debateData`, different fault line.
 * Mounted at `/prototypes/debate-2` so the LeCun/Amodei AI debate at
 * `/prototypes/debate` stays untouched.
 */
export const debateDataSaylor: DebateData = {
  id: "debate-2",
  motion: "Will Bitcoin replace gold as the world's reserve store of value within a decade?",
  motionContext:
    "The loudest voices on either side of the digital-vs-physical sound-money debate. One says digital scarcity makes gold obsolete; the other says Bitcoin is a speculative bubble dressed up in monetary language.",
  speakerA: {
    name: "Michael Saylor",
    handle: "@saylor",
    image: "/faces/michael_saylor.png",
    stripeImageUrl:
      "https://upload.wikimedia.org/wikipedia/commons/f/f4/Michael_Saylor_2022.png",
    followers: 4_400_000,
    stance: "Says yes — Bitcoin is the apex monetary network; gold is over.",
    openingStatement:
      "Bitcoin is the first engineered store of value in human history — provably scarce at twenty-one million, custodied without trust, and transferable at the speed of light. Gold won the last 5,000 years on the strength of being hard to dig up. That doesn't matter anymore: the world has moved onto a network, and capital is following. Every quarter we wait, the cost basis of the world's reserve asset gets cheaper for someone else and more expensive for us. There is no second best.",
  },
  speakerB: {
    name: "Peter Schiff",
    handle: "@PeterSchiff",
    image: "/faces/peter_schiff.jpg",
    stripeImageUrl:
      "https://upload.wikimedia.org/wikipedia/commons/a/a9/Peter_Schiff_by_Gage_Skidmore_3.jpg",
    followers: 1_100_000,
    stance: "Says no — Bitcoin has no intrinsic value; gold is still money.",
    openingStatement:
      "Bitcoin is a speculation, not a store of value. It produces no yield, has no industrial use, no track record across a real credit cycle, and survives only as long as the next buyer shows up. Gold has been money for five thousand years because it is physically scarce, useful, and impossible to counterfeit. Central banks aren't quietly stockpiling Bitcoin — they're stockpiling gold. When this cycle ends and the music stops, the difference between a monetary metal and a digital tulip becomes obvious. The reserve asset of the next century looks a lot like the reserve asset of the last one.",
  },
  potCentsA: 4_120_000,
  potCentsB: 1_540_000,
  backersCountA: 1_487,
  backersCountB: 612,
  beneficiary: {
    name: "Human Rights Foundation",
    logoEmoji: "★",
    blurb: "Defends activists in authoritarian regimes — funds open monetary tools and circumvention tech.",
    mission:
      "The Human Rights Foundation funds activists fighting authoritarianism worldwide, including grant programs for open-source Bitcoin and privacy tooling used by dissidents in closed societies.",
    fundUse:
      "The 20% beneficiary slice from this debate's pot is wired in full to HRF, which routes it through its Financial Freedom program to open-source Bitcoin and circumvention-tech grants.",
    websiteUrl: "https://hrf.org/",
  },
  payout: {
    winnersPct: 70,
    beneficiaryPct: 20,
    podcasterPct: 5,
    platformPct: 5,
  },
  // Real podcasts from the dev API (id + slug + image_url verbatim). Picked
  // for fit with the Bitcoin-vs-gold debate so the cards read as plausible
  // venues for hosting Saylor or Schiff.
  podcastsInConsideration: [
    {
      id: "23bc333e-295a-48d9-b873-0e3d5e882f95",
      slug: "the-joe-rogan-experience-684639a4",
      name: "The Joe Rogan Experience",
      host: "Joe Rogan",
      hostHandle: "@joerogan",
      image: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      listenersText: "15M weekly listeners",
      callingCount: 2438,
    },
    {
      id: "67a61ea5-6d39-4e4f-9ec5-546f257c43e9",
      slug: "modern-wisdom-87ba05d4",
      name: "Modern Wisdom",
      host: "Chris Williamson",
      hostHandle: "@ChrisWillx",
      image: "https://megaphone.imgix.net/podcasts/a62f84c0-f8b6-11ed-a4fc-fb9e7841d45b/image/76ed638554a4be965517200d1cd5f30d.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      listenersText: "3M weekly listeners",
      callingCount: 1_209,
    },
    {
      id: "8a48dd07-8b6d-4b3c-9c7c-a82ffdeb5c3d",
      slug: "this-past-weekend-w-theo-von-7e9f1a2b",
      name: "This Past Weekend w/ Theo Von",
      host: "Theo Von",
      hostHandle: "@TheoVon",
      image: "https://megaphone.imgix.net/podcasts/77b32ce4-b2db-11ed-9447-83efd7382a7a/image/image.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      listenersText: "4M weekly listeners",
      callingCount: 904,
    },
    {
      id: "e51cafa3-0682-4c5f-8582-2f710326347f",
      slug: "the-pomp-podcast-47bf1aab",
      name: "The Pomp Podcast",
      host: "Anthony Pompliano",
      hostHandle: "@APompliano",
      image: "https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/30185540/df06e0231a737cfe.jpeg",
      listenersText: "Crypto + macro podcast",
      callingCount: 766,
    },
    {
      id: "985ad0c0-e064-484e-a355-7d99d19f0294",
      slug: "what-bitcoin-did-0900af40",
      name: "What Bitcoin Did",
      host: "Peter McCormack",
      hostHandle: "@PeterMcCormack",
      image: "https://feeds.fountain.fm/UZSKQcrOnhqYS1JopxGg/files/COVER_ART---DEFAULT---0a1f1653-8859-4ba3-8eb9-93d728c8ade0.jpg",
      listenersText: "The leading Bitcoin podcast",
      callingCount: 612,
    },
  ],
  // Avatars are static URLs from randomuser.me's CDN — browser-cacheable so we
  // don't refetch on every render. Comments mirror the Saylor-vs-Schiff
  // sound-money split.
  recentBackers: [
    { id: "b1", name: "Jordan Moss", handle: "@jordan_moss", initials: "JM", avatar: "https://randomuser.me/api/portraits/men/32.jpg", side: "A", amountCents: 10_000, whenLabel: "just now", comment: "Twenty-one million. That's the whole pitch. Gold can't compete with that." },
    { id: "b2", name: "Aisha Khan", handle: "@aishakhan", initials: "AK", avatar: "https://randomuser.me/api/portraits/women/44.jpg", side: "B", amountCents: 2_500, whenLabel: "1m ago", comment: "Schiff has been early-but-right on every credit-cycle blow-up. I'm with him." },
    { id: "b3", name: "Raul Sandoval", handle: "@rsando", initials: "RS", avatar: "https://randomuser.me/api/portraits/men/15.jpg", side: "A", amountCents: 25_000, whenLabel: "4m ago", comment: "Saylor turned a software company's treasury into a thesis. Hard to argue with the math." },
    { id: "b4", name: "Anonymous", handle: "", initials: "?", side: "B", amountCents: 5_000, whenLabel: "6m ago", comment: "Tulip mania with WiFi. Central banks buy gold for a reason.", anonymous: true },
    { id: "b5", name: "Maya Patel", handle: "@mayap", initials: "MP", avatar: "https://randomuser.me/api/portraits/women/22.jpg", side: "A", amountCents: 5_000, whenLabel: "8m ago" },
    { id: "b6", name: "Eva Volkov", handle: "@eva_v", initials: "EV", avatar: "https://randomuser.me/api/portraits/women/68.jpg", side: "A", amountCents: 10_000, whenLabel: "12m ago", comment: "Bitcoin custody beats vault custody. There is no second best." },
    { id: "b7", name: "Quentin Nguyen", handle: "@qnguyen", initials: "QN", avatar: "https://randomuser.me/api/portraits/men/56.jpg", side: "B", amountCents: 50_000, whenLabel: "14m ago", comment: "Biggest stake I've ever placed. Bitcoin still has to survive its first real credit shock." },
    { id: "b8", name: "Anonymous", handle: "", initials: "?", side: "B", amountCents: 2_500, whenLabel: "21m ago", anonymous: true },
    { id: "b9", name: "Ravi Iyer", handle: "@raviiyer", initials: "RI", avatar: "https://randomuser.me/api/portraits/men/91.jpg", side: "A", amountCents: 75_000, whenLabel: "2h ago", comment: "Putting size on Saylor. Gold can't move at the speed of light." },
    { id: "b10", name: "Anonymous", handle: "", initials: "?", side: "A", amountCents: 30_000, whenLabel: "3h ago", comment: "Digital scarcity won the moment custody went on-chain.", anonymous: true },
    { id: "b11", name: "Niko Hartwig", handle: "@nikoh", initials: "NH", avatar: "https://randomuser.me/api/portraits/men/8.jpg", side: "B", amountCents: 40_000, whenLabel: "5h ago", comment: "Reserve assets aren't decided by Twitter — they're decided by central banks. They still buy gold." },
  ],
  // Toggle the dedicated debate-stake Stripe Checkout endpoint. When true,
  // BoostStakePanel posts to /api/v2/prototypes/debate-stake-checkout, which
  // builds a Checkout session showing the speaker's image and the payout
  // breakdown. When false, the fake ?staked= demo flow runs instead.
  stripeTest: {
    enabled: true,
  },
  status: "open",
};
