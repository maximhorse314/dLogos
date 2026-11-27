import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import { deepseekChat } from "@/lib/llm/deepseek";
import { extractCitations, selectContext } from "./askRetrieval";
import { readAllSegments } from "./transcript";
import type { AskAnswer } from "./types";

const SYSTEM =
  "You answer questions about a podcast episode using ONLY the transcript excerpts provided. " +
  "Cite timestamps inline in square brackets exactly as they appear, e.g. [1:02:03]. " +
  "If the excerpts don't cover the question, say so plainly. 2-5 sentences, no markdown.";

/**
 * "Ask the episode": lexical retrieval over the transcript (`askRetrieval.ts`, no embeddings), then
 * DeepSeek answers from those excerpts with inline timestamp citations. `no_transcript` when the
 * episode has none; `ask_failed` when the model does not answer (the cause is kept for the log).
 */
export async function askEpisode(db: Db, { episodeId, question }: { episodeId: string; question: string }): Promise<AskAnswer> {
  const segments = await readAllSegments(db, episodeId);
  if (segments.length === 0) throw new AppError("no_transcript", { details: { episodeId } });
  const { context } = selectContext(segments, question);
  let answer: string;
  try {
    answer = await deepseekChat({ system: SYSTEM, user: `TRANSCRIPT EXCERPTS:\n${context}\n\nQUESTION: ${question}` });
  } catch (cause) {
    throw new AppError("ask_failed", { details: { episodeId }, cause });
  }
  return { answer, citations: extractCitations(answer), model: "deepseek-chat" };
}
