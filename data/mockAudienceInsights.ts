import { TopicData } from "@/components/ui/organisms/audience-insights/AudienceInsights.types";

export const mockAudienceInsights: TopicData[] = [
  {
    topic: "Nutrition",
    metrics: [
      {
        label: "COMMENTS",
        value: 348,
        position: "top-right",
      },
      {
        label: "NOMINEES",
        value: 35,
        position: "right",
      },
      {
        label: "QUESTIONS",
        value: 18,
        position: "bottom-right",
      },
      {
        label: "VOTES",
        value: 1240,
        position: "bottom-left",
      },
    ],
    feedItems: [
      {
        id: "nutrition-1",
        text: "Nutrition myths that need debunking",
        count: 22,
        createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
      },
      {
        id: "nutrition-2",
        text: "Would love an episode on plant-based nutrition for athletes",
        count: 142,
        createdAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString(),
      },
      {
        id: "nutrition-3",
        text: "Nutrition myths that need debunking",
        count: 352,
        createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
      },
    ],
  },
  {
    topic: "AI Ethics",
    metrics: [
      {
        label: "COMMENTS",
        value: 567,
        position: "top-right",
      },
      {
        label: "NOMINEES",
        value: 42,
        position: "right",
      },
      {
        label: "QUESTIONS",
        value: 28,
        position: "bottom-right",
      },
      {
        label: "VOTES",
        value: 1890,
        position: "bottom-left",
      },
    ],
    feedItems: [
      {
        id: "ai-1",
        text: "How do we ensure AI doesn't perpetuate bias?",
        count: 89,
        createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      },
      {
        id: "ai-2",
        text: "The ethics of AI in healthcare",
        count: 234,
        createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
      },
    ],
  },
  {
    topic: "Finance",
    metrics: [
      {
        label: "COMMENTS",
        value: 234,
        position: "top-right",
      },
      {
        label: "NOMINEES",
        value: 18,
        position: "right",
      },
      {
        label: "QUESTIONS",
        value: 12,
        position: "bottom-right",
      },
      {
        label: "VOTES",
        value: 567,
        position: "bottom-left",
      },
    ],
    feedItems: [
      {
        id: "finance-1",
        text: "Cryptocurrency regulations and their impact",
        count: 156,
        createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
      },
    ],
  },
  {
    topic: "Climate",
    metrics: [
      {
        label: "COMMENTS",
        value: 890,
        position: "top-right",
      },
      {
        label: "NOMINEES",
        value: 67,
        position: "right",
      },
      {
        label: "QUESTIONS",
        value: 45,
        position: "bottom-right",
      },
      {
        label: "VOTES",
        value: 2345,
        position: "bottom-left",
      },
    ],
    feedItems: [
      {
        id: "climate-1",
        text: "Renewable energy solutions for developing countries",
        count: 445,
        createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      },
      {
        id: "climate-2",
        text: "Carbon offset programs: do they work?",
        count: 278,
        createdAt: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString(),
      },
    ],
  },
  {
    topic: "Politic",
    metrics: [
      {
        label: "COMMENTS",
        value: 1234,
        position: "top-right",
      },
      {
        label: "NOMINEES",
        value: 89,
        position: "right",
      },
      {
        label: "QUESTIONS",
        value: 56,
        position: "bottom-right",
      },
      {
        label: "VOTES",
        value: 3456,
        position: "bottom-left",
      },
    ],
    feedItems: [
      {
        id: "politic-1",
        text: "The future of democracy in the digital age",
        count: 678,
        createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
      },
    ],
  },
];

