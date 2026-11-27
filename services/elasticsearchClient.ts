/**
 * TEMPORARY re-export: `services/search/client.ts` is the Elasticsearch client now. Kept only for
 * the files still importing this path (podcastHosts, the hub's host action);
 * deleted when they import `@/services/search`.
 * @deprecated Import `getSearchClient` from `@/services/search`.
 */
export { getSearchClient as getElasticsearchClient } from "@/services/search/client";
