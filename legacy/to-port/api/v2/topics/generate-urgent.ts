import type { NextApiRequest, NextApiResponse } from "next";
import OpenAI from "openai";

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

interface GeneratedTopic {
  question: string;
  tags: string[];
  urgencyScore: number;
  reasoning: string;
  summary: string;
}

// Set max duration to 60 seconds for Vercel Pro (ignored on Free plan)
export const config = {
  maxDuration: 240,
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      error: "Method not allowed",
      data: null,
    });
  }

  try {
    const { count = 5 } = req.body;
    const today = new Date().toLocaleDateString("en-US", { 
      weekday: "long", 
      year: "numeric", 
      month: "long", 
      day: "numeric" 
    });

    // Use OpenAI Responses API with web_search_preview tool to get real-time pressing news
    const response = await openai.responses.create({
      model: "gpt-5",
      reasoning: { effort: "low" }, // Use low reasoning for faster results
      tools: [
        { type: "web_search" },
        ],
      tool_choice: "auto",
      input: `You are an expert at spotting the most urgent topics people need to talk about right now.

TODAY'S DATE: ${today}

TASK: Search the web for breaking news and critical developments from TODAY or the last 48 hours. Find stories with real consequences for people.

Generate ${count} urgent topics based on what you find. Mix it up:
- Some should be direct questions
- Others should be bold topical statements
- All must feel URGENT and demand attention

Requirements:
1. Base everything on REAL current news you find
2. Pick topics where waiting could make things worse
3. Keep language short, punchy, and human
4. NO em dashes
5. Make it feel like we need to talk about this NOW

Priority areas:
- Major geopolitical crises
- AI breakthroughs with big implications
- Climate emergencies
- Economic shocks
- Public health threats
- Policy changes affecting millions
- Game-changing science
- Social movements demanding action

Return ONLY a JSON object:
{
  "topics": [
    {
      "question": "Either a direct question OR a bold statement about the urgent topic",
      "tags": ["3-5", "CAPS", "TAGS"],
      "urgencyScore": 8-10,
      "reasoning": "Quick explanation with the news source and why it matters now",
      "summary": "2-3 sentence overview of the topic that provides context and explains why it's urgent. Include key facts and what's at stake. END WITH: [[source name]] (full URL to the article)"
    }
  ]
}

Example summary format:
"Warnings stretch from the Keys to southern Maine with major flooding likely in parts of the Southeast and Mid-Atlantic and damaging winds possible into New York. The storm may linger through Tuesday, compounding surge and erosion risks across multiple high tides. [[washingtonpost.com]] (https://www.washingtonpost.com/weather/2025/10/10/east-coast-storm-rain-flooding-winds-forecast)"

Write like a human. Keep it urgent. Make people care.`,
    });

    const content = response.output_text;
    if (!content) {
      throw new Error("No content received from OpenAI");
    }

    // Extract JSON from the response (may be wrapped in markdown code blocks)
    let jsonContent = content.trim();
    
    // Remove markdown code block if present
    if (jsonContent.startsWith("```json")) {
      jsonContent = jsonContent.replace(/^```json\s*/i, "").replace(/\s*```$/, "");
    } else if (jsonContent.startsWith("```")) {
      jsonContent = jsonContent.replace(/^```\s*/, "").replace(/\s*```$/, "");
    }

    const parsed = JSON.parse(jsonContent);
    const topics: GeneratedTopic[] = parsed.topics || [];

    // Transform into our topic format
    const formattedTopics = topics.map((topic, idx) => ({
      id: `generated-${Date.now()}-${idx}`,
      question: topic.question,
      tags: topic.tags,
      votedCount: Math.floor(Math.random() * 1000) + 100, // Start with some initial votes
      commentsCount: 0,
      nominees: [],
      podcasts: [],
      createdAt: new Date(),
      urgencyScore: topic.urgencyScore,
      reasoning: topic.reasoning,
      summary: topic.summary,
    }));

    return res.status(200).json({
      success: true,
      error: null,
      data: {
        topics: formattedTopics,
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error("Error generating urgent topics:", error);
    return res.status(500).json({
      success: false,
      error: "generate_topics_failed",
      message: "Couldn't generate topics right now. Please try again.",
      data: null,
    });
  }
}

