/**
 * App-side DeepSeek chat client. Server-only by usage — imported ONLY from API
 * routes. Do NOT add `import "server-only"`: it breaks the Pages Router build.
 */

export interface DeepseekChatArgs {
  system: string;
  user: string;
  maxTokens?: number;
}

export async function deepseekChat({
  system,
  user,
  maxTokens = 700,
}: DeepseekChatArgs): Promise<string> {
  const key = process.env.DEEPSEEK_API_KEY;
  if (!key) throw new Error("DEEPSEEK_API_KEY not configured");
  const res = await fetch("https://api.deepseek.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "deepseek-chat",
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      max_tokens: maxTokens,
      temperature: 0.3,
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`deepseek ${res.status}: ${errText.slice(0, 300)}`);
  }
  const body = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = body.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("Empty deepseek response");
  return text;
}
