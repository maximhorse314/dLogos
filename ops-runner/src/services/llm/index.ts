import {
  registerProvider,
  unregisterProvider,
  getLLM,
  resolveProviderName,
} from "./providerRegistry";
import { config } from "../../config";
import { claude } from "./providers/claude";
import { openai } from "./providers/openai";
import { grok } from "./providers/grok";
import { google } from "./providers/google";
import { deepseek } from "./providers/deepseek";

// Register a provider only when its API key is present, so unavailable
// providers fail with a clear "not available" error rather than a runtime crash.
if (config.anthropicApiKey) registerProvider(claude);
if (config.openaiApiKey) registerProvider(openai);
if (config.grokApiKey) registerProvider(grok);
if (config.geminiApiKey || config.googleAgentPlatformApiKey) registerProvider(google);
if (config.deepseekApiKey) registerProvider(deepseek);

export { registerProvider, unregisterProvider, getLLM, resolveProviderName };
export { withMiddleware, withTiming, withLogging } from "./middleware";
export type {
  LLMProvider,
  LLMProviderName,
  GenerateRequest,
  GenerateFn,
  LLMResult,
  Middleware,
  ToolConfig,
} from "./types";
