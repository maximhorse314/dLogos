import { createHash } from "crypto";

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`).join(",")}}`;
}

// Stable sha256 over canonical JSON (key-order independent). Generic dedup hash.
export function hashForDedupe(value: unknown): string {
  return createHash("sha256").update(canonical(value)).digest("hex");
}

export function dedupeKeyFor(
  promptKey: string,
  context: unknown,
  providerOverride?: string,
): string {
  return hashForDedupe({ promptKey, context, providerOverride: providerOverride ?? "" });
}
