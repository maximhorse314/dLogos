import type { Client, ClientOptions } from "@elastic/elasticsearch";
import { isDemoMode } from "@/mocks/demo/flags";
import { reportError } from "@/lib/errors";

let client: Client | null | undefined;

/**
 * The Elasticsearch client `services/search` runs on: one per server instance, built on first
 * use. Null when there is none: demo mode never builds a real client (the service serves search
 * from the in-memory store instead), and a failed construction is logged once and leaves search on
 * its database fallbacks. The package loads on first use, through `import()`: importing
 * `services/search` (or a service that indexes) costs nothing until something searches, and the
 * package (1.3 MB with its transport and Arrow helpers) sits in its own chunk, so a page whose Server
 * Actions reach search does not load it on a cold instance (a `require` here kept it in the page's
 * eager chunks).
 */
export async function getSearchClient(): Promise<Client | null> {
  if (isDemoMode()) return null;
  if (client !== undefined) return client;
  try {
    const config: ClientOptions = {
      node: process.env.ELASTICSEARCH_NODE || "http://localhost:9200",
      // Ask for gzip responses (and gzip request bodies). ES is in Germany and
      // Vercel in us-east, ~110ms apart, and without Accept-Encoding a podcast
      // search came back as ~57KB of raw JSON, which takes a few extra round
      // trips of TCP slow start. Measured on testnet: es leg ~330ms vs ~115ms
      // for the small speaker response on the same connection.
      compression: true,
    };
    if (process.env.ELASTICSEARCH_API_KEY) {
      config.auth = { apiKey: process.env.ELASTICSEARCH_API_KEY };
    }
    // Loaded on first use (see above).
    const { Client: SearchClient } = await import("@elastic/elasticsearch");
    client ??= new SearchClient(config);
  } catch (error) {
    reportError(error, { where: "search client" });
    client = null;
  }
  return client;
}
