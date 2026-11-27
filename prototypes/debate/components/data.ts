import type { DebateData } from "./types";

export const debateData: DebateData = {
  id: "debate-1",
  motion: "Is open-source AI a national-security risk?",
  motionContext:
    "Two of the field's most prominent voices on opposite sides of the open-weights debate. One argues that openness is the safety net; the other, that frontier models need closed deployment.",
  speakerA: {
    name: "Yann LeCun",
    handle: "@ylecun",
    image: "/faces/yann_lecun.jpg",
    stripeImageUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/8/84/Yann_LeCun_at_the_University_of_Minnesota.jpg/960px-Yann_LeCun_at_the_University_of_Minnesota.jpg",
    followers: 1_200_000,
    stance: "Says no — open weights are the safety net, not the threat.",
    openingStatement:
      "Open-source AI has been the engine of every safety advance the field has seen. Closing the weights doesn't make the technology safer — it concentrates power and slows the very research that surfaces real risks. The historical record is clear: open systems get audited, broken, and patched faster than closed ones.",
    openingTweetId: "1764478946076016646",
  },
  speakerB: {
    name: "Dario Amodei",
    handle: "@DarioAmodei",
    image: "/faces/dario_amodei.jpg",
    stripeImageUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e4/Dario_Amodei_at_TechCrunch_Disrupt_2023_01_%28cropped%29.jpg/960px-Dario_Amodei_at_TechCrunch_Disrupt_2023_01_%28cropped%29.jpg",
    followers: 320_000,
    stance: "Says yes — frontier models need closed deployment.",
    openingStatement:
      "Frontier models are dual-use in a way that prior open-source projects weren't. Releasing weights for the strongest systems hands a capability boost to anyone who wants to abuse it, and we can't recall a model once it's published. Closed deployment buys us the time to build the safety and policy infrastructure that openness assumes already exists.",
    openingTweetId: "1858273675257827713",
  },
  potCentsA: 2_431_000,
  potCentsB: 1_894_000,
  backersCountA: 1042,
  backersCountB: 805,
  beneficiary: {
    name: "GiveDirectly",
    logoEmoji: "★",
    blurb: "Direct cash transfers to people living in extreme poverty.",
    mission:
      "GiveDirectly sends unconditional cash transfers — no strings, no middlemen — to the world's poorest households. They've delivered over $1B to more than 1.5M people across East Africa and the United States.",
    fundUse:
      "The 20% beneficiary slice from this debate's pot will be wired in full to GiveDirectly's general fund, which then disburses to recipients in Kenya, Uganda, Rwanda, Liberia, and the DRC.",
    websiteUrl: "https://www.givedirectly.org/",
  },
  payout: {
    winnersPct: 70,
    beneficiaryPct: 20,
    podcasterPct: 5,
    platformPct: 5,
  },
  // Real podcasts from the dev API (id + slug + image_url verbatim). Wired
  // for #3 so the cards render real cover art + link to real podcast pages.
  podcastsInConsideration: [
    {
      id: "23bc333e-295a-48d9-b873-0e3d5e882f95",
      slug: "the-joe-rogan-experience-684639a4",
      name: "The Joe Rogan Experience",
      host: "Joe Rogan",
      hostHandle: "@joerogan",
      image: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      listenersText: "15M weekly listeners",
      callingCount: 2011,
    },
    {
      id: "566c00ab-3814-4815-825e-7efee5b482a4",
      slug: "dwarkesh-podcast-9e1ec162",
      name: "Dwarkesh Podcast",
      host: "Dwarkesh Patel",
      hostHandle: "@dwarkesh_sp",
      image: "https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg",
      listenersText: "Top AI interview podcast",
      callingCount: 1854,
    },
    {
      id: "67a61ea5-6d39-4e4f-9ec5-546f257c43e9",
      slug: "modern-wisdom-87ba05d4",
      name: "Modern Wisdom",
      host: "Chris Williamson",
      hostHandle: "@ChrisWillx",
      image: "https://megaphone.imgix.net/podcasts/a62f84c0-f8b6-11ed-a4fc-fb9e7841d45b/image/76ed638554a4be965517200d1cd5f30d.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      listenersText: "3M weekly listeners",
      callingCount: 967,
    },
    {
      id: "b2c78225-d3a0-4a48-a09f-9cdcbafc92e6",
      slug: "conversations-with-coleman-72c8a50f",
      name: "Conversations With Coleman",
      host: "Coleman Hughes",
      hostHandle: "@coldxman",
      image: "https://megaphone.imgix.net/podcasts/49edd922-2f60-11f0-ad0f-8faaf128c737/image/8905265b454f995dfcb4f99015f09e24.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      listenersText: "600k weekly listeners",
      callingCount: 540,
    },
    {
      id: "8a48dd07-8b6d-4b3c-9c7c-a82ffdeb5c3d",
      slug: "this-past-weekend-w-theo-von-7e9f1a2b",
      name: "This Past Weekend w/ Theo Von",
      host: "Theo Von",
      hostHandle: "@TheoVon",
      image: "https://megaphone.imgix.net/podcasts/77b32ce4-b2db-11ed-9447-83efd7382a7a/image/image.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      listenersText: "4M weekly listeners",
      callingCount: 318,
    },
  ],
  // Avatars are static URLs from randomuser.me's CDN — browser-cacheable so we
  // don't refetch on every render. Indexes are arbitrary but stable per backer
  // so each face stays consistent across renders.
  recentBackers: [
    { id: "b1", name: "Jordan Moss", handle: "@jordan_moss", initials: "JM", avatar: "https://randomuser.me/api/portraits/men/32.jpg", side: "A", amountCents: 5000, whenLabel: "just now", comment: "Open weights are the safety net. Closing them concentrates power." },
    { id: "b2", name: "Aisha Khan", handle: "@aishakhan", initials: "AK", avatar: "https://randomuser.me/api/portraits/women/44.jpg", side: "B", amountCents: 2500, whenLabel: "1m ago", comment: "Dario's right — once a frontier model is out, you can't take it back." },
    { id: "b3", name: "Raul Sandoval", handle: "@rsando", initials: "RS", avatar: "https://randomuser.me/api/portraits/men/15.jpg", side: "A", amountCents: 10000, whenLabel: "4m ago", comment: "Every safety advance I've seen came from open systems getting audited in the wild." },
    { id: "b4", name: "Anonymous", handle: "", initials: "?", side: "B", amountCents: 5000, whenLabel: "6m ago", comment: "Misuse is asymmetric. Open weights help the attacker more than the defender.", anonymous: true },
    { id: "b5", name: "Maya Patel", handle: "@mayap", initials: "MP", avatar: "https://randomuser.me/api/portraits/women/22.jpg", side: "A", amountCents: 2500, whenLabel: "8m ago" },
    { id: "b6", name: "Eva Volkov", handle: "@eva_v", initials: "EV", avatar: "https://randomuser.me/api/portraits/women/68.jpg", side: "A", amountCents: 5000, whenLabel: "12m ago", comment: "Closed-source AI is a single point of failure." },
    { id: "b7", name: "Quentin Nguyen", handle: "@qnguyen", initials: "QN", avatar: "https://randomuser.me/api/portraits/men/56.jpg", side: "B", amountCents: 25000, whenLabel: "14m ago", comment: "Putting real money on Dario. The bio/cyber risk case is underrated." },
    { id: "b8", name: "Anonymous", handle: "", initials: "?", side: "B", amountCents: 2500, whenLabel: "21m ago", anonymous: true },
    { id: "b9", name: "Ravi Iyer", handle: "@raviiyer", initials: "RI", avatar: "https://randomuser.me/api/portraits/men/91.jpg", side: "A", amountCents: 50000, whenLabel: "2h ago", comment: "Biggest stake I've ever put on a podcast moment. Open all the way." },
    { id: "b10", name: "Anonymous", handle: "", initials: "?", side: "A", amountCents: 30000, whenLabel: "3h ago", comment: "Yann's been right about this for a decade. Time to back him.", anonymous: true },
    { id: "b11", name: "Niko Hartwig", handle: "@nikoh", initials: "NH", avatar: "https://randomuser.me/api/portraits/men/8.jpg", side: "B", amountCents: 40000, whenLabel: "5h ago", comment: "Frontier deployment policy isn't ideology — it's risk management." },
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
