import type {
  V3PodcastMeta,
  V3Stats,
  V3Nominee,
  V3Topic,
  V3Activity,
  V3Episode,
  V3Contributor,
  V3_1ShowcaseEpisode,
  V3_1EpisodePossibility,
  V3_1Countdown,
  V3_1MilestoneProgress,
  NominationCardData,
  TopicCardData,
} from "./types";
import type { SpotlightEpisodeData } from "@/components/podcast/v3/V3SpotlightEpisode";
import type { SimilarPod } from "@/prototypes/v3-dwarkesh/components/data";

// --- Podcast Meta ---
// Real Tucker Carlson podcast artwork from Apple Podcasts CDN
const TC_PODCAST_ART = "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/ed/4a/a4/ed4aa47c-dbe6-d055-233c-58d8eef48457/mza_16730401749162715650.jpg/640x640bb.png";

export const v31PodcastMeta: V3PodcastMeta = {
  name: "Tucker Carlson",
  host: "Tucker Carlson",
  hosts: [],
  hostImage: "https://pbs.twimg.com/profile_images/1777044685227847680/LH7JlnFc.jpg",
  image: TC_PODCAST_ART,
  description: "Tucker Carlson interviews the world's most interesting people on topics that matter.",
  zeitgeistBio: "One of the most-watched political commentators in America, known for long-form interviews that challenge mainstream narratives.",
  heroTitle: "Help Shape the Tucker Carlson Show",
  genreTags: ["Politics", "Commentary", "Interviews"],
  socialLinks: [
    { name: "Website", url: "https://tuckercarlson.com", platform: "website" },
    { name: "X", url: "https://x.com/TuckerCarlson", platform: "x" },
    { name: "YouTube", url: "https://youtube.com/@TuckerCarlson", platform: "youtube" },
    { name: "Apple Podcasts", url: "https://podcasts.apple.com/tucker-carlson", platform: "apple" },
    { name: "Spotify", url: "https://open.spotify.com/show/tucker-carlson", platform: "spotify" },
  ],
};

// --- Stats ---
export const v31Stats: V3Stats = {
  guestNominations: 47,
  totalVotes: 1234,
  totalPledged: 0,
  questionsCovered: 89,
  activeFans: 312,
  ranking: 5,
};

// --- Nominees ---
// Using real profile images from public sources (Twitter/X profile pictures)
export const v31Nominees: V3Nominee[] = [
  {
    rank: 1,
    name: "Mehdi Hasan",
    xHandle: "mehdirhasan",
    image: "https://pbs.twimg.com/profile_images/1946967919188996096/RX142lgr.jpg",
    field: "Journalism",
    voteCount: 342,
    topicCount: 12,
    trendDirection: "up",
    trendDelta: 28,
  },
  {
    rank: 2,
    name: "Noam Chomsky",
    xHandle: "noaborchomsky",
    image: "https://upload.wikimedia.org/wikipedia/commons/7/76/Noam_Chomsky_portrait_2015.jpg",
    field: "Linguistics",
    voteCount: 289,
    topicCount: 8,
    trendDirection: "stable",
    trendDelta: 3,
  },
  {
    rank: 3,
    name: "Norman Finkelstein",
    xHandle: "NormFinkelstein",
    image: "https://pbs.twimg.com/profile_images/1904933748015255552/k43GMz63.jpg",
    field: "Political Science",
    voteCount: 256,
    topicCount: 9,
    trendDirection: "up",
    trendDelta: 15,
  },
  {
    rank: 4,
    name: "Glenn Greenwald",
    xHandle: "ggreenwald",
    image: "https://pbs.twimg.com/profile_images/1579546696236793870/ZML8GjGs.jpg",
    field: "Investigative Journalism",
    voteCount: 198,
    topicCount: 6,
    trendDirection: "down",
    trendDelta: 5,
  },
  {
    rank: 5,
    name: "Tulsi Gabbard",
    xHandle: "TulsiGabbard",
    image: "https://pbs.twimg.com/profile_images/1861101459362906112/Bze09x_K.jpg",
    field: "Politics",
    voteCount: 175,
    topicCount: 7,
    trendDirection: "up",
    trendDelta: 12,
  },
  {
    rank: 6,
    name: "Peter Thiel",
    xHandle: "peterthiel",
    image: "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b5/Peter_Thiel_%28cropped%29.jpg/440px-Peter_Thiel_%28cropped%29.jpg",
    field: "Technology / Venture Capital",
    voteCount: 156,
    topicCount: 5,
    trendDirection: "stable",
    trendDelta: 1,
  },
  {
    rank: 7,
    name: "RFK Jr.",
    xHandle: "RobertKennedyJr",
    image: "https://pbs.twimg.com/profile_images/1741997727396749312/VnKbfL5x.jpg",
    field: "Public Health / Law",
    voteCount: 134,
    topicCount: 4,
    trendDirection: "down",
    trendDelta: 8,
  },
];

// --- Topics ---
export const v31Topics: V3Topic[] = [
  {
    id: "t1",
    text: "The Genocide in Palestine",
    type: "statement",
    upvotes: 287,
    submitter: { name: "Yara K.", handle: "yaraK", avatar: "" },
    tags: ["Geopolitics", "Human Rights"],
    createdAt: "2026-03-10T14:00:00Z",
  },
  {
    id: "t2",
    text: "Cancelation of Prince of Persia Sands of Time Remake",
    type: "statement",
    upvotes: 156,
    submitter: { name: "Alex G.", handle: "alexG", avatar: "" },
    tags: ["Gaming", "Culture"],
    createdAt: "2026-03-09T10:00:00Z",
  },
  {
    id: "t3",
    text: "Media Bias in Covering the Middle East",
    type: "statement",
    upvotes: 198,
    submitter: { name: "Sarah M.", handle: "sarahM", avatar: "" },
    tags: ["Media", "Geopolitics"],
    createdAt: "2026-03-08T16:30:00Z",
  },
  {
    id: "t4",
    text: "Why is the US still funding foreign wars instead of fixing infrastructure at home?",
    type: "question",
    upvotes: 167,
    submitter: { name: "Jake R.", handle: "jakeR", avatar: "" },
    tags: ["Foreign Policy", "Domestic"],
    createdAt: "2026-03-07T09:15:00Z",
  },
  {
    id: "t5",
    text: "The Rise of Independent Media",
    type: "statement",
    upvotes: 145,
    submitter: { name: "Mia L.", handle: "miaL", avatar: "" },
    tags: ["Media", "Culture"],
    createdAt: "2026-03-06T12:00:00Z",
  },
  {
    id: "t6",
    text: "What would it take to end the two-party system?",
    type: "question",
    upvotes: 132,
    submitter: { name: "Chris D.", handle: "chrisD", avatar: "" },
    tags: ["Politics", "Reform"],
    createdAt: "2026-03-05T18:45:00Z",
  },
  {
    id: "t7",
    text: "The surveillance state and what Americans gave up after 9/11",
    type: "statement",
    upvotes: 121,
    submitter: { name: "Dana F.", handle: "danaF", avatar: "" },
    tags: ["Government", "Civil Liberties"],
    createdAt: "2026-03-04T11:00:00Z",
  },
  {
    id: "t8",
    text: "Has the Federal Reserve done more harm than good?",
    type: "question",
    upvotes: 108,
    submitter: { name: "Marcus B.", handle: "marcusB", avatar: "" },
    tags: ["Economics", "Finance"],
    createdAt: "2026-03-03T14:30:00Z",
  },
  {
    id: "t9",
    text: "Big Pharma's influence on health policy and public trust",
    type: "statement",
    upvotes: 97,
    submitter: { name: "Priya N.", handle: "priyaN", avatar: "" },
    tags: ["Health", "Policy"],
    createdAt: "2026-03-02T09:00:00Z",
  },
];

export const v31PastTopics: V3Topic[] = [
  {
    id: "pt1",
    text: "UFO/UAP Disclosure",
    type: "statement",
    upvotes: 412,
    submitter: { name: "David R.", handle: "davidR", avatar: "" },
    tags: ["Government", "Transparency"],
    createdAt: "2026-02-20T10:00:00Z",
    coveredIn: { episodeTitle: "David Grusch — The UFO Whistleblower", guest: "David Grusch", date: "Feb 2026" },
  },
];

// --- Showcase Episodes ---
// Using real YouTube thumbnail URLs (i.ytimg.com/vi/{VIDEO_ID}/maxresdefault.jpg)
// and real guest profile images
export const v31ShowcaseEpisodes: V3_1ShowcaseEpisode[] = [
  {
    id: "se1",
    title: "Vladimir Putin — The Full Interview",
    guestName: "Vladimir Putin",
    guestImage: "https://i.ytimg.com/vi/fOCWBhuDdDo/maxresdefault.jpg",
    date: "Feb 2024",
    duration: "2h 07m",
    description: "Tucker's exclusive sit-down with the Russian president covering NATO expansion, Ukraine, and the future of US-Russia relations.",
    thumbnailUrl: "https://i.ytimg.com/vi/fOCWBhuDdDo/maxresdefault.jpg",
    shapedByFans: false,
    insights: [
      { text: "Putin traces the conflict to NATO's eastward expansion since 1999, framing it as a broken promise to Gorbachev.", tags: ["NATO", "History"] },
      { text: "Claims Russia was open to negotiation in Istanbul 2022 but the deal was blocked by Western pressure on Zelensky.", tags: ["Diplomacy", "Ukraine"] },
      { text: "Describes a multipolar world order where BRICS nations increasingly bypass the dollar for bilateral trade.", tags: ["BRICS", "Economics"] },
    ],
    unansweredQuestions: [
      { text: "If NATO stopped expanding, would Russia return Crimea to Ukrainian sovereignty?" },
      { text: "How does Russia plan to sustain its war economy if commodity prices drop?" },
    ],
  },
  {
    id: "se2",
    title: "Volodymyr Zelensky — The War, Trump & Peace",
    guestName: "Volodymyr Zelensky",
    guestImage: "https://i.ytimg.com/vi/S5s1bPBJLNQ/maxresdefault.jpg",
    date: "Jul 2024",
    duration: "1h 30m",
    description: "President Zelensky sits down with Tucker to discuss the ongoing war, NATO, Trump, and paths to peace.",
    thumbnailUrl: "https://i.ytimg.com/vi/S5s1bPBJLNQ/maxresdefault.jpg",
    shapedByFans: true,
    insights: [
      { text: "Zelensky argues that only credible security guarantees — not just ceasefires — can end the war, because Russia broke every prior agreement.", tags: ["Security", "Diplomacy"] },
      { text: "He frames the conflict as a test for the global order: if nuclear-armed nations can annex territory, every small country is at risk.", tags: ["Geopolitics", "International Law"] },
      { text: "Acknowledges Ukraine's dependence on Western arms but insists Ukraine is doing the fighting that NATO won't do directly.", tags: ["NATO", "Military"] },
    ],
    unansweredQuestions: [
      { text: "What territorial concessions, if any, would Ukraine consider for lasting peace?" },
      { text: "How does Ukraine plan to sustain its military without indefinite Western support?" },
      { text: "Would Ukraine accept a peace deal that doesn't include Crimea?" },
    ],
  },
  {
    id: "se3",
    title: "Mike Benz — The Censorship Industrial Complex",
    guestName: "Mike Benz",
    guestImage: "https://i.ytimg.com/vi/TRCeGSFCo-I/maxresdefault.jpg",
    date: "Jan 2026",
    duration: "1h 52m",
    description: "A deep dive into how government agencies work with NGOs and tech companies to control online speech.",
    thumbnailUrl: "https://i.ytimg.com/vi/TRCeGSFCo-I/maxresdefault.jpg",
    shapedByFans: false,
    insights: [
      { text: "The State Department funds over 40 NGOs whose sole purpose is flagging social media content for removal.", tags: ["Censorship", "Government"] },
      { text: "After 2016, 'counter-disinformation' became the rebranding of intelligence community influence operations for domestic use.", tags: ["Intelligence", "Media"] },
      { text: "The EU's Digital Services Act gives unelected bureaucrats the power to fine platforms 6% of global revenue for non-compliance.", tags: ["EU", "Regulation"] },
    ],
    unansweredQuestions: [
      { text: "How do we distinguish legitimate counter-terrorism from political censorship?" },
      { text: "If these NGOs were defunded, what alternative mechanism would handle actual disinformation?" },
      { text: "Is there any evidence that content moderation has reduced radicalization?" },
    ],
  },
  {
    id: "se4",
    title: "Larry Sinclair — The Untold Story",
    guestName: "Larry Sinclair",
    guestImage: "https://i.ytimg.com/vi/bCwQz-rCJQg/maxresdefault.jpg",
    date: "Dec 2025",
    duration: "1h 22m",
    description: "An explosive sit-down about allegations, media suppression, and the political establishment's response.",
    thumbnailUrl: "https://i.ytimg.com/vi/bCwQz-rCJQg/maxresdefault.jpg",
    shapedByFans: true,
    insights: [
      { text: "Sinclair claims multiple media outlets spiked the story after pressure from political operatives — names names and dates.", tags: ["Media", "Politics"] },
      { text: "The interview reveals how defamation lawsuits are used as silencing tools rather than genuine legal remedies.", tags: ["Free Speech", "Law"] },
      { text: "Tucker highlights the double standard in how certain allegations are treated based on the target's political affiliation.", tags: ["Media Bias", "Power"] },
    ],
    unansweredQuestions: [
      { text: "Why did no major outlet independently verify or debunk these specific claims?" },
      { text: "What legal protections exist for sources who come forward against powerful figures?" },
    ],
  },
  {
    id: "se5",
    title: "Lex Fridman — AI, Power & the Future",
    guestName: "Lex Fridman",
    guestImage: "https://i.ytimg.com/vi/lbB0wUJkYBo/maxresdefault.jpg",
    date: "Nov 2025",
    duration: "2h 15m",
    description: "Tucker and Lex go deep on artificial intelligence, government surveillance, and the meaning of freedom.",
    thumbnailUrl: "https://i.ytimg.com/vi/lbB0wUJkYBo/maxresdefault.jpg",
    shapedByFans: true,
    insights: [
      { text: "AI regulation discussions are dominated by the same companies that would benefit most from regulatory capture.", tags: ["AI", "Regulation"] },
      { text: "The real danger isn't superintelligence — it's mediocre AI deployed at scale with no accountability for errors.", tags: ["AI Safety", "Technology"] },
      { text: "Government surveillance expanded post-9/11 under 'temporary' measures that became permanent — AI surveillance follows the same playbook.", tags: ["Surveillance", "Government"] },
    ],
    unansweredQuestions: [
      { text: "Can open-source AI prevent the concentration of power that closed-source models create?" },
      { text: "What happens to democratic governance when AI can predict and influence voting behavior at scale?" },
    ],
  },
];

// --- Spotlight Episode (reuse pattern from V3) ---
export const v31SpotlightEpisode: SpotlightEpisodeData = {
  title: "Vladimir Putin — The Full Interview",
  guestName: "Vladimir Putin",
  date: "Feb 2024",
  duration: "2h 07m",
  youtubeUrl: "https://www.youtube.com/watch?v=fOCWBhuDdDo",
  insights: v31ShowcaseEpisodes[0].insights,
  unansweredQuestions: v31ShowcaseEpisodes[0].unansweredQuestions,
};

// --- Episode Possibilities ---
const PODCAST_IMAGE = TC_PODCAST_ART;

// Guest images for possibility cards
const GUEST_IMAGES = {
  mehdiHasan: "https://pbs.twimg.com/profile_images/1946967919188996096/RX142lgr.jpg",
  noamChomsky: "https://upload.wikimedia.org/wikipedia/commons/7/76/Noam_Chomsky_portrait_2015.jpg",
  normanFinkelstein: "https://pbs.twimg.com/profile_images/1904933748015255552/k43GMz63.jpg",
  glennGreenwald: "https://pbs.twimg.com/profile_images/1579546696236793870/ZML8GjGs.jpg",
};

// Accent colours per guest — derived from dominant tones in their portrait.
// In production, fast-average-color would extract these dynamically client-side.
const GUEST_ACCENTS: Record<string, string> = {
  mehdiHasan:        "#3b82f6", // cool blue — studio portrait, blue-shifted lighting
  noamChomsky:       "#10b981", // emerald — outdoor/natural green tones
  normanFinkelstein: "#826bff", // violet — dark academic portrait, cool cast
  glennGreenwald:    "#f59e0b", // amber — warm investigative energy
};

export const v31EpisodePossibilities: V3_1EpisodePossibility[] = [
  {
    id: "ep1",
    guest: { name: "Mehdi Hasan", xHandle: "mehdirhasan", image: GUEST_IMAGES.mehdiHasan, field: "Journalism", rank: 1, totalTopGuests: 3 },
    topic: { id: "t1", title: "The Genocide in Palestine", category: "Geopolitics", voteCount: 287 },
    hypotheticalTitle: "Mehdi Hasan on The Genocide in Palestine",
    accentColor: GUEST_ACCENTS.mehdiHasan,
    questions: [
      { id: "q1", text: "How do you respond to accusations that your coverage is one-sided?", voteCount: 156 },
      { id: "q2", text: "What would a just resolution look like in your view?", voteCount: 134 },
      { id: "q3", text: "Why did mainstream media take so long to use the word 'genocide'?", voteCount: 98 },
      { id: "q3b", text: "How has social media changed the way this conflict is perceived globally?", voteCount: 76 },
      { id: "q3c", text: "What role do think tanks play in shaping US Middle East policy?", voteCount: 52 },
    ],
    totalVotes: 342,
    voteMilestone: 500,
    podcastImage: PODCAST_IMAGE,
  },
  {
    id: "ep2",
    guest: { name: "Mehdi Hasan", xHandle: "mehdirhasan", image: GUEST_IMAGES.mehdiHasan, field: "Journalism", rank: 1, totalTopGuests: 3 },
    topic: { id: "t3", title: "Media Bias in Covering the Middle East", category: "Media", voteCount: 198 },
    hypotheticalTitle: "Mehdi Hasan on Media Bias in the Middle East",
    accentColor: GUEST_ACCENTS.mehdiHasan,
    questions: [
      { id: "q4", text: "Can you name specific instances where framing changed the narrative?", voteCount: 112 },
      { id: "q5", text: "Is independent media actually less biased, or just differently biased?", voteCount: 89 },
      { id: "q6", text: "How do advertising dollars influence editorial decisions?", voteCount: 67 },
      { id: "q6b", text: "Why do Western outlets consistently use passive voice when reporting Palestinian casualties?", voteCount: 45 },
    ],
    totalVotes: 310,
    voteMilestone: 500,
    podcastImage: PODCAST_IMAGE,
  },
  {
    id: "ep3",
    guest: { name: "Noam Chomsky", xHandle: "noaborchomsky", image: GUEST_IMAGES.noamChomsky, field: "Linguistics", rank: 2, totalTopGuests: 3 },
    topic: { id: "t1", title: "The Genocide in Palestine", category: "Geopolitics", voteCount: 287 },
    hypotheticalTitle: "Noam Chomsky on The Genocide in Palestine",
    accentColor: GUEST_ACCENTS.noamChomsky,
    questions: [
      { id: "q7", text: "How does this compare to other historical genocides you've studied?", voteCount: 145 },
      { id: "q8", text: "What role does US military aid play in enabling the conflict?", voteCount: 132 },
      { id: "q9", text: "Is there a path to accountability through international law?", voteCount: 87 },
      { id: "q9b", text: "How do you see the Boycott, Divestment, Sanctions movement evolving?", voteCount: 63 },
    ],
    totalVotes: 289,
    voteMilestone: 500,
    podcastImage: PODCAST_IMAGE,
  },
  {
    id: "ep4",
    guest: { name: "Norman Finkelstein", xHandle: "NormFinkelstein", image: GUEST_IMAGES.normanFinkelstein, field: "Political Science", rank: 3, totalTopGuests: 3 },
    topic: { id: "t1", title: "The Genocide in Palestine", category: "Geopolitics", voteCount: 287 },
    hypotheticalTitle: "Norman Finkelstein on The Genocide in Palestine",
    accentColor: GUEST_ACCENTS.normanFinkelstein,
    questions: [
      { id: "q10", text: "How has the discourse shifted since October 7th?", voteCount: 123 },
      { id: "q11", text: "What's the strongest argument against the genocide framing?", voteCount: 98 },
      { id: "q12", text: "Why did your academic career suffer for your views?", voteCount: 76 },
      { id: "q13", text: "Is the two-state solution still viable?", voteCount: 65 },
      { id: "q13b", text: "How do you respond to Dershowitz's criticism of your scholarship?", voteCount: 43 },
    ],
    totalVotes: 256,
    voteMilestone: 500,
    podcastImage: PODCAST_IMAGE,
  },
  {
    id: "ep5",
    guest: { name: "Noam Chomsky", xHandle: "noaborchomsky", image: GUEST_IMAGES.noamChomsky, field: "Linguistics", rank: 2, totalTopGuests: 3 },
    topic: { id: "t3", title: "Media Bias in Covering the Middle East", category: "Media", voteCount: 198 },
    hypotheticalTitle: "Noam Chomsky on Manufacturing Consent in the Middle East",
    accentColor: GUEST_ACCENTS.noamChomsky,
    questions: [
      { id: "q14", text: "Has the 'Manufacturing Consent' model gotten better or worse with social media?", voteCount: 167 },
      { id: "q15", text: "Which media outlets do you consider least compromised?", voteCount: 98 },
      { id: "q16", text: "Can algorithmic curation be more dangerous than editorial bias?", voteCount: 78 },
    ],
    totalVotes: 275,
    voteMilestone: 500,
    podcastImage: PODCAST_IMAGE,
  },
  {
    id: "ep6",
    guest: { name: "Norman Finkelstein", xHandle: "NormFinkelstein", image: GUEST_IMAGES.normanFinkelstein, field: "Political Science", rank: 3, totalTopGuests: 3 },
    topic: { id: "t5", title: "The Rise of Independent Media", category: "Media", voteCount: 145 },
    hypotheticalTitle: "Norman Finkelstein on Why Independent Media Matters",
    accentColor: GUEST_ACCENTS.normanFinkelstein,
    questions: [
      { id: "q17", text: "Is independent media replacing legacy outlets, or just supplementing them?", voteCount: 87 },
      { id: "q18", text: "How do you vet sources when institutional trust is collapsing?", voteCount: 65 },
      { id: "q19", text: "Could a 'Wikipedia model' work for journalism?", voteCount: 54 },
    ],
    totalVotes: 234,
    voteMilestone: 500,
    podcastImage: PODCAST_IMAGE,
  },
  {
    id: "ep7",
    guest: { name: "Glenn Greenwald", xHandle: "ggreenwald", image: GUEST_IMAGES.glennGreenwald, field: "Investigative Journalism", rank: 4, totalTopGuests: 3 },
    topic: { id: "t3", title: "Media Bias in Covering the Middle East", category: "Media", voteCount: 198 },
    hypotheticalTitle: "Glenn Greenwald on the Broken Media Landscape",
    accentColor: GUEST_ACCENTS.glennGreenwald,
    questions: [
      { id: "q20", text: "Why did you leave The Intercept, and what does that say about media independence?", voteCount: 142 },
      { id: "q21", text: "How does the national security state use journalists as proxies?", voteCount: 112 },
      { id: "q22", text: "What's the biggest story the mainstream media is ignoring right now?", voteCount: 98 },
      { id: "q22b", text: "Is there a viable path to reforming corporate media from within?", voteCount: 56 },
    ],
    totalVotes: 198,
    voteMilestone: 500,
    podcastImage: PODCAST_IMAGE,
  },
  {
    id: "ep9",
    guest: { name: "Glenn Greenwald", xHandle: "ggreenwald", image: GUEST_IMAGES.glennGreenwald, field: "Investigative Journalism", rank: 4, totalTopGuests: 3 },
    topic: { id: "t5", title: "The Rise of Independent Media", category: "Media", voteCount: 145 },
    hypotheticalTitle: "Glenn Greenwald on the Future of Independent Media",
    accentColor: GUEST_ACCENTS.glennGreenwald,
    questions: [
      { id: "q30", text: "Can independent media outlets truly survive without corporate backing?", voteCount: 112 },
      { id: "q31", text: "How has Substack changed the economics of investigative journalism?", voteCount: 89 },
      { id: "q32", text: "What's the real reason legacy media is losing trust?", voteCount: 74 },
    ],
    totalVotes: 145,
    voteMilestone: 400,
    podcastImage: PODCAST_IMAGE,
  },
  {
    id: "ep10",
    guest: { name: "Glenn Greenwald", xHandle: "ggreenwald", image: GUEST_IMAGES.glennGreenwald, field: "Investigative Journalism", rank: 4, totalTopGuests: 3 },
    topic: { id: "t4", title: "U.S. Foreign Policy & Endless Wars", category: "Geopolitics", voteCount: 167 },
    hypotheticalTitle: "Glenn Greenwald on the War Machine",
    accentColor: GUEST_ACCENTS.glennGreenwald,
    questions: [
      { id: "q33", text: "Why does Washington keep funding wars that most Americans oppose?", voteCount: 134 },
      { id: "q34", text: "What does the Snowden case reveal about how the national security state operates?", voteCount: 108 },
      { id: "q35", text: "Is there a political faction in either party serious about ending these wars?", voteCount: 82 },
    ],
    totalVotes: 167,
    voteMilestone: 400,
    podcastImage: PODCAST_IMAGE,
  },
  {
    id: "ep8",
    guest: { name: "Mehdi Hasan", xHandle: "mehdirhasan", image: GUEST_IMAGES.mehdiHasan, field: "Journalism", rank: 1, totalTopGuests: 3 },
    topic: { id: "t5", title: "The Rise of Independent Media", category: "Media", voteCount: 145 },
    hypotheticalTitle: "Mehdi Hasan on Building Media Outside the System",
    accentColor: GUEST_ACCENTS.mehdiHasan,
    questions: [
      { id: "q23", text: "Can subscription-funded media truly be independent?", voteCount: 94 },
      { id: "q24", text: "What's the business model for journalism that actually serves the public?", voteCount: 78 },
      { id: "q25", text: "How do you compete with algorithms optimized for outrage?", voteCount: 67 },
    ],
    totalVotes: 278,
    voteMilestone: 500,
    podcastImage: PODCAST_IMAGE,
  },
];

// --- Countdown ---
export const v31Countdown: V3_1Countdown = {
  days: 2,
  hours: 14,
  minutes: 37,
};

// --- Milestone Progress ---
export const v31MilestoneProgress: V3_1MilestoneProgress = {
  currentVotes: 487,
  milestones: [
    { threshold: 100, label: "Community Pick", reached: true },
    { threshold: 500, label: "Guest Priority", reached: false },
    { threshold: 1000, label: "Episode Greenlit", reached: false },
  ],
};

// --- Activities ---
export const v31Activities: V3Activity[] = [
  { id: "a1", type: "vote", actor: { name: "Jordan P.", handle: "jordanP", avatar: "" }, target: "Mehdi Hasan", createdAt: "2026-03-14T10:30:00Z" },
  { id: "a2", type: "topic", actor: { name: "Sarah K.", handle: "sarahK", avatar: "" }, detail: "The Genocide in Palestine", createdAt: "2026-03-14T10:15:00Z" },
  { id: "a3", type: "question", actor: { name: "Mike T.", handle: "mikeT", avatar: "" }, detail: "Why hasn't the UN acted?", createdAt: "2026-03-14T09:45:00Z" },
  { id: "a4", type: "vote", actor: { name: "Lisa M.", handle: "lisaM", avatar: "" }, target: "Norman Finkelstein", createdAt: "2026-03-14T09:30:00Z" },
  { id: "a5", type: "share", actor: { name: "Dave W.", handle: "daveW", avatar: "" }, target: "Tucker Carlson", createdAt: "2026-03-14T09:00:00Z" },
  { id: "a6", type: "comment", actor: { name: "Emma R.", handle: "emmaR", avatar: "" }, detail: "Great guest suggestion!", createdAt: "2026-03-14T08:30:00Z" },
  { id: "a7", type: "vote", actor: { name: "Chris B.", handle: "chrisB", avatar: "" }, target: "Noam Chomsky", createdAt: "2026-03-14T08:00:00Z" },
  { id: "a8", type: "topic", actor: { name: "Priya S.", handle: "priyaS", avatar: "" }, detail: "Media consolidation post-2020", createdAt: "2026-03-14T07:30:00Z" },
];

// --- Episodes (for LatestEpisodes grid) ---
export const v31Episodes: V3Episode[] = [
  {
    id: "e1",
    title: "Vladimir Putin — The Full Interview",
    guestName: "Vladimir Putin",
    guestImage: "https://upload.wikimedia.org/wikipedia/commons/thumb/6/6d/Vladimir_Putin_12_June_2015.jpg/220px-Vladimir_Putin_12_June_2015.jpg",
    artworkUrl: "https://i.ytimg.com/vi/fOCWBhuDdDo/hqdefault.jpg",
    date: "Feb 2024",
    duration: "2h 07m",
    description: "Exclusive sit-down covering NATO expansion, the Ukraine war, and why Russia sees the West as an existential threat.",
    isFeatured: true,
    topics: ["NATO Expansion", "Ukraine War", "Russia-West Relations"],
    questions: [
      "Why did Russia invade Ukraine?",
      "Is a peace deal possible with the West?",
      "Does Putin fear NATO expansion more than sanctions?",
      "What does Russia actually want from negotiations?",
    ],
  },
  {
    id: "e2",
    title: "Volodymyr Zelensky — The War, Trump & Peace",
    guestName: "Volodymyr Zelensky",
    guestImage: "https://upload.wikimedia.org/wikipedia/commons/thumb/8/8c/Volodymyr_Zelensky_official_portrait.jpg/220px-Volodymyr_Zelensky_official_portrait.jpg",
    artworkUrl: "https://i.ytimg.com/vi/S5s1bPBJLNQ/hqdefault.jpg",
    date: "Jul 2024",
    duration: "1h 30m",
    description: "President Zelensky on the ongoing war, Trump's peace overtures, and what Ukraine needs from the West.",
    topics: ["Ukraine War", "Trump Peace Overtures", "Western Aid"],
    questions: [
      "Will Ukraine accept territorial concessions?",
      "What would a fair peace deal look like?",
      "Can Ukraine survive without continued US aid?",
      "Is Zelensky open to direct talks with Putin?",
      "What is Ukraine's endgame?",
    ],
  },
  {
    id: "e3",
    title: "Mike Benz — The Censorship Industrial Complex",
    guestName: "Mike Benz",
    guestImage: "https://pbs.twimg.com/profile_images/1627820567956615168/E2e4JQGk_400x400.jpg",
    artworkUrl: "https://i.ytimg.com/vi/TRCeGSFCo-I/hqdefault.jpg",
    date: "Jan 2026",
    duration: "1h 52m",
    description: "How government agencies, NGOs, and tech platforms quietly built an infrastructure to control online speech.",
    topics: ["Government Censorship", "Deep State", "Free Speech Online"],
    questions: [
      "Who funds these censorship operations?",
      "Can free speech on the internet be restored?",
      "Which agencies coordinate content suppression?",
      "Has Elon's Twitter acquisition changed anything?",
    ],
  },
  {
    id: "e4",
    title: "Larry Sinclair — The Untold Story",
    guestName: "Larry Sinclair",
    guestImage: "https://i.ytimg.com/vi/bCwQz-rCJQg/mqdefault.jpg",
    artworkUrl: "https://i.ytimg.com/vi/bCwQz-rCJQg/hqdefault.jpg",
    date: "Dec 2025",
    duration: "1h 22m",
    description: "Allegations, a decade of media suppression, and the machinery that kept this story buried.",
    topics: ["Media Suppression", "Political Corruption", "Obama Era"],
    questions: [
      "Why did the mainstream media ignore this story?",
      "What evidence exists?",
      "Why did it take this long to surface?",
    ],
  },
  {
    id: "e5",
    title: "Lex Fridman — AI, Power & the Future",
    guestName: "Lex Fridman",
    guestImage: "https://pbs.twimg.com/profile_images/1511759975885168644/pWIwFP0__400x400.jpg",
    artworkUrl: "https://i.ytimg.com/vi/lbB0wUJkYBo/hqdefault.jpg",
    date: "Nov 2025",
    duration: "2h 15m",
    description: "AI timelines, government surveillance programs, and what the convergence of AI and state power means for human freedom.",
    topics: ["AI Safety", "Government Surveillance", "Human Freedom"],
    questions: [
      "Is AGI closer than we think?",
      "Should AI development be regulated by the state?",
      "Does AI make authoritarianism easier to sustain?",
      "What's Lex's actual AGI timeline?",
    ],
  },
  {
    id: "e6",
    title: "Ice Cube — Hollywood, BIG3, and Black Ownership",
    guestName: "Ice Cube",
    guestImage: "https://pbs.twimg.com/profile_images/1626007875540951040/PyCmNF8w_400x400.jpg",
    artworkUrl: "https://i.ytimg.com/vi/K7pMzFcBOjc/hqdefault.jpg",
    date: "Nov 2025",
    duration: "1h 15m",
    description: "Building economic empires outside Hollywood gatekeepers, the BIG3 basketball league, and the politics of Black ownership.",
    topics: ["Black Economic Ownership", "Hollywood Power", "BIG3 League"],
    questions: ["Why doesn't Hollywood invest in Black-owned properties?", "Can BIG3 rival the NBA?", "How did Contract With Black America gain traction?"],
  },
  {
    id: "e7",
    title: "Elon Musk — DOGE, Twitter & the Deep State",
    guestName: "Elon Musk",
    guestImage: "https://pbs.twimg.com/profile_images/1815749056821346304/jK3-sYMJ_400x400.jpg",
    artworkUrl: "https://i.ytimg.com/vi/Z7mrKcVCOe8/hqdefault.jpg",
    date: "Feb 2025",
    duration: "1h 48m",
    description: "Elon on running DOGE, what he found inside the federal government, and why he bought Twitter.",
    topics: ["DOGE", "Government Waste", "Free Speech & Twitter"],
    questions: [
      "What's the most shocking waste Elon found in the federal budget?",
      "Will DOGE actually cut a trillion dollars?",
      "Does Elon regret buying Twitter?",
      "Is he worried about retaliation from the deep state?",
    ],
  },
  {
    id: "e8",
    title: "RFK Jr. — Vaccines, Corruption & Health Freedom",
    guestName: "Robert F. Kennedy Jr.",
    guestImage: "https://pbs.twimg.com/profile_images/1780305786553057280/vqZnrfhc_400x400.jpg",
    artworkUrl: "https://i.ytimg.com/vi/5MV4EBW9W3s/hqdefault.jpg",
    date: "Oct 2025",
    duration: "2h 02m",
    description: "RFK Jr. on the pharmaceutical industry's capture of public health, vaccine safety science, and his fight for health freedom.",
    topics: ["Pharma Capture", "Vaccine Safety", "Health Freedom"],
    questions: [
      "Is the FDA captured by pharmaceutical companies?",
      "What does RFK believe the data actually shows on vaccines?",
      "Why did his own family turn against him?",
      "What is he doing now as HHS Secretary?",
    ],
  },
  {
    id: "e9",
    title: "Glenn Greenwald — Surveillance, Snowden & the Press",
    guestName: "Glenn Greenwald",
    guestImage: "https://pbs.twimg.com/profile_images/1518607977636528128/xXKEQcRU_400x400.jpg",
    artworkUrl: "https://i.ytimg.com/vi/U1pt1VFkPYk/hqdefault.jpg",
    date: "Sep 2025",
    duration: "1h 40m",
    description: "Glenn Greenwald on breaking the Snowden story, the collapse of liberal media, and why he left The Intercept.",
    topics: ["Mass Surveillance", "Snowden Files", "Press Freedom"],
    questions: [
      "Is the US government still running the programs Snowden exposed?",
      "Why did Greenwald leave The Intercept?",
      "Has journalism been fully captured by the security state?",
    ],
  },
];

// --- Contributors ---
export const v31Contributors: V3Contributor[] = [
  { rank: 1, user: { name: "Jordan P.", handle: "jordanP", avatar: "" }, points: 1240, badge: "gold" },
  { rank: 2, user: { name: "Sarah K.", handle: "sarahK", avatar: "" }, points: 980, badge: "silver" },
  { rank: 3, user: { name: "Mike T.", handle: "mikeT", avatar: "" }, points: 875, badge: "bronze" },
  { rank: 4, user: { name: "Lisa M.", handle: "lisaM", avatar: "" }, points: 720 },
  { rank: 5, user: { name: "Dave W.", handle: "daveW", avatar: "" }, points: 650 },
  { rank: 6, user: { name: "Emma R.", handle: "emmaR", avatar: "" }, points: 580 },
  { rank: 7, user: { name: "Chris B.", handle: "chrisB", avatar: "" }, points: 490 },
  { rank: 8, user: { name: "Priya S.", handle: "priyaS", avatar: "" }, points: 410 },
];

// --- Similar Pods ---
export const v31SimilarPods: SimilarPod[] = [
  {
    name: "The Joe Rogan Experience",
    slug: "joe-rogan-experience-abc123",
    imageUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/a5/a5/7f/a5a57f82-cd0e-e4a0-7bca-fad5b38e05d1/mza_14aborceivaborry.jpg/600x600bb.jpg",
    host: "Joe Rogan",
    description: "Long-form conversations with the most interesting people on the planet.",
  },
  {
    name: "The Ben Shapiro Show",
    slug: "ben-shapiro-show-def456",
    imageUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/d9/10/92/d910921d-fd07-108f-8308-307142b1b22a/mza_16447719583857190213.jpeg/600x600bb.jpg",
    host: "Ben Shapiro",
    description: "Daily political analysis and cultural commentary.",
  },
  {
    name: "The Megyn Kelly Show",
    slug: "megyn-kelly-show-ghi789",
    imageUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/e9/5f/21/e95f218a-2962-8ae4-7e85-a006bb2b7d3b/mza_11200897794344120781.jpg/600x600bb.jpg",
    host: "Megyn Kelly",
    description: "Independent journalism, politics, and cultural analysis.",
  },
];

// --- Nomination Cards (derived from EpisodePossibilities + Nominees) ---
function buildNominationCards(
  possibilities: V3_1EpisodePossibility[],
  nominees: V3Nominee[],
): NominationCardData[] {
  // Group possibilities by guest xHandle
  const byGuest = new Map<string, V3_1EpisodePossibility[]>();
  for (const p of possibilities) {
    const list = byGuest.get(p.guest.xHandle) ?? [];
    list.push(p);
    byGuest.set(p.guest.xHandle, list);
  }

  const cards: NominationCardData[] = [];

  Array.from(byGuest.entries()).forEach(([xHandle, guestPossibilities]) => {
    // Pick the highest-voted possibility as featured
    const sorted = [...guestPossibilities].sort((a, b) => b.totalVotes - a.totalVotes);
    const featured = sorted[0];
    const nominee = nominees.find((n) => n.xHandle === xHandle);

    // Collect distinct community topics from all possibilities for this guest
    const seenTopics = new Set<string>();
    const communityTopics: NominationCardData["communityTopics"] = [];
    for (const p of sorted) {
      if (!seenTopics.has(p.topic.id)) {
        seenTopics.add(p.topic.id);
        communityTopics.push({
          id: p.topic.id,
          text: p.topic.title,
          upvotes: p.topic.voteCount,
        });
      }
    }

    cards.push({
      id: `nom-${xHandle}`,
      guest: {
        name: featured.guest.name,
        xHandle,
        image: featured.guest.image,
        field: featured.guest.field,
        rank: featured.guest.rank,
        voteCount: nominee?.voteCount ?? featured.totalVotes,
        trendDirection: nominee?.trendDirection ?? "stable",
        trendDelta: nominee?.trendDelta ?? 0,
      },
      featuredTopic: {
        id: featured.topic.id,
        title: featured.topic.title,
        category: featured.topic.category,
      },
      hypotheticalTitle: featured.hypotheticalTitle,
      accentColor: featured.accentColor,
      podcastImage: featured.podcastImage,
      communityTopics,
      totalTopicCount: nominee?.topicCount ?? communityTopics.length,
    });
  });

  // Sort by guest rank
  return cards.sort((a, b) => a.guest.rank - b.guest.rank);
}

const _rawNominationCards = buildNominationCards(v31EpisodePossibilities, v31Nominees);

// Demo override: 3rd card (Norman Finkelstein) has no topics → shows empty state
export const v31NominationCards: NominationCardData[] = _rawNominationCards.map((card, i) =>
  i === 2 ? { ...card, communityTopics: [], totalTopicCount: 0 } : card
);

// --- Topic Cards ---

const CATEGORY_ACCENTS: Record<string, string> = {
  Geopolitics:      "#3b82f6",
  Media:            "#826bff",
  Politics:         "#ef4444",
  Culture:          "#f59e0b",
  Reform:           "#10b981",
  "Foreign Policy": "#6366f1",
  Domestic:         "#14b8a6",
  Gaming:           "#f59e0b",
};
const DEFAULT_ACCENT = "#6d28d9";

function buildTopicCards(
  possibilities: V3_1EpisodePossibility[],
  topics: V3Topic[],
  pastTopics: V3Topic[] = [],
): TopicCardData[] {
  const pastTopicIds = new Set(pastTopics.map((t) => t.id));

  const byTopic = new Map<string, V3_1EpisodePossibility[]>();
  for (const p of possibilities) {
    if (pastTopicIds.has(p.topic.id)) continue;
    const list = byTopic.get(p.topic.id) ?? [];
    list.push(p);
    byTopic.set(p.topic.id, list);
  }

  const cards: TopicCardData[] = [];

  Array.from(byTopic.entries()).forEach(([topicId, topicPossibilities]) => {
    const first = topicPossibilities[0];
    const originalTopic = topics.find((t) => t.id === topicId);

    // Collect unique guests, sorted by rank
    const seenGuests = new Set<string>();
    const guests: TopicCardData["guests"] = [];
    for (const p of topicPossibilities) {
      if (!seenGuests.has(p.guest.xHandle)) {
        seenGuests.add(p.guest.xHandle);
        guests.push({
          name: p.guest.name,
          xHandle: p.guest.xHandle,
          image: p.guest.image,
          field: p.guest.field,
          rank: p.guest.rank,
          voteCount: p.totalVotes,
        });
      }
    }
    guests.sort((a, b) => a.rank - b.rank);

    // Collect all questions, dedupe, sort by votes
    const seenQs = new Set<string>();
    const allQuestions: TopicCardData["questions"] = [];
    for (const p of topicPossibilities) {
      for (const q of p.questions) {
        if (!seenQs.has(q.id)) {
          seenQs.add(q.id);
          allQuestions.push(q);
        }
      }
    }
    allQuestions.sort((a, b) => b.voteCount - a.voteCount);

    const category = first.topic.category;
    const accentColor = CATEGORY_ACCENTS[category] ?? DEFAULT_ACCENT;
    const topicUpvotes = originalTopic?.upvotes ?? first.topic.voteCount;

    cards.push({
      id: topicId,
      title: first.topic.title,
      category,
      accentColor,
      topicUpvotes,
      tags: originalTopic?.tags ?? [category],
      type: originalTopic?.type ?? "statement",
      guests,
      questions: allQuestions.slice(0, 5),
      totalQuestionCount: allQuestions.length,
    });
  });

  // Include orphan topics (no episode possibilities, not already covered)
  for (const topic of topics) {
    if (!byTopic.has(topic.id) && !pastTopicIds.has(topic.id)) {
      const cat = topic.tags[0] ?? "General";
      cards.push({
        id: topic.id,
        title: topic.text,
        category: cat,
        accentColor: CATEGORY_ACCENTS[cat] ?? DEFAULT_ACCENT,
        topicUpvotes: topic.upvotes,
        tags: topic.tags,
        type: topic.type,
        guests: [],
        questions: [],
        totalQuestionCount: 0,
      });
    }
  }

  return cards.sort((a, b) => b.topicUpvotes - a.topicUpvotes);
}

export const v31TopicCards = buildTopicCards(v31EpisodePossibilities, v31Topics, v31PastTopics);