export interface TopicNominee {
  name: string;
  image: string;
  xHandle: string;
}

export interface TopicPodcast {
  name: string;
  image: string;
}

export interface TopicComment {
  userName: string;
  userImage: string;
  comment: string;
}

export interface TrendingTopic {
  id: string;
  question: string;
  tags: string[];
  votedCount: number;
  commentsCount: number;
  recentComments?: TopicComment[];
  nominees: TopicNominee[];
  podcasts: TopicPodcast[];
  createdAt: Date;
  summary?: string;
  urgencyScore?: number;
  reasoning?: string;
}

// Mock nominees for topics
export const topicNominees: TopicNominee[] = [
  {
    name: "Sam Altman",
    image: "https://pbs.twimg.com/profile_images/804990434455887872/BG0Xh7Oa_400x400.jpg",
    xHandle: "@sama"
  },
  {
    name: "Demis Hassabis",
    image: "https://pbs.twimg.com/profile_images/1231230147223965696/Di4H5hMB_400x400.jpg",
    xHandle: "@demishassabis"
  },
  {
    name: "Yann LeCun",
    image: "https://pbs.twimg.com/profile_images/1695928560613527552/NUkTsKLg_400x400.jpg",
    xHandle: "@ylecun"
  },
  {
    name: "Fei-Fei Li",
    image: "https://pbs.twimg.com/profile_images/1367170275946397702/qyZ0JEPv_400x400.jpg",
    xHandle: "@drfeifei"
  },
  {
    name: "Greta Thunberg",
    image: "https://pbs.twimg.com/profile_images/1589339222831382528/xdHXCGPz_400x400.jpg",
    xHandle: "@GretaThunberg"
  },
  {
    name: "Bill McKibben",
    image: "https://pbs.twimg.com/profile_images/1266398642848509952/XWPX-b3y_400x400.jpg",
    xHandle: "@billmckibben"
  },
  {
    name: "Yuval Noah Harari",
    image: "https://pbs.twimg.com/profile_images/1519304677960294401/R-Kfqt3__400x400.jpg",
    xHandle: "@harari_yuval"
  },
  {
    name: "Max Tegmark",
    image: "https://pbs.twimg.com/profile_images/1670468566699106304/CxSnjgwi_400x400.jpg",
    xHandle: "@tegmark"
  }
];

// Mock podcasts for topics
export const topicPodcasts: TopicPodcast[] = [
  {
    name: "Lex Fridman Podcast",
    image: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/14/fe/96/14fe962e-9dc5-6e98-5944-7f16e6b7e26f/mza_17699566343362464862.jpg/626x626bb.jpg"
  },
  {
    name: "Making Sense",
    image: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/7e/1c/89/7e1c8979-4e20-4d63-f62d-3cc31d66a4c8/mza_5293711282149948449.jpg/626x626bb.jpg"
  },
  {
    name: "Science Vs",
    image: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/f0/3f/45/f03f45c8-2c3a-4c15-e0f4-1b9b91b63b36/mza_2673419644913692857.jpg/626x626bb.jpg"
  },
  {
    name: "Radiolab",
    image: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/ee/4f/2f/ee4f2f4c-98f9-5e4d-3b4b-0c8e5e9e8e9d/mza_8450131861111111111.jpg/626x626bb.jpg"
  },
  {
    name: "The Climate Question",
    image: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/3e/6f/5d/3e6f5d7e-7c23-88b5-5be8-ff0c9ae4b0ad/mza_2925049978892949395.png/626x626bb.jpg"
  },
  {
    name: "How to Save a Planet",
    image: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/96/fd/31/96fd3195-94c6-3aa1-f2e0-f31e47b8a3f8/mza_16799826063993424618.jpg/626x626bb.jpg"
  }
];

// Mock comments pool for topics
export const topicCommentsPool: TopicComment[] = [
  {
    userName: "Sarah Chen",
    userImage: "https://randomuser.me/api/portraits/women/1.jpg",
    comment: "This is such an important discussion to have! Would love to hear more perspectives on this."
  },
  {
    userName: "Marcus Johnson",
    userImage: "https://randomuser.me/api/portraits/men/2.jpg",
    comment: "I've been following this closely and think we need more voices in this conversation."
  },
  {
    userName: "Emily Rodriguez",
    userImage: "https://randomuser.me/api/portraits/women/3.jpg",
    comment: "Absolutely fascinating topic. The implications are far-reaching and we need experts to weigh in."
  },
  {
    userName: "David Kim",
    userImage: "https://randomuser.me/api/portraits/men/4.jpg",
    comment: "Finally someone is talking about this! We need transparency and accountability on these issues."
  },
  {
    userName: "Priya Patel",
    userImage: "https://randomuser.me/api/portraits/women/5.jpg",
    comment: "This affects all of us. Time for leaders to address this head-on with concrete solutions."
  },
  {
    userName: "Alex Thompson",
    userImage: "https://randomuser.me/api/portraits/men/6.jpg",
    comment: "I'm really interested in hearing different viewpoints on this complex issue."
  },
  {
    userName: "Lisa Anderson",
    userImage: "https://randomuser.me/api/portraits/women/7.jpg",
    comment: "The data speaks for itself. We need to have this conversation now, not later."
  },
  {
    userName: "James Wilson",
    userImage: "https://randomuser.me/api/portraits/men/8.jpg",
    comment: "Critical topic that deserves more attention. Looking forward to expert insights."
  },
  {
    userName: "Maya Singh",
    userImage: "https://randomuser.me/api/portraits/women/9.jpg",
    comment: "This is exactly the kind of dialogue we need in today's world. Count me in!"
  },
  {
    userName: "Ryan Cooper",
    userImage: "https://randomuser.me/api/portraits/men/10.jpg",
    comment: "The more people discuss this, the better. We need diverse perspectives to find solutions."
  }
];

// Trending topics mock data
export const trendingTopics: TrendingTopic[] = [
  {
    id: "topic-1",
    question: "Can we align AGI before we even understand what it is?",
    tags: ["SCIENCE", "AI", "TECH"],
    votedCount: 345643,
    commentsCount: 4678,
    nominees: [topicNominees[0], topicNominees[1]],
    podcasts: [topicPodcasts[0], topicPodcasts[1]],
    createdAt: new Date("2025-09-15")
  },
  {
    id: "topic-2",
    question: "How do we live sustainably within planetary limits?",
    tags: ["SCIENCE", "AI", "TECH"],
    votedCount: 25645,
    commentsCount: 1689,
    nominees: [topicNominees[4], topicNominees[5], topicNominees[1]],
    podcasts: [topicPodcasts[4], topicPodcasts[5]],
    createdAt: new Date("2025-09-12")
  },
  {
    id: "topic-3",
    question: "What does it mean to be human in the age of intelligent machines?",
    tags: ["SCIENCE", "AI", "TECH"],
    votedCount: 5453,
    commentsCount: 690,
    nominees: [topicNominees[6], topicNominees[2]],
    podcasts: [topicPodcasts[0], topicPodcasts[1]],
    createdAt: new Date("2025-09-10")
  },
  {
    id: "topic-4",
    question: "Should we pause AI development until we have proper safety measures?",
    tags: ["AI", "TECH", "ETHICS"],
    votedCount: 89234,
    commentsCount: 3421,
    nominees: [topicNominees[7], topicNominees[0], topicNominees[3]],
    podcasts: [topicPodcasts[0], topicPodcasts[1]],
    createdAt: new Date("2025-09-08")
  },
  {
    id: "topic-5",
    question: "How can we ensure AI benefits all of humanity, not just the wealthy?",
    tags: ["AI", "ECONOMICS", "ETHICS"],
    votedCount: 67891,
    commentsCount: 2890,
    nominees: [topicNominees[3], topicNominees[6]],
    podcasts: [topicPodcasts[1], topicPodcasts[2]],
    createdAt: new Date("2025-09-05")
  },
  {
    id: "topic-6",
    question: "What role should governments play in regulating emerging technologies?",
    tags: ["TECH", "POLICY", "GOVERNANCE"],
    votedCount: 45678,
    commentsCount: 1567,
    nominees: [topicNominees[6], topicNominees[7], topicNominees[2]],
    podcasts: [topicPodcasts[1], topicPodcasts[3]],
    createdAt: new Date("2025-09-03")
  },
  {
    id: "topic-7",
    question: "Can renewable energy truly replace fossil fuels at scale?",
    tags: ["SCIENCE", "CLIMATE", "ENERGY"],
    votedCount: 34567,
    commentsCount: 1234,
    nominees: [topicNominees[5], topicNominees[4]],
    podcasts: [topicPodcasts[4], topicPodcasts[5]],
    createdAt: new Date("2025-09-01")
  },
  {
    id: "topic-8",
    question: "How do we build AI systems that are transparent and explainable?",
    tags: ["AI", "TECH", "RESEARCH"],
    votedCount: 23456,
    commentsCount: 987,
    nominees: [topicNominees[2], topicNominees[1], topicNominees[3]],
    podcasts: [topicPodcasts[0], topicPodcasts[2]],
    createdAt: new Date("2025-08-28")
  },
  {
    id: "topic-9",
    question: "What are the psychological impacts of constant connectivity?",
    tags: ["PSYCHOLOGY", "TECH", "HEALTH"],
    votedCount: 18765,
    commentsCount: 756,
    nominees: [topicNominees[6], topicNominees[0]],
    podcasts: [topicPodcasts[1], topicPodcasts[3]],
    createdAt: new Date("2025-08-25")
  },
  {
    id: "topic-10",
    question: "How can we preserve human agency in an AI-driven world?",
    tags: ["AI", "PHILOSOPHY", "ETHICS"],
    votedCount: 12345,
    commentsCount: 567,
    nominees: [topicNominees[6], topicNominees[7]],
    podcasts: [topicPodcasts[0], topicPodcasts[1]],
    createdAt: new Date("2025-08-22")
  }
];

// Helper function to format large numbers
export function formatCount(count: number): string {
  if (count >= 1000000) {
    return `${(count / 1000000).toFixed(1)}M`;
  }
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1)}K`;
  }
  return count.toString();
}

// Helper function to get topics by tag
export function getTopicsByTag(tag: string): TrendingTopic[] {
  return trendingTopics.filter(topic => 
    topic.tags.map(t => t.toLowerCase()).includes(tag.toLowerCase())
  );
}

// Helper function to get top topics by votes
export function getTopTopicsByVotes(limit: number = 5): TrendingTopic[] {
  return [...trendingTopics]
    .sort((a, b) => b.votedCount - a.votedCount)
    .slice(0, limit);
}

// Helper function to get recent topics
export function getRecentTopics(limit: number = 5): TrendingTopic[] {
  return [...trendingTopics]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, limit);
}

// Helper function to get all unique tags
export function getAllTags(): string[] {
  const tags = new Set<string>();
  trendingTopics.forEach(topic => {
    topic.tags.forEach(tag => tags.add(tag));
  });
  return Array.from(tags).sort();
}

// Helper function to get random comments for a topic
export function getRandomComments(topicIndex: number, count: number = 3): TopicComment[] {
  // Use topic index to seed deterministic selection
  const startIdx = (topicIndex * 3) % topicCommentsPool.length;
  const comments: TopicComment[] = [];
  
  for (let i = 0; i < count; i++) {
    const idx = (startIdx + i) % topicCommentsPool.length;
    comments.push(topicCommentsPool[idx]);
  }
  
  return comments;
}

