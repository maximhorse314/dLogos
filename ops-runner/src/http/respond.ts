export interface ApiResponse<T> {
  success: boolean;
  error: string | null;
  data: T | null;
  /**
   * User-facing text the caller can surface verbatim (a toast in the app, the message an
   * Airtable automation throws into its run log). Distinct from `error`, which carries
   * the developer-facing technical detail — see docs/features/api/playbook.md "API Response Format".
   *
   * OPTIONAL rather than always-present-and-null on purpose: adopting it must not change
   * the serialized shape of the many existing responses that don't pass one.
   */
  message?: string;
}

export function successResponse<T>(data: T, message?: string): ApiResponse<T> {
  return { success: true, error: null, data, ...(message ? { message } : {}) };
}

export function errorResponse(error: string, message?: string): ApiResponse<never> {
  return { success: false, error, data: null, ...(message ? { message } : {}) };
}
