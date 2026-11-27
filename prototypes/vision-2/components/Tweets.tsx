import { useMemo } from "react";
import { EmbeddedTweet, TweetNotFound, TweetSkeleton, useTweet } from "react-tweet";
import type { QuotedTweet, Tweet as ReactTweet, TweetEntities } from "react-tweet/api";

/**
 * A tweet embed that cannot take the page down. react-tweet spreads
 * `entities.urls` and friends unconditionally, and a post whose syndication
 * payload only carries `media` throws "entities is not iterable" during render,
 * which unmounts the whole React tree (j532). The normaliser below is the same
 * shape components/common/MediaCards.tsx keeps unexported; duplicated here
 * rather than exported from a component that renders on live nomination pages.
 */

function normalizeEntities(entities: Partial<TweetEntities> | null | undefined): TweetEntities {
  return {
    hashtags: Array.isArray(entities?.hashtags) ? entities.hashtags : [],
    urls: Array.isArray(entities?.urls) ? entities.urls : [],
    user_mentions: Array.isArray(entities?.user_mentions) ? entities.user_mentions : [],
    symbols: Array.isArray(entities?.symbols) ? entities.symbols : [],
    ...(Array.isArray(entities?.media) ? { media: entities.media } : {}),
  };
}

function normalizeQuoted(raw: QuotedTweet): QuotedTweet {
  return { ...raw, entities: normalizeEntities(raw.entities) };
}

function normalize(raw: ReactTweet): ReactTweet {
  return {
    ...raw,
    entities: normalizeEntities(raw.entities),
    ...(raw.quoted_tweet ? { quoted_tweet: normalizeQuoted(raw.quoted_tweet) } : {}),
  };
}

export function SafeTweet({ id }: { id: string }) {
  const { data, error, isLoading } = useTweet(id);
  const tweet = useMemo(() => (data ? normalize(data) : null), [data]);
  if (isLoading) return <TweetSkeleton />;
  if (error || !tweet) return <TweetNotFound error={error} />;
  return <EmbeddedTweet tweet={tweet} />;
}
