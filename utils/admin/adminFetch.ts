// utils/admin/adminFetch.ts
//
// Centralized admin-side fetch. Sends the JWT in the Authorization header
// (admin endpoints gated via getAdminEmail won't accept cookie-only auth),
// throws on !json.success with the server error, returns parsed `data`.

type AdminFetchOpts = {
  accessToken: string | null;
  params?: Record<string, string | undefined>;
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
};

export async function adminFetch<T = unknown>(
  url: string,
  opts: AdminFetchOpts,
): Promise<T> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(opts.params ?? {})) {
    if (v !== undefined && v !== '') params.append(k, v);
  }
  const q = params.toString();
  const fullUrl = q ? `${url}?${q}` : url;
  const res = await fetch(fullUrl, {
    method: opts.method ?? 'GET',
    credentials: 'include',
    signal: opts.signal,
    headers: {
      ...(opts.accessToken ? { Authorization: `Bearer ${opts.accessToken}` } : {}),
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const json = await res.json();
  if (!json?.success) {
    throw new Error(json?.error ?? `HTTP ${res.status}`);
  }
  return json.data as T;
}
