import { InMemoryQueue } from "./InMemoryQueue";

export interface JobRegistration<T = unknown> {
  type: string;
  queue: InMemoryQueue<T>;
  dedupeKeyOf: (payload: T) => string;
}

const registry = new Map<string, JobRegistration<any>>();

export function register<T>(reg: JobRegistration<T>): void {
  registry.set(reg.type, reg);
}

export function getRegistration(type: string): JobRegistration<any> | undefined {
  return registry.get(type);
}
