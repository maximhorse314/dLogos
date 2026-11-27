// utils/ai/templates.ts
//
// {{var}} substitution + extraction. Used everywhere a prompt template needs
// to be filled at runtime (centralized /ai/generate endpoint, prompt-edit
// chip hints).

const TOKEN_RE = /\{\{(\w+)\}\}/g;

export function fillTemplate(
  template: string,
  vars: Record<string, string | number | undefined | null>,
): string {
  return template.replace(TOKEN_RE, (match, name) => {
    if (!(name in vars)) return match;
    const v = vars[name];
    if (v === undefined || v === null) return '';
    return String(v);
  });
}

export function extractTemplateVars(template: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  let m: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(template)) !== null) {
    const name = m[1];
    if (!seen.has(name)) {
      seen.add(name);
      out.push(name);
    }
  }
  return out;
}
