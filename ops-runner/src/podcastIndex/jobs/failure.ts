// ops-runner/src/podcastIndex/jobs/failure.ts
// A pipeline failure with a fixed code (stored on episodes.pipeline_failure and,
// with a short message, on the PUBLICLY readable episode_jobs.error). Never put
// a vendor response body, a signed URL or a stack in the message.
export type FailureCode =
  | "download_failed"
  | "no_audio"
  | "vendor_failed"
  | "vendor_unconfigured"
  | "write_failed"
  | "episode_missing";

export class JobFailure extends Error {
  constructor(
    readonly code: FailureCode,
    message: string,
    /** Retrying cannot help (a dead enclosure, a missing key): fail at once. */
    readonly permanent = false,
  ) {
    super(message);
    this.name = "JobFailure";
  }
}

const MAX_ERROR_CHARS = 300;

export function failureText(err: unknown): string {
  const text =
    err instanceof JobFailure ? `${err.code}: ${err.message}` : err instanceof Error ? err.message : String(err);
  return text.slice(0, MAX_ERROR_CHARS);
}
