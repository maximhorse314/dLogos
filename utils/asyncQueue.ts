/**
 * Zero-dependency async queue utilities for rate-limit-safe bulk operations.
 * Used by CSV voter upload to throttle X API and Apify calls.
 */

/**
 * Creates a concurrency limiter (p-limit equivalent).
 * Queues async tasks and ensures at most `maxConcurrent` run simultaneously.
 *
 * Usage:
 *   const limit = createConcurrencyLimiter(3);
 *   const results = await Promise.all(items.map(item => limit(() => processItem(item))));
 */
export function createConcurrencyLimiter(maxConcurrent: number) {
  let activeCount = 0;
  const queue: Array<() => void> = [];

  function next() {
    if (queue.length > 0 && activeCount < maxConcurrent) {
      activeCount++;
      const run = queue.shift()!;
      run();
    }
  }

  return function limit<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const run = async () => {
        try {
          const result = await fn();
          resolve(result);
        } catch (err) {
          reject(err);
        } finally {
          activeCount--;
          next();
        }
      };

      queue.push(run);
      queueMicrotask(next);
    });
  };
}

interface RetryOptions {
  maxRetries: number;
  initialDelayMs: number;
  maxDelayMs: number;
  backoffFactor: number;
  jitter: boolean;
  isRetryable?: (error: unknown) => boolean;
  onRetry?: (attempt: number, error: unknown, delayMs: number) => void;
}

/**
 * Retries an async function with exponential backoff and jitter.
 *
 * Usage:
 *   const data = await retryWithBackoff(() => fetchFromAPI(), {
 *     maxRetries: 3,
 *     initialDelayMs: 2000,
 *     isRetryable: (err) => (err as any)?.status === 429,
 *   });
 */
export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  options: Partial<RetryOptions> = {}
): Promise<T> {
  const opts: RetryOptions = {
    maxRetries: 3,
    initialDelayMs: 1000,
    maxDelayMs: 30000,
    backoffFactor: 2,
    jitter: true,
    ...options,
  };

  let lastError: unknown;
  for (let attempt = 0; attempt <= opts.maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt === opts.maxRetries) break;
      if (opts.isRetryable && !opts.isRetryable(error)) break;

      let delayMs = opts.initialDelayMs * Math.pow(opts.backoffFactor, attempt);
      if (opts.jitter) {
        delayMs = delayMs * (0.5 + Math.random() * 0.5);
      }
      delayMs = Math.min(delayMs, opts.maxDelayMs);

      opts.onRetry?.(attempt + 1, error, delayMs);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

/**
 * Simple sleep utility for inter-batch delays.
 */
export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
