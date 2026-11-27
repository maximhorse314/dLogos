import fs from "fs";
import path from "path";

/** The template directories (decision 9: one per route/feature, plus shared primitives). */
export const TEMPLATE_DIRS = ["shared", "nomination", "podcast", "speaker", "pledge", "boost", "episode", "poll"].map((d) =>
  path.join(process.cwd(), "lib/share-templates", d),
);

/** Every template source file's basename → its path. Basenames are unique across the directories. */
const BY_NAME = new Map<string, string>();
for (const dir of TEMPLATE_DIRS) {
  for (const name of fs.readdirSync(dir)) if (name.endsWith(".ts")) BY_NAME.set(name, path.join(dir, name));
}

/** A template file's path by its basename ("draw-pledge-card.ts"). Throws for an unknown name. */
export function templateFile(name: string): string {
  const hit = BY_NAME.get(name);
  if (!hit) throw new Error(`no template file named ${name}`);
  return hit;
}

/** Basenames of every template file. */
export function templateFileNames(): string[] {
  return Array.from(BY_NAME.keys()).sort();
}
