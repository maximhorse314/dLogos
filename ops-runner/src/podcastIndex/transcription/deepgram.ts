// ops-runner/src/podcastIndex/transcription/deepgram.ts
// Deepgram pre-recorded REST (spec §6.1). We upload the bytes ourselves: many
// podcast CDNs refuse Deepgram's own fetcher. The upload streams from the temp
// file with a Content-Length (node:http, no chunked encoding, no buffer).
// Synchronous for every length (plan deviation 1: no callback mode).
import { createReadStream } from "node:fs";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { log } from "../../log";
import { JobFailure } from "../jobs/failure";
import type { DownloadedAudio } from "./audio";
import type { StoredSegment } from "./feedTranscript";

export const DEEPGRAM_LISTEN_URL = "https://api.deepgram.com/v1/listen";
export const MAX_KEYTERMS = 50;
const REQUEST_TIMEOUT_MS = 20 * 60_000;
/** Whole-request deadline (upload + processing + response). */
export const DEEPGRAM_DEADLINE_MS = REQUEST_TIMEOUT_MS;

export function listenUrl(model: string, keyterms: string[]): string {
  const params = new URLSearchParams({
    model,
    diarize: "true",
    smart_format: "true",
    paragraphs: "true",
    utterances: "true",
  });
  for (const k of keyterms.slice(0, MAX_KEYTERMS)) params.append("keyterm", k);
  return `${DEEPGRAM_LISTEN_URL}?${params}`;
}

export interface DeepgramResult {
  segments: StoredSegment[];
  durationSeconds: number;
  raw: unknown;
}

interface Paragraph {
  start?: number;
  end?: number;
  speaker?: number;
  sentences?: Array<{ text?: string }>;
}

export function mapDeepgramResponse(body: unknown): DeepgramResult {
  const b = body as { metadata?: { duration?: unknown }; results?: { channels?: Array<{ alternatives?: Array<{ paragraphs?: { paragraphs?: unknown } }> }> } };
  const paragraphs = b?.results?.channels?.[0]?.alternatives?.[0]?.paragraphs?.paragraphs;
  if (!Array.isArray(paragraphs)) throw new JobFailure("vendor_failed", "unexpected deepgram response shape");
  const segments: StoredSegment[] = [];
  for (const p of paragraphs as Paragraph[]) {
    const text = (p.sentences ?? []).map((s) => s.text ?? "").join(" ").replace(/\s+/g, " ").trim();
    if (!text) continue;
    const hasSpeaker = typeof p.speaker === "number";
    segments.push({
      idx: segments.length,
      start_ms: Math.round((p.start ?? 0) * 1000),
      end_ms: typeof p.end === "number" ? Math.round(p.end * 1000) : null,
      speaker: hasSpeaker ? `Speaker ${p.speaker}` : null,
      speaker_label: hasSpeaker ? `S${p.speaker}` : null,
      text,
    });
  }
  const duration = Number(b?.metadata?.duration);
  const last = segments[segments.length - 1];
  const durationSeconds = Number.isFinite(duration) && duration > 0 ? duration : (last?.end_ms ?? last?.start_ms ?? 0) / 1000;
  return { segments, durationSeconds, raw: body };
}

export type PostFile = (
  url: string,
  file: { path: string; bytes: number; contentType: string },
  headers: Record<string, string>,
  opts: { timeoutMs: number; signal?: AbortSignal },
) => Promise<{ status: number; body: string }>;

export const postFile: PostFile = (url, file, headers, opts) =>
  new Promise((resolve, reject) => {
    const u = new URL(url);
    const send = u.protocol === "http:" ? httpRequest : httpsRequest;
    const req = send(
      u,
      {
        method: "POST",
        headers: { ...headers, "Content-Type": file.contentType, "Content-Length": String(file.bytes) },
        timeout: opts.timeoutMs,
        signal: opts.signal,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }));
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new JobFailure("vendor_failed", "deepgram request timed out")));
    req.on("error", reject);
    createReadStream(file.path)
      .on("error", (err) => req.destroy(err))
      .pipe(req);
  });

export async function transcribeAudio(
  audio: DownloadedAudio,
  opts: { apiKey: string; model: string; keyterms: string[]; signal?: AbortSignal; postFileImpl?: PostFile; deadlineMs?: number },
): Promise<DeepgramResult> {
  // `timeoutMs` is an idle timeout; the deadline bounds the whole request so
  // a job can never outlive the stuck-job reaper (wiring.ts).
  const deadline = AbortSignal.timeout(opts.deadlineMs ?? DEEPGRAM_DEADLINE_MS);
  const signal = opts.signal ? AbortSignal.any([opts.signal, deadline]) : deadline;
  const res = await (opts.postFileImpl ?? postFile)(
    listenUrl(opts.model, opts.keyterms),
    audio,
    { Authorization: `Token ${opts.apiKey}` },
    { timeoutMs: REQUEST_TIMEOUT_MS, signal },
  ).catch((err: unknown) => {
    if (!opts.signal?.aborted && deadline.aborted) throw new JobFailure("vendor_failed", "deepgram request timed out");
    throw err;
  });
  if (res.status < 200 || res.status >= 300) {
    log.warn("podcast-index: deepgram error", { status: res.status, body: res.body.slice(0, 500) });
    throw new JobFailure("vendor_failed", `deepgram HTTP ${res.status}`, res.status === 400);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(res.body);
  } catch {
    throw new JobFailure("vendor_failed", "deepgram returned non-JSON");
  }
  return mapDeepgramResponse(parsed);
}
