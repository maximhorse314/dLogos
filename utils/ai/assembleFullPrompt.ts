// utils/ai/assembleFullPrompt.ts
//
// Single source of truth for the clipboard format used by "Paste from Claude"
// in the seeding modal. Markdown-style headed sections paste cleanly into
// Claude.ai, ChatGPT, etc.

export type RenderedPrompt = {
  system: string;
  user: string;
  output: string;
};

export function assembleFullPrompt(rp: RenderedPrompt): string {
  const parts: string[] = [];
  if (rp.system?.trim()) parts.push('## System\n\n' + rp.system.trim());
  if (rp.user?.trim()) parts.push('## User\n\n' + rp.user.trim());
  if (rp.output?.trim()) parts.push('## Output structure\n\n' + rp.output.trim());
  return parts.join('\n\n---\n\n');
}
