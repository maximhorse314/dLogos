// DEPRECATED (architecture v2, 2026-10-12): no live caller: its only importer (components/petition/ClientPetitionsList.tsx) is imported by nothing. Do not use from app/. See docs/features/api/route-ledger.md.
import { createBackendSupabaseClient } from "@/services/backendAuthService";

type TopicItem = {
	topic: string;
	count: number;
};

/**
 * Loads popular topics from the database
 * 
 * @param limit - Maximum number of topics to return (default 6)
 * @returns Array of topic strings sorted by popularity
 * @deprecated Dead loader (architecture v2): no live caller.
 */
export async function loadTopTopics(limit: number = 6): Promise<string[]> {
	try {
		const supabase = createBackendSupabaseClient();
		
		const { data, error } = await supabase
			.rpc("get_topics", { limit_count: limit });

		if (error) {
			console.error("Error fetching top topics:", error);
			return [];
		}

		const topics = (data as TopicItem[]).map(item => item.topic);
		
		return topics;
	} catch (err) {
		console.error("Failed to load top topics:", err);
		return [];
	}
}

/**
 * Loads topics from the database with optional filtering by keywords
 * 
 * @param limit - Maximum number of topics to return (default 10)
 * @param keywords - Optional keywords to filter topics (case-insensitive)
 * @returns Array of topic strings
 * @deprecated Dead loader (architecture v2): no live caller.
 */
export async function loadTopics(limit?: number, keywords?: string): Promise<string[]> {
	try {
		const supabase = createBackendSupabaseClient();
		
		const { data, error } = await supabase.rpc("get_topics", { 
			limit_count: limit, 
			keywords: keywords ? keywords.split(",") : undefined,
		});

		if (error) {
			console.error("Error fetching topics:", error);
			return [];
		}

		const topics = (data as TopicItem[]).map(item => item.topic);
		
		return topics;
	} catch (err) {
		console.error("Failed to load topics:", err);
		return [];
	}
}
