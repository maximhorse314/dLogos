/**
 * Classify topic type using AI or fallback to regex
 */
export async function classifyTopicType(title: string): Promise<"statement" | "question"> {
  // Rule 1: If contains "?", auto-classify as question (skip AI)
  if (title.includes("?")) {
    return "question";
  }

  // Rule 2: Try AI classification
  try {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) throw new Error("OpenAI API key not configured");

    // Loaded on use: every page that reaches the topics service would otherwise evaluate the SDK at boot.
    const { default: OpenAI } = await import("openai");
    const client = new OpenAI({ apiKey });
    const completion = await client.chat.completions.create({
      model: "gpt-5-nano",
      messages: [
        {
          role: "system",
          content: "Classify if this text is a TOPIC (theme/subject to discuss) or QUESTION (something to ask the guest). Respond ONLY with \"statement\" or \"question\".",
        },
        { role: "user", content: title },
      ],
      max_completion_tokens: 10,
    });

    const response = completion.choices[0]?.message?.content?.toLowerCase().trim();
    return response === "question" ? "question" : "statement";
  } catch (error) {
    console.error("AI classification failed, using regex fallback:", error);
    return regexFallbackClassify(title);
  }
}

/**
 * Fallback classification using regex patterns
 */
export function regexFallbackClassify(title: string): "statement" | "question" {
  const questionPatterns = [
    /\?/,
    /^(what|why|how|when|where|who|which|would|could|should|can|will|is|are|do|does|did)\s/i,
  ];
  return questionPatterns.some((p) => p.test(title.trim())) ? "question" : "statement";
}
