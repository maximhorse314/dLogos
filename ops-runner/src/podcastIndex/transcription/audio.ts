// ops-runner/src/podcastIndex/transcription/audio.ts
// Download an episode's audio to a temp file, streaming (spec §6.1: 3-hour
// episodes are ~200 MB; nothing buffers the whole file). Honest bot UA so hosts
// can drop us from download stats. The temp directory is removed on every
// failure path; the caller removes it after use via cleanup().
import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { FEED_USER_AGENT } from "../feeds/fetchFeed";
import { JobFailure } from "../jobs/failure";

export const MAX_AUDIO_BYTES = 1_500_000_000;
/** Whole-download deadline. A body that keeps trickling never trips an idle timeout. */
export const DOWNLOAD_DEADLINE_MS = 15 * 60_000;

export interface DownloadedAudio {
  path: string;
  bytes: number;
  contentType: string;
  cleanup(): Promise<void>;
}

export async function downloadAudio(
  url: string,
  opts: { fetchImpl?: typeof fetch; signal?: AbortSignal; maxBytes?: number; dir?: string; deadlineMs?: number } = {},
): Promise<DownloadedAudio> {
  const deadline = AbortSignal.timeout(opts.deadlineMs ?? DOWNLOAD_DEADLINE_MS);
  const signal = opts.signal ? AbortSignal.any([opts.signal, deadline]) : deadline;
  const failure = (fallback: string) =>
    new JobFailure("download_failed", deadline.aborted ? "audio download timed out" : fallback);
  const res = await (opts.fetchImpl ?? fetch)(url, {
    redirect: "follow",
    headers: { "User-Agent": FEED_USER_AGENT, Accept: "audio/*,*/*;q=0.9" },
    signal,
  }).catch((err: unknown) => {
    if (opts.signal?.aborted) throw err;
    throw failure("audio request failed");
  });
  if (!res.ok) {
    const permanent = res.status === 401 || res.status === 403 || res.status === 404 || res.status === 410;
    throw new JobFailure("download_failed", `audio HTTP ${res.status}`, permanent);
  }
  if (!res.body) throw new JobFailure("no_audio", "audio response had no body", true);

  const dir = await mkdtemp(join(opts.dir ?? tmpdir(), "dlg-audio-"));
  const cleanup = () => rm(dir, { recursive: true, force: true });
  const file = join(dir, "audio");
  const max = opts.maxBytes ?? MAX_AUDIO_BYTES;
  let bytes = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      bytes += chunk.length;
      if (bytes > max) cb(new JobFailure("download_failed", "audio exceeds the size cap", true));
      else cb(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(res.body as unknown as WebReadableStream<Uint8Array>), counter, createWriteStream(file));
  } catch (err) {
    await cleanup();
    if (err instanceof JobFailure || opts.signal?.aborted) throw err;
    throw failure("audio stream failed");
  }
  if (bytes === 0) {
    await cleanup();
    throw new JobFailure("no_audio", "audio file is empty", true);
  }
  const contentType = res.headers.get("content-type")?.split(";")[0]?.trim() || "audio/mpeg";
  return { path: file, bytes, contentType, cleanup };
}
