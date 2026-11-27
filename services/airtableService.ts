// ============================================================================
// Airtable Service — prompt management + caching layer for seed-page feature
// Uses Airtable REST API directly (no airtable package)
// ============================================================================

const AIRTABLE_API_BASE = "https://api.airtable.com/v0";

const TABLES = {
  SEED_PROMPTS: {
    name: "PODCAST_SEEDING_PROMPTS",
    fields: {
      ID: "id",
      PROMPT: "prompt",
      UPDATED_AT: "updated_at",
    },
  },
} as const;

interface AirtableRecord {
  id: string;
  fields: Record<string, unknown>;
  createdTime?: string;
}

interface AirtableListResponse {
  records: AirtableRecord[];
  offset?: string;
}

function getConfig() {
  const token = process.env.AIRTABLE_PERSONAL_TOKEN;
  const baseId = process.env.AIRTABLE_BASE_ID;
  if (!token || !baseId) {
    throw new Error("AIRTABLE_PERSONAL_TOKEN and AIRTABLE_BASE_ID must be set");
  }
  return { token, baseId };
}

function apiUrl(baseId: string, tableName: string, recordId?: string): string {
  const path = recordId
    ? `${baseId}/${tableName}/${recordId}`
    : `${baseId}/${tableName}`;
  return `${AIRTABLE_API_BASE}/${path}`;
}

async function airtableFetch<T>(
  url: string,
  options: RequestInit & { token: string }
): Promise<T> {
  const { token, ...init } = options;
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Airtable API error ${res.status}: ${text}`);
  }
  return res.json() as Promise<T>;
}

/** Fetch records with optional filter; handles pagination via offset */
async function listRecords(
  tableName: string,
  opts: { filterByFormula?: string; maxRecords?: number } = {}
): Promise<AirtableRecord[]> {
  const { token, baseId } = getConfig();
  const records: AirtableRecord[] = [];
  let offset: string | undefined;

  do {
    const params = new URLSearchParams();
    if (opts.filterByFormula) params.set("filterByFormula", opts.filterByFormula);
    if (opts.maxRecords) params.set("maxRecords", String(opts.maxRecords));
    if (offset) params.set("offset", offset);

    const url = `${apiUrl(baseId, tableName)}?${params.toString()}`;
    const data = await airtableFetch<AirtableListResponse>(url, {
      method: "GET",
      token,
    });
    records.push(...data.records);
    offset = data.offset;
  } while (offset);

  return records;
}

/** Fetch a single prompt by id */
export async function getPrompt(id: string): Promise<string | null> {
  try {
    const records = await listRecords(TABLES.SEED_PROMPTS.name, {
      filterByFormula: `{${TABLES.SEED_PROMPTS.fields.ID}} = '${id.replace(/'/g, "''")}'`,
      maxRecords: 1,
    });
    if (records.length === 0) {
      console.log(`[airtable] No prompt found for '${id}', will use hardcoded default`);
      return null;
    }
    const prompt = (records[0].fields[TABLES.SEED_PROMPTS.fields.PROMPT] as string) || null;
    console.log(`[airtable] Loaded prompt '${id}' from Airtable (${prompt?.length ?? 0} chars)`);
    return prompt;
  } catch (error) {
    console.error(`[airtable] Failed to fetch prompt '${id}', will use hardcoded default:`, error);
    return null;
  }
}

/** Fetch all prompts as a Record<id, prompt> */
export async function getAllPrompts(): Promise<Record<string, string>> {
  try {
    const records = await listRecords(TABLES.SEED_PROMPTS.name);
    const result: Record<string, string> = {};
    for (const record of records) {
      const id = record.fields[TABLES.SEED_PROMPTS.fields.ID] as string;
      const prompt = record.fields[TABLES.SEED_PROMPTS.fields.PROMPT] as string;
      if (id && prompt) result[id] = prompt;
    }
    console.log(
      `[airtable] Loaded ${Object.keys(result).length} prompts from Airtable: [${Object.keys(result).join(", ")}]`
    );
    return result;
  } catch (error) {
    console.error("[airtable] Failed to fetch prompts from Airtable, will use hardcoded defaults:", error);
    return {};
  }
}

const ZEITGEIST_CACHE_ID = "zeitgeist_context_cache";
const ZEITGEIST_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/** Get cached zeitgeist context if it's less than 7 days old. Returns null on miss/expiry. */
export async function getZeitgeistCache(): Promise<string | null> {
  try {
    const records = await listRecords(TABLES.SEED_PROMPTS.name, {
      filterByFormula: `{${TABLES.SEED_PROMPTS.fields.ID}} = '${ZEITGEIST_CACHE_ID}'`,
      maxRecords: 1,
    });

    if (records.length === 0) {
      return null;
    }

    const r = records[0];
    const content = (r.fields[TABLES.SEED_PROMPTS.fields.PROMPT] as string) || null;
    const updatedAt = r.fields[TABLES.SEED_PROMPTS.fields.UPDATED_AT] as string;

    if (!content) {
      return null;
    }

    if (updatedAt) {
      const age = Date.now() - new Date(updatedAt).getTime();
      if (age > ZEITGEIST_MAX_AGE_MS) {
        console.log(`[airtable] Zeitgeist cache expired (${Math.round(age / 86400000)}d old)`);
        return null;
      }
    }

    return content;
  } catch (error) {
    console.error("[airtable] Failed to check zeitgeist cache:", error);
    return null;
  }
}

/** Save zeitgeist context to Airtable (upserts single row). */
export async function setZeitgeistCache(content: string): Promise<void> {
  try {
    const { token, baseId } = getConfig();
    const records = await listRecords(TABLES.SEED_PROMPTS.name, {
      filterByFormula: `{${TABLES.SEED_PROMPTS.fields.ID}} = '${ZEITGEIST_CACHE_ID}'`,
      maxRecords: 1,
    });

    const fields = { [TABLES.SEED_PROMPTS.fields.PROMPT]: content };

    if (records.length > 0) {
      await airtableFetch(apiUrl(baseId, TABLES.SEED_PROMPTS.name, records[0].id), {
        method: "PATCH",
        body: JSON.stringify({ fields }),
        token,
      });
    } else {
      await airtableFetch(apiUrl(baseId, TABLES.SEED_PROMPTS.name), {
        method: "POST",
        body: JSON.stringify({
          fields: { [TABLES.SEED_PROMPTS.fields.ID]: ZEITGEIST_CACHE_ID, ...fields },
        }),
        token,
      });
    }
    console.log(`[airtable] Saved zeitgeist cache (${content.length} chars)`);
  } catch (error) {
    console.error("[airtable] Failed to save zeitgeist cache:", error);
  }
}

/** Update or create a prompt in Airtable */
export async function updatePrompt(id: string, prompt: string): Promise<void> {
  const { token, baseId } = getConfig();
  const records = await listRecords(TABLES.SEED_PROMPTS.name, {
    filterByFormula: `{${TABLES.SEED_PROMPTS.fields.ID}} = '${id.replace(/'/g, "''")}'`,
    maxRecords: 1,
  });

  const tableUrl = apiUrl(baseId, TABLES.SEED_PROMPTS.name);

  if (records.length > 0) {
    await airtableFetch(apiUrl(baseId, TABLES.SEED_PROMPTS.name, records[0].id), {
      method: "PATCH",
      body: JSON.stringify({
        fields: { [TABLES.SEED_PROMPTS.fields.PROMPT]: prompt },
      }),
      token,
    });
  } else {
    await airtableFetch(tableUrl, {
      method: "POST",
      body: JSON.stringify({
        fields: {
          [TABLES.SEED_PROMPTS.fields.ID]: id,
          [TABLES.SEED_PROMPTS.fields.PROMPT]: prompt,
        },
      }),
      token,
    });
  }
}
