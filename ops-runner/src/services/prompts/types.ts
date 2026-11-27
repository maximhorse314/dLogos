import type { ToolConfig } from "../llm/types";

export interface AiPromptRow {
  id: string;
  key: string;
  version: number;
  is_active: boolean;
  system_prompt: string | null;
  user_prompt: string | null;
  provider: string;
  model: string | null;
  tools: ToolConfig;
  model_params: Record<string, unknown>;
  description: string | null;
}

export interface RenderedPrompt {
  system?: string;
  user: string;
  provider: string;
  model?: string;
  params: Record<string, unknown>;
  tools?: ToolConfig;
  /** The registry's researchBrief, interpolated; undefined when the key has none. */
  research?: string;
}

export class PromptNotFoundError extends Error {}
export class PromptVarError extends Error {}
export class UnknownPromptKeyError extends Error {}
