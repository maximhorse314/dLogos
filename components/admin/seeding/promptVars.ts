// Validation helper: which declared variables are missing from the prompt text.
// The registry's declaredVars are authoritative; an edited prompt must contain a
// {{token}} for each, or generation silently degrades.

export function findMissingDeclaredVars(declaredVars: string[], ...texts: string[]): string[] {
  const present = new Set<string>();
  const re = /\{\{\s*(\w+)\s*\}\}/g;
  for (const text of texts) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(text ?? '')) !== null) present.add(m[1]);
  }
  return declaredVars.filter((v) => !present.has(v));
}
