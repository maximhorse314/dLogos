// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";

interface TopPetition {
  id: string;
  title: string;
  signatures: number;
}

interface ChartDataPoint {
  date: string;
  daily: number;
  cumulative: number;
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface MetricsData {
  totalSignatures: number;
  targetSignatures: number;
  topPetitions: TopPetition[];
  totalUsers: number;
  uniqueSigners: number;
  totalPetitions: number;
  chartData: ChartDataPoint[];
  profileVisits: number;
  totalAmount: number;
  lastUpdated: string;
}

interface MetricsResponse {
  success: boolean;
  data: MetricsData;
  cached: boolean;
  error?: string;
  message?: string;
}

// Create separate fetcher for refresh to ensure it uses a different URL
const baseFetcher = async (url: string): Promise<MetricsData> => {
  const response = await fetch(url);
  const data: MetricsResponse = await response.json();
  
  if (!data.success) {
    throw new Error(data.message || data.error || "Failed to fetch metrics data");
  }
  
  return data.data;
};

// Special fetcher for refresh operations
const refreshFetcher = async (): Promise<MetricsData> => {
  const response = await fetch("/api/v1/metrics?refresh=true");
  const data: MetricsResponse = await response.json();
  
  if (!data.success) {
    throw new Error(data.message || data.error || "Failed to fetch metrics data");
  }
  
  return data.data;
};

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useMetrics() {
  const { data, error, isLoading, mutate } = useSWR<MetricsData>(
    "/api/v1/metrics", 
    baseFetcher, 
    {
      refreshInterval: 5 * 60 * 1000, // Refresh every 5 minutes
      revalidateOnFocus: false,
      shouldRetryOnError: true,
      errorRetryCount: 3,
    }
  );
  
  // Custom refresh function that forces a complete refetch
  const refresh = async (): Promise<void> => {
    console.log("Refreshing metrics data...");
    try {
      // Force a refetch with the refresh=true parameter
      const freshData = await refreshFetcher();
      
      // Update the SWR cache with the new data
      mutate(freshData, false);
      
      console.log("Metrics data refreshed successfully");
    } catch (error) {
      console.error("Error refreshing metrics:", error);
      throw error; // Re-throw to allow handling in the component
    }
  };
  
  return {
    metrics: data,
    isLoading,
    isError: error,
    refresh,
  };
} 