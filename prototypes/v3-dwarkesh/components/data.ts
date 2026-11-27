import type {
  V3PodcastMeta,
  V3Stats,
  V3Nominee,
  V3Topic,
  V3Activity,
  V3Episode,
  V3EpisodeClaim,
  V3Clip,
  V3Commentary,
  V3Dialogue,
  V3Contributor,
  V3InsightChart,
  V3Section,
  V3FanUser,
} from "./types";
import type { SpotlightEpisodeData } from "./V3SpotlightEpisode";

// --- Section Navigation ---
export const v3Sections: V3Section[] = [
  { id: "hero", label: "Overview" },
  { id: "spotlight", label: "Featured" },
  { id: "highlights", label: "Highlights" },
  { id: "nominations", label: "Guests" },
  { id: "topics", label: "Topics" },
  { id: "episodes", label: "Episodes" },
  // { id: "commentary", label: "Community Voice" },
  { id: "community", label: "Top Fans" },
  // { id: "insights", label: "Insights" },
  { id: "dive-deeper", label: "Dive Deeper" },
];

// --- Podcast Meta ---
export const v3PodcastMeta: V3PodcastMeta = {
  name: "Dwarkesh Podcast",
  host: "Dwarkesh Patel",
  hostHandle: "@dwarkesh_sp",
  hostImage: "https://pbs.twimg.com/profile_images/1886643928498929664/qNJK-xHh_400x400.jpg",
  image: "https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg",
  description: "Deeply researched interviews with scientists, founders, and historians. Exploring the ideas shaping civilization — from AI to ancient empires.",
  zeitgeistBio: "Dwarkesh is rapidly becoming the go-to interviewer for frontier AI researchers. His recent conversations with Dario Amodei and Elon Musk have collectively garnered 10M+ views. With the AI policy debate heating up, his podcast is where the most consequential technical minds choose to speak publicly.",
  genreTags: ["Technology", "Science", "History", "AI", "Civilization"],
  socialLinks: [
    { name: "Website", url: "https://www.dwarkesh.com", platform: "website" },
    { name: "X / Twitter", url: "https://x.com/dwarkesh_sp", platform: "x" },
    { name: "YouTube", url: "https://www.youtube.com/@DwarkeshPatel", platform: "youtube" },
    { name: "Apple Podcasts", url: "https://podcasts.apple.com/us/podcast/the-lunar-society/id1510145975", platform: "apple" },
    { name: "Spotify", url: "https://open.spotify.com/show/4n2FpVpHMhMfCuifRoSIJM", platform: "spotify" },
    { name: "Substack", url: "https://www.dwarkesh.com/podcast", platform: "substack" },
    { name: "RSS", url: "https://api.substack.com/feed/podcast/69345.rss", platform: "rss" },
  ],
};

// --- Stats (real counts from database + organic growth) ---
export const v3Stats: V3Stats = {
  guestNominations: 21,
  totalVotes: 25,
  totalPledged: 4820,
  questionsCovered: 15,
  activeFans: 18,
  ranking: 1,
};

// --- Spotlight Episode ---
export const v3SpotlightEpisode: SpotlightEpisodeData = {
  title: "Elon Musk – In 36 months, the cheapest place to put AI will be space",
  guestName: "Elon Musk",
  date: "Feb 2026",
  duration: "1h 42m",
  youtubeUrl: "https://www.youtube.com/watch?v=BYXbuik3dgA",
  insights: [
    {
      text: "No atmosphere + no night cycle makes space solar ~5x more efficient. Drop battery costs and orbital AI compute is 10x cheaper than Earth within 3 years.",
      tags: ["Space AI", "Energy"],
    },
    {
      text: "330K GB300s need ~1 GW when you count cooling, networking, and margins. The real bottleneck isn't chips — it's power generation.",
      tags: ["AI Compute", "Infrastructure"],
    },
    {
      text: "Only 3 companies on Earth cast gas turbine blades, all backlogged to 2030. This single supply chain choke point caps how fast anyone can build data centers.",
      tags: ["Supply Chain", "Manufacturing"],
    },
    {
      text: "xAI's play for digital workers uses Tesla's self-driving playbook — same data/algorithm loop, just 'driving a screen' instead of a car.",
      tags: ["xAI", "Digital Workers"],
    },
    {
      text: "For orbital compute, memory is the harder constraint than logic chips. DDR production can't scale as fast as the logic path, making it the true bottleneck.",
      tags: ["TeraFab", "Chips"],
    },
  ],
  unansweredQuestions: [
    { text: "How does xAI prevent reward hacking when AI designs physical systems humans can't verify?" },
    { text: "How does Optimus close the sim-to-real gap without mass deployment of broken units?" },
    { text: "What's TeraFab's path to 100 GW/year when TSMC and Samsung are already maxed out?" },
    { text: "If space compute is 10x cheaper, who controls the orbital spectrum and launch priority?" },
    { text: "Can Starship hit the reuse cadence needed to make orbital data centers economical?" },
    { text: "What happens to Earth-based data centers if the space thesis works — stranded assets?" },
  ],
};

// --- Mock Fan Users ---
const fans: Record<string, V3FanUser> = {
  emma: { name: "emma_j", handle: "@emma_j", avatar: "" },
  deep: { name: "deep_thinker_99", handle: "@deep_thinker_99", avatar: "" },
  crypto: { name: "crypto_dao", handle: "@crypto_dao", avatar: "" },
  neuro: { name: "neuro_nerd", handle: "@neuro_nerd", avatar: "" },
  sci: { name: "sci_sophie", handle: "@sci_sophie", avatar: "" },
  alex: { name: "alex_reads", handle: "@alex_reads", avatar: "" },
  maya: { name: "maya_k", handle: "@maya_k", avatar: "" },
  jordan: { name: "jordan_fyi", handle: "@jordan_fyi", avatar: "" },
  sam: { name: "sam_builds", handle: "@sam_builds", avatar: "" },
  lena: { name: "lena_w", handle: "@lena_w", avatar: "" },
};

// --- Nominees (real handles from database, ordered by votes) ---
export const v3Nominees: V3Nominee[] = [
  { rank: 1, name: "Adam Hawk", xHandle: "@add_hawk", image: "", field: "AI", voteCount: 3, topicCount: 1, trendDirection: "up", trendDelta: 2, nominationStatus: "contacted", statusNote: "DM sent via X" },
  { rank: 2, name: "Adam Marblestone", xHandle: "@adammarblestone", image: "", field: "Neuroscience", voteCount: 2, topicCount: 9, trendDirection: "up", trendDelta: 1, nominationStatus: "scheduled", statusUrl: "https://example.com/ep-upcoming" },
  { rank: 3, name: "Bryan Johnson", xHandle: "@bryan_johnson", image: "", field: "Bio", voteCount: 2, topicCount: 1, trendDirection: "stable", trendDelta: 0 },
  { rank: 4, name: "Andrej Karpathy", xHandle: "@karpathy", image: "", field: "AI", voteCount: 1, topicCount: 0, trendDirection: "up", trendDelta: 1 },
  { rank: 5, name: "Balaji Srinivasan", xHandle: "@balajis", image: "", field: "Technology", voteCount: 1, topicCount: 0, trendDirection: "stable", trendDelta: 0 },
  { rank: 6, name: "Fei-Fei Li", xHandle: "@drfeifei", image: "", field: "Bio", voteCount: 1, topicCount: 0, trendDirection: "up", trendDelta: 1 },
  { rank: 7, name: "Max Tegmark", xHandle: "@tegmark", image: "", field: "Physics", voteCount: 1, topicCount: 0, trendDirection: "stable", trendDelta: 0 },
  { rank: 8, name: "Michael Levin", xHandle: "@drmichaellevin", image: "", field: "Bio", voteCount: 1, topicCount: 0, trendDirection: "up", trendDelta: 1 },
  { rank: 9, name: "Anders Sandberg", xHandle: "@anderssandberg", image: "", field: "AI", voteCount: 1, topicCount: 0, trendDirection: "stable", trendDelta: 0 },
  { rank: 10, name: "Alexandria Ocasio-Cortez", xHandle: "@aoc", image: "", field: "History", voteCount: 1, topicCount: 1, trendDirection: "stable", trendDelta: 0 },
];

// --- Topics (mix of real topics from DB + realistic mock for Dwarkesh) ---
export const v3Topics: V3Topic[] = [
  { id: "t1", text: "What insights from your research could reshape AI development?", type: "question", upvotes: 12, submitter: fans.emma, guestContext: "For Adam Marblestone", tags: ["AI", "neuroscience"], createdAt: "1mo ago" },
  { id: "t2", text: "Discuss the fundamental differences in brain learning vs. AI learning.", type: "statement", upvotes: 9, submitter: fans.deep, guestContext: "For Adam Marblestone", tags: ["neuroscience", "AI"], createdAt: "1mo ago" },
  { id: "t3", text: "What's the biggest reason you haven't figured out the neuroscience part of things", type: "statement", upvotes: 7, submitter: fans.neuro, guestContext: "For Adam Marblestone", tags: ["neuroscience"], createdAt: "2mo ago" },
  { id: "t4", text: "What are the biggest challenges facing startups today?", type: "question", upvotes: 5, submitter: fans.crypto, tags: ["startups", "technology"], createdAt: "4d ago" },
  { id: "t5", text: "How should we think about AI alignment after Dario's 'end of exponential' claim?", type: "question", upvotes: 4, submitter: fans.sci, tags: ["AI", "alignment"], createdAt: "3w ago" },
  { id: "t6", text: "The case for biological intelligence being fundamentally different from digital intelligence", type: "statement", upvotes: 3, submitter: fans.alex, guestContext: "For Michael Levin", tags: ["biology", "intelligence"], createdAt: "2w ago" },
  { id: "t7", text: "Is Elon right that the cheapest place for AI compute will be space?", type: "question", upvotes: 3, submitter: fans.maya, tags: ["AI", "space", "compute"], createdAt: "1mo ago" },
  { id: "t8", text: "What does a post-scaling-laws world look like for AI research?", type: "question", upvotes: 2, submitter: fans.jordan, tags: ["AI", "research"], createdAt: "3w ago" },
  { id: "t9", text: "Nature of politics?", type: "statement", upvotes: 1, submitter: fans.sam, guestContext: "For Alexandria Ocasio-Cortez", tags: ["politics"], createdAt: "2mo ago" },
  { id: "t10", text: "How did the Renaissance actually happen? Was it really just cosplaying Rome?", type: "question", upvotes: 1, submitter: fans.lena, tags: ["history", "civilization"], createdAt: "1d ago" },
];

// --- Past Episode Topics & Questions ---
export const v3PastTopics: V3Topic[] = [
  { id: "pt1", text: "How did imitating antiquity accidentally spark the scientific revolution?", type: "question", upvotes: 0, submitter: fans.lena, tags: ["history", "civilization"], createdAt: "Mar 6, 2026", coveredIn: { episodeTitle: "How cosplaying Ancient Rome led to the scientific revolution", guest: "Ada Palmer", date: "Mar 2026" } },
  { id: "pt2", text: "Was the Renaissance actually a rediscovery, or did it fundamentally distort the ancient world?", type: "question", upvotes: 0, submitter: fans.emma, tags: ["history", "Renaissance"], createdAt: "Mar 6, 2026", coveredIn: { episodeTitle: "How cosplaying Ancient Rome led to the scientific revolution", guest: "Ada Palmer", date: "Mar 2026" } },
  { id: "pt3", text: "Are we near the end of the exponential in AI capability gains?", type: "question", upvotes: 0, submitter: fans.sci, tags: ["AI", "scaling"], createdAt: "Jan 2026", coveredIn: { episodeTitle: '"We are near the end of the exponential"', guest: "Dario Amodei", date: "Jan 2026" } },
  { id: "pt4", text: "What does a world with AI smarter than the best humans actually look like in practice?", type: "question", upvotes: 0, submitter: fans.deep, tags: ["AI", "AGI"], createdAt: "Jan 2026", coveredIn: { episodeTitle: '"We are near the end of the exponential"', guest: "Dario Amodei", date: "Jan 2026" } },
  { id: "pt5", text: "Could space become the cheapest place to deploy large-scale AI compute within 3 years?", type: "question", upvotes: 0, submitter: fans.maya, tags: ["AI", "space", "compute"], createdAt: "Feb 2026", coveredIn: { episodeTitle: "In 36 months, the cheapest place to put AI will be space", guest: "Elon Musk", date: "Feb 2026" } },
  { id: "pt6", text: "What is the actual bottleneck to building 1 GW+ AI datacenters — chips, power, or cooling?", type: "question", upvotes: 0, submitter: fans.jordan, tags: ["AI", "infrastructure"], createdAt: "Feb 2026", coveredIn: { episodeTitle: "In 36 months, the cheapest place to put AI will be space", guest: "Elon Musk", date: "Feb 2026" } },
  { id: "pt7", text: "How does biological evolution constrain or inspire the architecture of modern neural networks?", type: "statement", upvotes: 0, submitter: fans.neuro, tags: ["neuroscience", "AI"], createdAt: "Dec 2025", coveredIn: { episodeTitle: "The neuroscience of intelligence and what AI gets wrong", guest: "Yann LeCun", date: "Dec 2025" } },
  { id: "pt8", text: "Why has the US historically outpaced Europe and Asia in founding transformative companies?", type: "question", upvotes: 0, submitter: fans.alex, tags: ["economics", "history"], createdAt: "Nov 2025", coveredIn: { episodeTitle: "How civilizations rise and fall", guest: "Peter Turchin", date: "Nov 2025" } },
];

// --- Activity Feed ---
export const v3Activities: V3Activity[] = [
  { id: "a1", type: "vote", actor: fans.emma, target: "Adam Hawk", createdAt: "2m ago" },
  { id: "a2", type: "topic", actor: fans.deep, detail: "Fundamental differences in brain learning vs. AI learning", createdAt: "8m ago" },
  { id: "a3", type: "question", actor: fans.crypto, detail: "What are the biggest challenges facing startups today?", createdAt: "15m ago" },
  { id: "a4", type: "vote", actor: fans.neuro, target: "Adam Marblestone", createdAt: "22m ago" },
  { id: "a5", type: "share", actor: fans.sci, target: "Dwarkesh Podcast", createdAt: "35m ago" },
  { id: "a6", type: "vote", actor: fans.alex, target: "Bryan Johnson", createdAt: "1h ago" },
  { id: "a7", type: "vote", actor: fans.maya, target: "Andrej Karpathy", createdAt: "1h ago" },
  { id: "a8", type: "topic", actor: fans.jordan, detail: "Post-scaling-laws AI research question", createdAt: "2h ago" },
  { id: "a9", type: "comment", actor: fans.sam, detail: "on AI alignment thread", createdAt: "2h ago" },
  { id: "a10", type: "vote", actor: fans.lena, target: "Balaji Srinivasan", createdAt: "3h ago" },
  { id: "a11", type: "question", actor: fans.emma, detail: "Is Elon right about AI compute in space?", createdAt: "4h ago" },
  { id: "a12", type: "vote", actor: fans.deep, target: "Fei-Fei Li", createdAt: "5h ago" },
];

// --- Episodes (real data from Dwarkesh Podcast RSS feed) ---
export const v3Episodes: V3Episode[] = [
  {
    id: "e1",
    title: "How cosplaying Ancient Rome led to the scientific revolution",
    guestName: "Ada Palmer",
    guestImage: "",
    date: "Mar 6, 2026",
    duration: "2h 02m",
    description: "Renaissance history is so much wilder and weirder than you would have expected. Ada Palmer on how imitating antiquity accidentally sparked modernity.",
    listenUrl: "https://www.dwarkesh.com/p/ada-palmer",
    isFeatured: true,
  },
  {
    id: "e2",
    title: "\"We are near the end of the exponential\"",
    guestName: "Dario Amodei",
    guestImage: "",
    date: "Feb 13, 2026",
    duration: "2h 22m",
    description: "Anthropic CEO Dario Amodei on the trajectory of AI scaling, safety research at the frontier, and what happens when exponential growth slows.",
    listenUrl: "https://www.dwarkesh.com/p/dario-amodei-2",
  },
  {
    id: "e3",
    title: "\"In 36 months, the cheapest place to put AI will be space\"",
    guestName: "Elon Musk",
    guestImage: "",
    date: "Feb 5, 2026",
    duration: "2h 49m",
    description: "Elon Musk on Starship, xAI, the economics of space-based compute, and why he thinks AI development will move off-planet.",
    listenUrl: "https://www.dwarkesh.com/p/elon-musk",
  },
  {
    id: "e4",
    title: "AI is missing something fundamental about the brain",
    guestName: "Adam Marblestone",
    guestImage: "",
    date: "Dec 30, 2025",
    duration: "1h 49m",
    description: "Adam Marblestone on why current AI architectures are missing key insights from neuroscience, and what a brain-inspired approach would look like.",
    listenUrl: "https://www.dwarkesh.com/p/adam-marblestone",
  },
  {
    id: "e5",
    title: "Why Russia Lost the Cold War",
    guestName: "Sarah Paine",
    guestImage: "",
    date: "Dec 19, 2025",
    duration: "1h 54m",
    description: "Yale historian Sarah Paine on the actual mechanisms of Soviet collapse, and what modern powers should learn from Russia's strategic failures.",
    listenUrl: "https://www.dwarkesh.com/p/sarah-paine-cold-war",
  },
  {
    id: "e6",
    title: "We're moving from the age of scaling to the age of research",
    guestName: "Ilya Sutskever",
    guestImage: "",
    date: "Nov 25, 2025",
    duration: "1h 36m",
    description: "Ilya Sutskever on why scaling alone won't get us to AGI, the future of deep learning research, and what comes after the transformer.",
    listenUrl: "https://www.dwarkesh.com/p/ilya-sutskever-2",
  },
  {
    id: "e7",
    title: "How Microsoft is preparing for AGI",
    guestName: "Satya Nadella",
    guestImage: "",
    date: "Nov 12, 2025",
    duration: "1h 27m",
    description: "Satya Nadella on Microsoft's AI strategy, the OpenAI partnership, and how the world's largest software company is restructuring for the AGI era.",
    listenUrl: "https://www.dwarkesh.com/p/satya-nadella-2",
  },
  {
    id: "e8",
    title: "AGI is still a decade away",
    guestName: "Andrej Karpathy",
    guestImage: "",
    date: "Oct 17, 2025",
    duration: "2h 25m",
    description: "Andrej Karpathy on why AGI timelines are longer than people think, the limits of current architectures, and what it means to truly understand intelligence.",
    listenUrl: "https://www.dwarkesh.com/p/andrej-karpathy",
  },
];

// --- Featured Episode + Episode DNA ---
export const v3FeaturedEpisode = v3Episodes[0];

export const v3EpisodeClaims: V3EpisodeClaim[] = [
  { id: "c1", claim: "\"The Renaissance was basically a giant LARP of Ancient Rome\"", agreeCount: 142, disagreeCount: 56, isContrarian: true, tags: ["history", "culture"] },
  { id: "c2", claim: "\"We are near the end of the exponential\" — scaling laws are plateauing", agreeCount: 287, disagreeCount: 189, isContrarian: true, tags: ["AI", "scaling"] },
  { id: "c3", claim: "\"In 36 months, the cheapest place for AI compute will be space\"", agreeCount: 98, disagreeCount: 267, isContrarian: true, tags: ["AI", "space"] },
  { id: "c4", claim: "\"Current AI is fundamentally missing something about how brains learn\"", agreeCount: 312, disagreeCount: 34, tags: ["neuroscience", "AI"] },
  { id: "c5", claim: "\"AGI is still a decade away\" — near-term timelines are overhyped", agreeCount: 156, disagreeCount: 123, isContrarian: true, tags: ["AGI", "timelines"] },
];

// --- Your Questions for Dwarkesh ---
export const v3YourQuestions = [
  { id: "q1", text: "After Dario said scaling is ending, should labs pivot to research-driven approaches like Ilya suggests?", upvotes: 14, submitter: fans.emma },
  { id: "q2", text: "Is Elon's space-compute thesis actually feasible with current launch costs?", upvotes: 9, submitter: fans.deep },
];

// --- Hot Clips ---
export const v3Clips: V3Clip[] = [
  { id: "cl1", title: "\"We are near the end of the exponential\"", episodeTitle: "Dario Amodei — We are near the end of the exponential", guestName: "Dario Amodei", duration: "3:47", playCount: 24800 },
  { id: "cl2", title: "\"The cheapest place for AI will be space\"", episodeTitle: "Elon Musk interview", guestName: "Elon Musk", duration: "2:12", playCount: 31200 },
  { id: "cl3", title: "\"AGI is still a decade away\"", episodeTitle: "Andrej Karpathy — AGI timelines", guestName: "Andrej Karpathy", duration: "4:03", playCount: 18400 },
];

// --- Fan Commentary ---
export const v3Commentary: V3Commentary[] = [
  {
    id: "fc1",
    author: { name: "denny_j", handle: "@denny_j", avatar: "" },
    text: "The Dario episode was a watershed moment. When the CEO of Anthropic says 'we are near the end of the exponential,' that's not a throwaway line — it's a signal that the entire AI industry narrative is about to shift. Dwarkesh pressed him perfectly on what comes next.",
    upvotes: 234,
    isAI: false,
    source: "x",
    tags: ["AI", "scaling"],
    createdAt: "3w ago",
  },
  {
    id: "fc2",
    author: { name: "denno_wolf", handle: "@denno_wolf", avatar: "" },
    text: "The Elon episode was wild. Space-based AI compute sounds insane until you actually run the numbers on energy costs and cooling. Dwarkesh got him to lay out the economic case in a way I haven't seen anywhere else.",
    upvotes: 189,
    isAI: false,
    source: "dlogos",
    tags: ["AI", "space"],
    createdAt: "1mo ago",
  },
  {
    id: "fc3",
    author: { name: "maya.codes", handle: "@maya.codes", avatar: "" },
    text: "Nobody talks about how Dwarkesh's prep is basically a PhD-level lit review before each episode. The Mark Zuckerberg interview had more technical depth than most NeurIPS panels. This is what happens when the interviewer actually reads the papers.",
    upvotes: 156,
    isAI: false,
    source: "instagram",
    tags: ["meta", "interview quality"],
    createdAt: "2w ago",
  },
];

// --- Fan Dialogues ---
export const v3Dialogues: V3Dialogue[] = [
  {
    id: "d1",
    title: "Is scaling really ending?",
    tags: [
      { label: "Dario vs. Ilya", color: "amber" },
      { label: "Scaling Laws", color: "rose" },
      { label: "Post-Transformer", color: "green" },
    ],
    participants: [fans.emma, fans.deep, fans.crypto, fans.neuro],
    replyCount: 47,
    lastActivity: "3h ago",
  },
  {
    id: "d2",
    title: "Neuroscience-inspired AI",
    tags: [
      { label: "Marblestone thesis", color: "purple" },
      { label: "Brain vs. Silicon", color: "blue" },
    ],
    participants: [fans.sci, fans.maya, fans.jordan],
    replyCount: 31,
    lastActivity: "8h ago",
  },
  {
    id: "d3",
    title: "Did the Renaissance really start as a LARP?",
    tags: [
      { label: "Ada Palmer", color: "amber" },
      { label: "History of Science", color: "green" },
    ],
    participants: [fans.alex, fans.lena, fans.sam, fans.emma],
    replyCount: 22,
    lastActivity: "1d ago",
  },
];

// --- Community Leaderboard ---
export const v3Contributors: V3Contributor[] = [
  { rank: 1, user: { name: "emma_j", handle: "@emma_j", avatar: "" }, points: 2840, badge: "gold" },
  { rank: 2, user: { name: "deep_thinker_99", handle: "@deep_thinker_99", avatar: "" }, points: 2210, badge: "silver" },
  { rank: 3, user: { name: "crypto_dao", handle: "@crypto_dao", avatar: "" }, points: 1890, badge: "bronze" },
  { rank: 4, user: { name: "neuro_nerd", handle: "@neuro_nerd", avatar: "" }, points: 1450 },
  { rank: 5, user: { name: "sci_sophie", handle: "@sci_sophie", avatar: "" }, points: 1320 },
];

// --- Data Insights Charts ---
export const v3ContentSpread: V3InsightChart = {
  title: "Content Spread",
  description: "Topic distribution across episodes",
  type: "pie",
  data: [
    { label: "AI & ML", value: 40 },
    { label: "History", value: 20 },
    { label: "Science", value: 15 },
    { label: "Neuroscience", value: 15 },
    { label: "Economics", value: 10 },
  ],
};

export const v3FanParticipation: V3InsightChart = {
  title: "Fan Participation",
  description: "Monthly active engagement",
  type: "area",
  data: [
    { label: "Oct", value: 3 },
    { label: "Nov", value: 5 },
    { label: "Dec", value: 8 },
    { label: "Jan", value: 12 },
    { label: "Feb", value: 18 },
    { label: "Mar", value: 25 },
  ],
};

export const v3TopicEvolution: V3InsightChart = {
  title: "Topic Evolution",
  description: "How conversation themes shift over time",
  type: "bar",
  data: [
    { label: "Oct", value: 45, category: "AI" },
    { label: "Oct", value: 30, category: "History" },
    { label: "Oct", value: 25, category: "Science" },
    { label: "Nov", value: 52, category: "AI" },
    { label: "Nov", value: 28, category: "History" },
    { label: "Nov", value: 20, category: "Science" },
    { label: "Dec", value: 60, category: "AI" },
    { label: "Dec", value: 25, category: "History" },
    { label: "Dec", value: 15, category: "Science" },
    { label: "Jan", value: 48, category: "AI" },
    { label: "Jan", value: 35, category: "History" },
    { label: "Jan", value: 17, category: "Science" },
    { label: "Feb", value: 65, category: "AI" },
    { label: "Feb", value: 20, category: "History" },
    { label: "Feb", value: 15, category: "Science" },
    { label: "Mar", value: 55, category: "AI" },
    { label: "Mar", value: 30, category: "History" },
    { label: "Mar", value: 15, category: "Science" },
  ],
};

// --- Similar Pods ---
export interface SimilarPod {
  name: string;
  slug: string;
  imageUrl: string;
  host: string;
  description: string;
}

export const v3SimilarPods: SimilarPod[] = [
  {
    name: "Lex Fridman Podcast",
    slug: "lex-fridman-podcast-59df6319",
    imageUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/3e/e3/9c/3ee39c89-de08-47a6-7f3d-3849cef6d255/mza_16657851278549137484.png/600x600bb.jpg",
    host: "Lex Fridman",
    description: "Long-form conversations about AI, science, and the nature of intelligence.",
  },
  {
    name: "Conversations with Tyler",
    slug: "conversations-with-tyler-f5dc051a",
    imageUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/e9/5f/21/e95f218a-2962-8ae4-7e85-a006bb2b7d3b/mza_11200897794344120781.jpg/600x600bb.jpg",
    host: "Tyler Cowen",
    description: "Tyler Cowen engages with today's most underrated thinkers in economics, culture, and beyond.",
  },
  {
    name: "Theories of Everything",
    slug: "theories-of-everything-with-curt-jaimungal-cb6e88e4",
    imageUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/d9/10/92/d910921d-fd07-108f-8308-307142b1b22a/mza_16447719583857190213.jpeg/600x600bb.jpg",
    host: "Curt Jaimungal",
    description: "Exploring physics, consciousness, and the fundamental nature of reality.",
  },
];
