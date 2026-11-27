import type { QuotedTweet, Tweet, TweetEntities } from "react-tweet/api";

// Copied from MediaCards.tsx: the syndication payload sometimes omits entity
// arrays / display_text_range, which EmbeddedTweet assumes are present.
function normalizeTweetEntities(entities: Partial<TweetEntities> | null | undefined): TweetEntities {
  return {
    hashtags: Array.isArray(entities?.hashtags) ? entities.hashtags : [],
    urls: Array.isArray(entities?.urls) ? entities.urls : [],
    user_mentions: Array.isArray(entities?.user_mentions) ? entities.user_mentions : [],
    symbols: Array.isArray(entities?.symbols) ? entities.symbols : [],
    ...(Array.isArray(entities?.media) ? { media: entities.media } : {}),
  };
}

export function normalizeTweet<T extends Tweet | QuotedTweet>(tweet: T): T {
  const raw = tweet as T & { quoted_tweet?: QuotedTweet; text?: string | null; display_text_range?: unknown };
  const text = raw.text ?? "";
  const range = Array.isArray(raw.display_text_range) ? raw.display_text_range : null;
  const start = Number(range?.[0]);
  const end = Number(range?.[1]);
  return {
    ...raw,
    text,
    display_text_range: [Number.isFinite(start) ? start : 0, Number.isFinite(end) ? end : Array.from(text).length],
    entities: normalizeTweetEntities(raw.entities),
    ...(raw.quoted_tweet ? { quoted_tweet: normalizeTweet(raw.quoted_tweet) } : {}),
  } as T;
}
