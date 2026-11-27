import { useState } from "react";
import { getFEAccessToken } from "@/utils/auth";
import { peekResource, setResource, useResourceState } from "@/components/admin/hub/data/hubResource";
import { invalidateShareCardCtaCache } from "@/lib/share-templates/shared/ctaFetch";
import type { ShareCardCtaConfig } from "@/schemas/shareCardCta";
import { saveShareCardCtaAction, shareCardCtaAction } from "@/app/_shared/admin/hubActions";

type Envelope<T> = { success?: boolean; data?: T | null; message?: string; error?: string | null };

/** The site-wide CTA config through its Server Actions (`services/appConfig`). */
async function call<T>(request: Promise<Envelope<T>>): Promise<{ data: T; message?: string }> {
  const json = await request.catch(() => null);
  if (!json?.success || !json.data) throw new Error(json?.message || "Couldn't reach the CTA settings.");
  return { data: json.data, message: json.message };
}

const KEY = "hub:shareCardCta";
const load = async () => (await call(shareCardCtaAction(await getFEAccessToken()))).data.config;

/**
 * The saved site-wide CTA config (the hub's read cache), and a save that writes it optimistically:
 * the cache shows the draft at once, rolls back on a refusal, and takes the server's config after.
 */
export function useShareCardCta(enabled = true) {
  const read = useResourceState(KEY, load, enabled);
  const [saving, setSaving] = useState(0);

  const mutate = (
    config: ShareCardCtaConfig,
    options: { onSuccess?: (out: { data: { config: ShareCardCtaConfig }; message?: string }) => void; onError?: (err: unknown) => void } = {},
  ) => {
    setSaving((n) => n + 1);
    void (async () => {
      const previous = await peekResource<ShareCardCtaConfig>(KEY);
      setResource(KEY, config);
      try {
        const out = await call(saveShareCardCtaAction(await getFEAccessToken(), config));
        setResource(KEY, out.data.config);
        // This tab's other card renders (and the next stored-card draw) read the new config.
        invalidateShareCardCtaCache();
        options.onSuccess?.(out);
      } catch (err) {
        if (previous) setResource(KEY, previous);
        options.onError?.(err);
      } finally {
        setSaving((n) => n - 1);
      }
    })();
  };

  return { query: { data: read.data, isError: !!read.error }, save: { mutate, isPending: saving > 0 } };
}
