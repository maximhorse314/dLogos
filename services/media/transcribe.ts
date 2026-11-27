import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import { isDemoMode } from "@/mocks/demo/flags";
import { mintUploads, takeUpload, UPLOAD_POLICIES, type ClaimedFile, type UploadSlot } from "@/services/uploads";
import type { Transcript } from "./types";

/**
 * TRANSCRIPTION: the words of a recording, for the fan to edit before they post them. The browser
 * records a small audio-only take beside the video, uploads it straight to the staging bucket
 * (`services/uploads`), and `transcribeVoice` sends it to the transcriber (Cloudflare Workers AI's
 * Whisper) and deletes it, used or not: the audio has no other use. Fails closed while the staging
 * bucket does not exist (`uploads_unavailable`), in demo mode and without the transcriber's keys
 * (`media_unavailable`).
 */

const POLICY = UPLOAD_POLICIES.transcriptionAudio;

function whisperConfig(): { accountId: string; token: string } {
  const accountId = process.env.CF_ACCOUNT_ID;
  const token = process.env.CF_API_TOKEN;
  if (isDemoMode() || !accountId || !token) throw new AppError("media_unavailable", { details: { reason: isDemoMode() ? "demo mode" : "no transcriber credentials" } });
  return { accountId, token };
}

/** A signed upload for one audio take. `owner` is the uploader's profile id or "anon". */
export async function prepareTranscription(_db: Db, input: { owner: string; file: ClaimedFile }): Promise<UploadSlot> {
  whisperConfig();
  const [slot] = await mintUploads(POLICY, { owner: input.owner, files: [input.file] });
  return slot;
}

async function whisper(bytes: Uint8Array): Promise<Transcript> {
  const { accountId, token } = whisperConfig();
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/openai/whisper`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/octet-stream" },
    body: bytes as unknown as BodyInit,
  });
  const body = (await res.json().catch(() => null)) as { result?: { text?: string; word_count?: number } } | null;
  if (!res.ok || !body) throw new AppError("transcription_failed", { details: { status: res.status } });
  return { text: body.result?.text?.trim() ?? "", wordCount: Number(body.result?.word_count ?? 0) };
}

/** The words of an uploaded take; the take is deleted whatever happens. */
export async function transcribeVoice(_db: Db, input: { owner: string; path: string }): Promise<Transcript> {
  whisperConfig();
  return takeUpload(POLICY, input, ({ bytes }) => whisper(bytes));
}
