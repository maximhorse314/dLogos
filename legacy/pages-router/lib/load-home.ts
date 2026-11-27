import { loadTrendingPodcasts } from "@/lib/load-podcasts";
import { loadTrendingSpeakers, loadHottestNominationsForSpeakersPage } from "@/lib/load-speakers";
import { loadDelphiLandingData } from "@/lib/load-delphi-landing";
import { createBackendSupabaseClient } from "@/services/backendAuthService";

export interface HomeData {
  trendingPodcasts: Awaited<ReturnType<typeof loadTrendingPodcasts>>;
  trendingSpeakers: Awaited<ReturnType<typeof loadTrendingSpeakers>>;
  hottestNominations: Awaited<ReturnType<typeof loadHottestNominationsForSpeakersPage>>;
  totals: { podcasts: number; speakers: number; nominations: number; votes: number; profiles: number };
  delphiLanding: Awaited<ReturnType<typeof loadDelphiLandingData>>;
}

const ZERO_TOTALS: HomeData["totals"] = { podcasts: 0, speakers: 0, nominations: 0, votes: 0, profiles: 0 };

// These are platform-wide vanity totals (nominations/votes/speakers/fans) —
// they don't need to be fresh on every request, just roughly right. Cache the
// RPC result in-process for 24h so home/explore SSR requests don't re-run the
// underlying COUNT queries every time. Same pattern as ApifyService's
// in-memory TTL cache (services/apify.ts). This is per server instance, not a
// shared/global cache — a cold start or new instance will refetch — but it
// cuts the common case from "every request" to "once per warm instance per
// day."
let globalCountersCache: { data: HomeData["totals"]; timestamp: number } | null = null;
const GLOBAL_COUNTERS_TTL = 24 * 60 * 60 * 1000; // 24 hours

export async function loadGlobalCounters(): Promise<HomeData["totals"]> {
  if (globalCountersCache && Date.now() - globalCountersCache.timestamp < GLOBAL_COUNTERS_TTL) {
    return globalCountersCache.data;
  }

  const supabase = createBackendSupabaseClient();
  const { data, error } = await supabase.rpc("get_global_metrics");
  if (error || !Array.isArray(data) || data.length === 0) {
    // Migration may not be deployed yet — ZERO_TOTALS keeps the SSR HTML
    // valid (no crash) while still letting the audit's "must not contain
    // 0 Nominations 0 Votes" assertion fail loudly when the migration is
    // missing. That failure is the right escalation, not a silent mask.
    // Deliberately not cached — a transient RPC error shouldn't poison the
    // cache with zeros for a day.
    return ZERO_TOTALS;
  }
  const row = data[0] as Partial<HomeData["totals"]>;
  const totals: HomeData["totals"] = {
    podcasts: Number(row.podcasts) || 0,
    speakers: Number(row.speakers) || 0,
    nominations: Number(row.nominations) || 0,
    votes: Number(row.votes) || 0,
    profiles: Number(row.profiles) || 0,
  };
  globalCountersCache = { data: totals, timestamp: Date.now() };
  return totals;
}

export async function loadHomeData(): Promise<HomeData> {
  const totalsPromise = loadGlobalCounters();
  const trendingPodcastsPromise = loadTrendingPodcasts(8, 7);
  const trendingSpeakersPromise = loadTrendingSpeakers({ limit: 8, days: 7 });
  // 12, not 6: the landing page's "hottest" grid needs enough real 7-day
  // rows to still hit its 6-card minimum after excluding the 3 featured
  // handles. Shared with the SEO snippet below — one RPC call, not two.
  const hottestNominationsPromise = loadHottestNominationsForSpeakersPage({ limit: 12, days: 7 });
  const [trendingPodcasts, trendingSpeakers, hottestNominations, totals, delphiLanding] = await Promise.all([
    trendingPodcastsPromise,
    trendingSpeakersPromise,
    hottestNominationsPromise,
    totalsPromise,
    loadDelphiLandingData(totalsPromise, hottestNominationsPromise, trendingPodcastsPromise, trendingSpeakersPromise),
  ]);
  return { trendingPodcasts, trendingSpeakers, hottestNominations, totals, delphiLanding };
}

export interface ExploreData extends HomeData {
  newestNominations: HomeData["hottestNominations"];
}

export async function loadExploreData(): Promise<ExploreData> {
  const home = await loadHomeData();
  const newest = await loadHottestNominationsForSpeakersPage({ limit: 12, days: 30 });
  return { ...home, newestNominations: newest };
}
