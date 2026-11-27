// utils/claudeClient.ts
//
// Thin provider-shaped wrapper around @anthropic-ai/sdk. Feature-specific
// logic (prompt bodies, parsing) lives with its caller, not here.

import Anthropic from "@anthropic-ai/sdk";
import type { Messages } from "@anthropic-ai/sdk/resources";
import { claudeMaxTokens, defaultModelFor } from "@/constants/aiModels";

export const DEFAULT_CLAUDE_MODEL = defaultModelFor("claude");

export type ClaudeCallOptions = {
  system: string; // static; carries cache_control: ephemeral
  user: string;
  webSearch?: boolean;
  model?: string;
  maxTokens?: number;
};

export type ClaudeTokenUsage = {
  input: number;
  output: number;
  cacheRead: number;
  cacheCreate: number;
};

export type ClaudeResult = {
  text: string;
  tokenUsage: ClaudeTokenUsage;
};

let singleton: Anthropic | null = null;
function getClient(): Anthropic {
  if (!singleton) {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error("ANTHROPIC_API_KEY is not set");
    }
    singleton = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  }
  return singleton;
}

export async function createClaudeCompletion(
  opts: ClaudeCallOptions
): Promise<ClaudeResult> {
  const client = getClient();
  const model = opts.model ?? DEFAULT_CLAUDE_MODEL;
  const maxTokens = claudeMaxTokens(model, opts.maxTokens);

  const tools: Messages.ToolUnion[] | undefined = opts.webSearch
    ? [{ type: "web_search_20250305", name: "web_search" } satisfies Messages.WebSearchTool20250305]
    : undefined;

  const systemBlock: Messages.TextBlockParam = {
    type: "text",
    text: opts.system,
    cache_control: { type: "ephemeral" },
  };

  const response = await client.messages.create({
    model,
    max_tokens: maxTokens,
    system: [systemBlock],
    messages: [{ role: "user", content: opts.user }],
    ...(tools ? { tools } : {}),
  });

  // Concatenate text blocks (web_search calls can produce multiple).
  let text = "";
  for (const block of response.content) {
    if (block.type === "text") text += block.text;
  }

  const usage = response.usage as any;
  return {
    text: text.trim(),
    tokenUsage: {
      input: usage?.input_tokens ?? 0,
      output: usage?.output_tokens ?? 0,
      cacheRead: usage?.cache_read_input_tokens ?? 0,
      cacheCreate: usage?.cache_creation_input_tokens ?? 0,
    },
  };
}
