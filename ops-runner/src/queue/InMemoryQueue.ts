import { log } from "../log";
import { errorMessage } from "../errorMessage";

export interface QueueOptions<T> {
  name: string;
  handler: (payload: T) => Promise<void>;
  concurrency?: number;
}

interface QueueItem<T> {
  key: string;
  payload: T;
}

/**
 * Bounded-concurrency FIFO queue that drops duplicate enqueues for a key that is
 * already pending or in flight (coalesce-to-first). In-memory only: items are
 * lost on process restart and not shared across instances.
 */
export class InMemoryQueue<T> {
  private readonly name: string;
  private readonly handler: (payload: T) => Promise<void>;
  private readonly concurrency: number;
  private readonly backlog: QueueItem<T>[] = [];
  private readonly live = new Set<string>();
  private running = 0;

  constructor(opts: QueueOptions<T>) {
    this.name = opts.name;
    this.handler = opts.handler;
    // A concurrency below 1 would make drain() a no-op and silently stall the queue.
    this.concurrency = Math.max(1, opts.concurrency ?? 2);
  }

  enqueue(dedupeKey: string, payload: T): { deduped: boolean } {
    if (this.live.has(dedupeKey)) return { deduped: true };
    this.live.add(dedupeKey);
    this.backlog.push({ key: dedupeKey, payload });
    this.drain();
    return { deduped: false };
  }

  /** Items waiting in the backlog — does NOT include in-flight items. */
  size(): number { return this.backlog.length; }
  /** Items currently being processed. */
  inFlight(): number { return this.running; }

  private drain(): void {
    while (this.running < this.concurrency && this.backlog.length > 0) {
      const item = this.backlog.shift()!;
      this.running++;
      void this.process(item);
    }
  }

  private async process(item: QueueItem<T>): Promise<void> {
    try {
      await this.handler(item.payload);
    } catch (err) {
      const message = errorMessage(err);
      log.error("queue handler failed", { queue: this.name, key: item.key, message });
    } finally {
      this.live.delete(item.key);
      this.running--;
      this.drain();
    }
  }
}
