/**
 * Bot/crawler user-agent detection.
 * Covers social media crawlers (Twitter/X, Facebook, LinkedIn, Slack, Discord, WhatsApp, Telegram),
 * search engine bots (Google, Bing, Baidu, Yandex, DuckDuckGo, Apple),
 * SEO tools (SEMrush, Ahrefs, Screaming Frog), and LLM indexers (GPTBot, Claude, Perplexity).
 */
const BOT_UA_REGEX =
  /bot|crawler|spider|crawling|facebookexternalhit|facebot|twitterbot|linkedinbot|slackbot|discordbot|whatsapp|telegram|signal|applebot|duckduckbot|baiduspider|yandexbot|sogou|exabot|ia_archiver|msnbot|teoma|rogerbot|semrushbot|ahrefsbot|dotbot|screaming.frog|gptbot|claude-web|perplexitybot|anthropic/i;

export function isBot(userAgent: string | undefined | null): boolean {
  if (!userAgent) return false;
  return BOT_UA_REGEX.test(userAgent);
}
