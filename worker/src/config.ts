function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name}`);
  return v;
}

export const config = {
  supabaseUrl: required("SUPABASE_URL"),
  supabaseServiceRoleKey: required("SUPABASE_SERVICE_ROLE_KEY"),
  deepseekApiKey: process.env.DEEPSEEK_API_KEY ?? null, // primary LLM when set
  grokApiKey: process.env.GROK_API_KEY ?? null,         // fallback LLM
  pollIntervalMs: Number(process.env.POLL_INTERVAL_MS ?? 5000),
  maxAttempts: Number(process.env.MAX_JOB_ATTEMPTS ?? 3),
};
