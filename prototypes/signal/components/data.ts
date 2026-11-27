import type {
  SignalThread,
  SignalGuest,
  SignalActivity,
  SignalMilestone,
  SignalSupporter,
  ShareMessage,
} from "./types";

// Source thread data - the viral X thread being synthesized
export const signalThread: SignalThread = {
  id: "thread-001",
  platform: "x",
  authorName: "Eric Weinstein",
  authorHandle: "@EricRWeinstein",
  authorAvatar: "/faces/eric_weinstein.jpg",
  authorVerified: true,
  tweetPreview:
    "Okay podcast listeners: If you could choose ONE guest for a deep 3-hour conversation about the future of technology, science, and society - who would it be and why? I'm genuinely curious what conversations you're hungry for that aren't happening.",
  tweetUrl: "https://x.com/EricRWeinstein/status/1234567890",
  engagementStats: {
    replies: 1247,
    likes: 5200,
    reposts: 892,
  },
  startedAt: "2025-01-17T14:30:00Z",
  podcast: {
    name: "The Portal",
    slug: "the-portal",
    image: "/podcasts/the_portal.webp",
    host: "Eric Weinstein",
  },
};

// 10 guests requested by the community
export const signalGuests: SignalGuest[] = [
  {
    id: "guest-1",
    rank: 1,
    name: "Elon Musk",
    xHandle: "@elonmusk",
    image: "/faces/elon_musk.jpg",
    bio: "CEO of Tesla, SpaceX, and X. Building the future of transportation, space exploration, and AI.",
    whyNow: "Recent xAI Grok 3 release and ongoing Tesla FSD developments make this the perfect time for a deep technical conversation.",
    topics: ["AI Safety", "Space Exploration", "Neural Interfaces"],
    mentionCount: 247,
    voteCount: 1892,
    platformBreakdown: { x: 72, reddit: 18, youtube: 10 },
    momentum: "rising",
    questions: [
      {
        id: "q1-1",
        text: "What's your honest assessment of AGI timelines and how SpaceX factors into existential risk mitigation?",
        submitterName: "Alex Chen",
        submitterHandle: "@alextech",
        submitterAvatar: "/faces/fans_1.png",
        platform: "x",
        upvotes: 234,
        topic: "AI Safety",
        createdAt: "2025-01-18T10:30:00Z",
      },
      {
        id: "q1-2",
        text: "Can you elaborate on the Neuralink roadmap for treating neurological conditions vs. enhancement?",
        submitterName: "Dr. Sarah Kim",
        submitterHandle: "@sarahneuro",
        submitterAvatar: "/faces/fans_2.png",
        platform: "x",
        upvotes: 189,
        topic: "Neural Interfaces",
        createdAt: "2025-01-18T09:15:00Z",
      },
      {
        id: "q1-3",
        text: "What's the biggest misconception about Mars colonization that you wish the public understood?",
        submitterName: "SpaceEnthusiast",
        submitterHandle: "@mars2030",
        submitterAvatar: "/faces/fans_3.png",
        platform: "reddit",
        upvotes: 156,
        topic: "Space Exploration",
        createdAt: "2025-01-18T08:00:00Z",
      },
    ],
  },
  {
    id: "guest-2",
    rank: 2,
    name: "Sam Altman",
    xHandle: "@sama",
    image: "/faces/sam_altman.jpg",
    bio: "CEO of OpenAI. Building safe AGI for the benefit of humanity.",
    whyNow: "Post-GPT-5 speculation and recent board drama make for compelling behind-the-scenes conversation.",
    topics: ["AGI Development", "AI Governance", "Startup Culture"],
    mentionCount: 189,
    voteCount: 1456,
    platformBreakdown: { x: 68, reddit: 22, youtube: 10 },
    momentum: "stable",
    questions: [
      {
        id: "q2-1",
        text: "What did you learn from the board situation that changed how you think about AI governance?",
        submitterName: "Tech Insider",
        submitterHandle: "@techinsider",
        submitterAvatar: "/faces/fans_4.png",
        platform: "x",
        upvotes: 312,
        topic: "AI Governance",
        createdAt: "2025-01-18T11:00:00Z",
      },
      {
        id: "q2-2",
        text: "How do you balance the competitive pressure to ship fast with safety considerations?",
        submitterName: "AI Ethics Researcher",
        submitterHandle: "@aiethics",
        submitterAvatar: "/faces/fans_5.png",
        platform: "x",
        upvotes: 267,
        topic: "AI Safety",
        createdAt: "2025-01-18T10:45:00Z",
      },
    ],
  },
  {
    id: "guest-3",
    rank: 3,
    name: "Balaji Srinivasan",
    xHandle: "@balaboratory",
    image: "/faces/balaji.jpg",
    bio: "Angel investor, entrepreneur, former CTO of Coinbase. Author of The Network State.",
    whyNow: "Network state experiments are gaining traction globally - perfect time to discuss practical implementation.",
    topics: ["Network States", "Crypto", "Technological Sovereignty"],
    mentionCount: 156,
    voteCount: 1234,
    platformBreakdown: { x: 65, reddit: 25, youtube: 10 },
    momentum: "rising",
    questions: [
      {
        id: "q3-1",
        text: "Which network state projects do you think have the highest probability of success in the next decade?",
        submitterName: "Crypto Nomad",
        submitterHandle: "@cryptonomad",
        submitterAvatar: "/faces/fans_6.png",
        platform: "x",
        upvotes: 198,
        topic: "Network States",
        createdAt: "2025-01-18T09:30:00Z",
      },
    ],
  },
  {
    id: "guest-4",
    rank: 4,
    name: "Demis Hassabis",
    xHandle: "@demaboratory",
    image: "/faces/demis_hassabis.jpg",
    bio: "CEO of Google DeepMind. Nobel laureate for AlphaFold. Building the future of AI.",
    whyNow: "Post-Nobel recognition and AlphaFold 3 make this the perfect moment to discuss AI for science.",
    topics: ["AI for Science", "Protein Folding", "AGI Research"],
    mentionCount: 134,
    voteCount: 1089,
    platformBreakdown: { x: 55, reddit: 30, youtube: 15 },
    momentum: "stable",
    questions: [
      {
        id: "q4-1",
        text: "What scientific problems do you think AI will solve in the next 5 years that seem impossible today?",
        submitterName: "Biology PhD",
        submitterHandle: "@bioresearch",
        submitterAvatar: "/faces/fans_1.png",
        platform: "reddit",
        upvotes: 287,
        topic: "AI for Science",
        createdAt: "2025-01-18T08:45:00Z",
      },
    ],
  },
  {
    id: "guest-5",
    rank: 5,
    name: "Naval Ravikant",
    xHandle: "@naval",
    image: "/faces/naval.jpg",
    bio: "Angel investor, philosopher, co-founder of AngelList. Podcaster and author.",
    whyNow: "His recent silence on social media has fans hungry for new insights on wealth, happiness, and meaning.",
    topics: ["Philosophy", "Wealth Creation", "Happiness"],
    mentionCount: 121,
    voteCount: 987,
    platformBreakdown: { x: 70, reddit: 20, youtube: 10 },
    momentum: "stable",
    questions: [
      {
        id: "q5-1",
        text: "How has your thinking on specific knowledge evolved since your famous tweetstorm?",
        submitterName: "Indie Hacker",
        submitterHandle: "@indiehacker",
        submitterAvatar: "/faces/fans_2.png",
        platform: "x",
        upvotes: 234,
        topic: "Wealth Creation",
        createdAt: "2025-01-18T07:30:00Z",
      },
    ],
  },
  {
    id: "guest-6",
    rank: 6,
    name: "Dario Amodei",
    xHandle: "@daboratory",
    image: "/faces/dario_amodei.jpg",
    bio: "CEO of Anthropic. Former VP of Research at OpenAI. Building safe, beneficial AI.",
    whyNow: "Claude's recent capabilities and Anthropic's constitutional AI approach deserve deep exploration.",
    topics: ["AI Safety", "Constitutional AI", "AI Alignment"],
    mentionCount: 108,
    voteCount: 876,
    platformBreakdown: { x: 60, reddit: 28, youtube: 12 },
    momentum: "new",
    questions: [
      {
        id: "q6-1",
        text: "How does Constitutional AI differ fundamentally from RLHF, and what are its limitations?",
        submitterName: "ML Engineer",
        submitterHandle: "@mleng",
        submitterAvatar: "/faces/fans_3.png",
        platform: "x",
        upvotes: 178,
        topic: "Constitutional AI",
        createdAt: "2025-01-18T06:00:00Z",
      },
    ],
  },
  {
    id: "guest-7",
    rank: 7,
    name: "Peter Thiel",
    xHandle: "@peterthiel",
    image: "/faces/peter_thiel.jpg",
    bio: "Co-founder of PayPal and Palantir. Venture capitalist and author of Zero to One.",
    whyNow: "His contrarian views on tech stagnation and recent political involvement make for provocative discussion.",
    topics: ["Venture Capital", "Politics", "Technology Stagnation"],
    mentionCount: 98,
    voteCount: 823,
    platformBreakdown: { x: 58, reddit: 32, youtube: 10 },
    momentum: "stable",
    questions: [
      {
        id: "q7-1",
        text: "Do you still believe we're in a period of technological stagnation, given recent AI progress?",
        submitterName: "VC Observer",
        submitterHandle: "@vcwatch",
        submitterAvatar: "/faces/fans_4.png",
        platform: "x",
        upvotes: 156,
        topic: "Technology Stagnation",
        createdAt: "2025-01-18T05:30:00Z",
      },
    ],
  },
  {
    id: "guest-8",
    rank: 8,
    name: "Ilya Sutskever",
    xHandle: "@ilyasut",
    image: "/faces/ilya_sutskever.jpg",
    bio: "Former Chief Scientist at OpenAI. Co-founder of SSI. Pioneer in deep learning.",
    whyNow: "His departure from OpenAI and new Safe Superintelligence Inc. venture raises critical questions.",
    topics: ["Deep Learning", "Superintelligence", "AI Safety"],
    mentionCount: 89,
    voteCount: 756,
    platformBreakdown: { x: 52, reddit: 38, youtube: 10 },
    momentum: "rising",
    questions: [
      {
        id: "q8-1",
        text: "What specific safety concerns led to your departure, and how does SSI address them?",
        submitterName: "AI Researcher",
        submitterHandle: "@airesearcher",
        submitterAvatar: "/faces/fans_5.png",
        platform: "x",
        upvotes: 298,
        topic: "AI Safety",
        createdAt: "2025-01-18T04:00:00Z",
      },
    ],
  },
  {
    id: "guest-9",
    rank: 9,
    name: "Marc Andreessen",
    xHandle: "@pmarca",
    image: "/faces/marc_andreessen.jpg",
    bio: "Co-founder of Andreessen Horowitz. Internet pioneer. Author of the Techno-Optimist Manifesto.",
    whyNow: "His Techno-Optimist Manifesto sparked intense debate - time to defend and elaborate.",
    topics: ["Techno-Optimism", "Venture Capital", "Internet History"],
    mentionCount: 76,
    voteCount: 654,
    platformBreakdown: { x: 75, reddit: 15, youtube: 10 },
    momentum: "stable",
    questions: [
      {
        id: "q9-1",
        text: "How do you respond to critics who say techno-optimism ignores real harms from technology?",
        submitterName: "Tech Critic",
        submitterHandle: "@techcritic",
        submitterAvatar: "/faces/fans_6.png",
        platform: "x",
        upvotes: 145,
        topic: "Techno-Optimism",
        createdAt: "2025-01-18T03:30:00Z",
      },
    ],
  },
  {
    id: "guest-10",
    rank: 10,
    name: "Satya Nadella",
    xHandle: "@sataboratory",
    image: "/faces/satya_nadella.jpg",
    bio: "CEO of Microsoft. Transformed the company into a cloud and AI powerhouse.",
    whyNow: "Microsoft's AI integration across products and OpenAI partnership warrant deep discussion.",
    topics: ["Corporate AI Strategy", "Cloud Computing", "Leadership"],
    mentionCount: 67,
    voteCount: 543,
    platformBreakdown: { x: 50, reddit: 30, youtube: 20 },
    momentum: "new",
    questions: [
      {
        id: "q10-1",
        text: "How do you think about the tension between AI democratization and competitive moats?",
        submitterName: "Enterprise Tech",
        submitterHandle: "@enterprisetech",
        submitterAvatar: "/faces/fans_1.png",
        platform: "x",
        upvotes: 123,
        topic: "Corporate AI Strategy",
        createdAt: "2025-01-18T02:00:00Z",
      },
    ],
  },
];

// Activity feed data
export const signalActivities: SignalActivity[] = [
  {
    id: "act-1",
    type: "endorse",
    userName: "Emily Chen",
    userAvatar: "/faces/fans_1.png",
    userLocation: "San Francisco",
    targetGuest: "Elon Musk",
    createdAt: "2025-01-20T12:30:00Z",
  },
  {
    id: "act-2",
    type: "share",
    userName: "David Park",
    userAvatar: "/faces/fans_2.png",
    detail: "Shared to 2.4K followers on X",
    createdAt: "2025-01-20T12:28:00Z",
  },
  {
    id: "act-3",
    type: "endorse",
    userName: "Sarah Miller",
    userAvatar: "/faces/fans_3.png",
    userLocation: "Austin",
    targetGuest: "Sam Altman",
    createdAt: "2025-01-20T12:25:00Z",
  },
  {
    id: "act-4",
    type: "question",
    userName: "James Wilson",
    userAvatar: "/faces/fans_4.png",
    targetGuest: "Balaji Srinivasan",
    detail: "Asked about network state governance",
    createdAt: "2025-01-20T12:22:00Z",
  },
  {
    id: "act-5",
    type: "endorse",
    userName: "Maria Garcia",
    userAvatar: "/faces/fans_5.png",
    userLocation: "New York",
    targetGuest: "Demis Hassabis",
    createdAt: "2025-01-20T12:20:00Z",
  },
  {
    id: "act-6",
    type: "milestone",
    userName: "System",
    detail: "Thread reached 500 endorsements!",
    createdAt: "2025-01-20T12:15:00Z",
  },
  {
    id: "act-7",
    type: "share",
    userName: "Alex Thompson",
    userAvatar: "/faces/fans_6.png",
    detail: "Shared to r/ThePodcast",
    createdAt: "2025-01-20T12:10:00Z",
  },
  {
    id: "act-8",
    type: "endorse",
    userName: "Chris Lee",
    userAvatar: "/faces/fans_1.png",
    userLocation: "Seattle",
    targetGuest: "Naval Ravikant",
    createdAt: "2025-01-20T12:05:00Z",
  },
  {
    id: "act-9",
    type: "question",
    userName: "Taylor Brown",
    userAvatar: "/faces/fans_2.png",
    targetGuest: "Elon Musk",
    detail: "Asked about Mars timeline",
    createdAt: "2025-01-20T12:00:00Z",
  },
  {
    id: "act-10",
    type: "endorse",
    userName: "Jordan Kim",
    userAvatar: "/faces/fans_3.png",
    userLocation: "Los Angeles",
    targetGuest: "Dario Amodei",
    createdAt: "2025-01-20T11:55:00Z",
  },
];

// Milestone progress
export const signalMilestone: SignalMilestone = {
  current: 547,
  goal: 1000,
  hostSeen: true,
  nextMilestone: 1000,
  milestoneMessage: "At 1,000 endorsements, featured on The Portal homepage",
};

// Recent supporters for recognition
export const signalSupporters: SignalSupporter[] = [
  {
    id: "sup-1",
    name: "Emily Chen",
    avatar: "/faces/fans_1.png",
    supporterNumber: 547,
    isEarly: false,
    endorsedAt: "2025-01-20T12:30:00Z",
  },
  {
    id: "sup-2",
    name: "David Park",
    avatar: "/faces/fans_2.png",
    supporterNumber: 546,
    isEarly: false,
    endorsedAt: "2025-01-20T12:28:00Z",
  },
  {
    id: "sup-3",
    name: "Sarah Miller",
    avatar: "/faces/fans_3.png",
    supporterNumber: 545,
    isEarly: false,
    endorsedAt: "2025-01-20T12:25:00Z",
  },
  {
    id: "sup-4",
    name: "James Wilson",
    avatar: "/faces/fans_4.png",
    supporterNumber: 544,
    isEarly: false,
    endorsedAt: "2025-01-20T12:22:00Z",
  },
  {
    id: "sup-5",
    name: "Maria Garcia",
    avatar: "/faces/fans_5.png",
    supporterNumber: 543,
    isEarly: false,
    endorsedAt: "2025-01-20T12:20:00Z",
  },
  {
    id: "sup-6",
    name: "Alex Thompson",
    avatar: "/faces/fans_6.png",
    supporterNumber: 47,
    isEarly: true,
    endorsedAt: "2025-01-17T15:30:00Z",
  },
  {
    id: "sup-7",
    name: "Chris Lee",
    avatar: "/faces/fans_1.png",
    supporterNumber: 23,
    isEarly: true,
    endorsedAt: "2025-01-17T14:45:00Z",
  },
  {
    id: "sup-8",
    name: "Taylor Brown",
    avatar: "/faces/fans_2.png",
    supporterNumber: 12,
    isEarly: true,
    endorsedAt: "2025-01-17T14:35:00Z",
  },
  {
    id: "sup-9",
    name: "Jordan Kim",
    avatar: "/faces/fans_3.png",
    supporterNumber: 8,
    isEarly: true,
    endorsedAt: "2025-01-17T14:32:00Z",
  },
  {
    id: "sup-10",
    name: "Casey Adams",
    avatar: "/faces/fans_4.png",
    supporterNumber: 3,
    isEarly: true,
    endorsedAt: "2025-01-17T14:31:00Z",
  },
];

// Pre-populated share messages
export const shareMessages: ShareMessage[] = [
  {
    id: "msg-1",
    tone: "thoughtful",
    template: "What 1,247 replies reveal about who should appear on @EricRWeinstein's podcast:\n\n{topGuests}\n\nThe community has spoken. See the full synthesis:",
  },
  {
    id: "msg-2",
    tone: "excited",
    template: "This is incredible! The top 5 guests fans want on The Portal:\n\n{topGuests}\n\nI backed {userPick}. Who's your pick?",
  },
  {
    id: "msg-3",
    tone: "professional",
    template: "Community-driven podcast guest discovery:\n\nBased on {totalMentions} mentions from Eric Weinstein's viral thread, here are the most-requested guests:\n\n{topGuests}",
  },
];

// Helper to get top N guests
export const getTopGuests = (n: number = 5): SignalGuest[] => {
  return signalGuests.slice(0, n);
};

// Helper to get guest by ID
export const getGuestById = (id: string): SignalGuest | undefined => {
  return signalGuests.find((guest) => guest.id === id);
};

// Helper to get all questions across all guests
export const getAllQuestions = (): SignalGuest["questions"] => {
  return signalGuests.flatMap((guest) =>
    guest.questions.map((q) => ({ ...q, guestName: guest.name }))
  ).sort((a, b) => b.upvotes - a.upvotes);
};

// Helper to format engagement numbers
export const formatEngagement = (num: number): string => {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
};

// Helper to format time ago
export const formatTimeAgo = (timestamp: string): string => {
  const date = new Date(timestamp);
  const now = new Date();
  const diffInMs = now.getTime() - date.getTime();
  const diffInMinutes = Math.floor(diffInMs / (1000 * 60));
  const diffInHours = Math.floor(diffInMs / (1000 * 60 * 60));
  const diffInDays = Math.floor(diffInHours / 24);

  if (diffInMinutes < 1) return "just now";
  if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
  if (diffInHours < 24) return `${diffInHours}h ago`;
  if (diffInDays < 7) return `${diffInDays}d ago`;
  return date.toLocaleDateString();
};
